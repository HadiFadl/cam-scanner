"""Sequential page jobs. All products are staged and checked before publication."""

import json
import os
from collections.abc import Callable
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

import numpy as np
from PIL import Image
from pypdf import PdfWriter

from ..engine import DEFAULTS, Settings, _photo
from ..models import Options
from ..presets import Enhancement
from ..scanner import scan
from .analysis import Source, dimensions, inventory, render
from .encoding import downsample, embed, image_file
from .native import crop, place_native, visible_image
from .pages import Page, Plan, select
from .settings import Edit, Export
from .validation import describe, text_digest, validate

DEFAULT_EXPORT = Export()


def preserve(info: dict, edit: Edit, cfg: Export) -> bool:
    if cfg.format != "pdf" or info["kind"] == "image" or edit.route == "raster":
        return False
    if edit.route == "preserve" or edit.crop is not None:
        return True
    return info["kind"] != "scan" or not (
        edit.processing
        or edit.corners
        or edit.trim
        or cfg.dpi is not None
        or cfg.jpeg_quality is not None
        or cfg.profile in ("compact", "minimum")
        or cfg.color != "auto"
        or cfg.encoding != "auto"
    )


def protect(
    source: Source, info: dict, keep: bool, whole: bool, cfg: Export, log: dict
) -> None:
    doc = source.info
    warnings = log["warnings"]
    if doc.get("signed"):
        if not cfg.allow_signed:
            raise ValueError(
                "Signed PDF. Rewriting invalidates signatures. Explicit approval required"
            )
        warnings.append("Output cannot retain signature validity")
    if not keep and source.doc and info["kind"] in ("mixed", "unknown", "digital"):
        warnings.append(
            "Explicit raster output. Native page objects and any undetected OCR will be lost"
        )
    if doc.get("encrypted"):
        warnings.append("Authorized export is unencrypted")
    if not keep and info.get("hidden"):
        if cfg.format == "pdf" and not cfg.allow_ocr_loss:
            raise ValueError("Raster replacement requires explicit OCR loss approval")
        warnings.append("Existing hidden OCR text discarded")
    if not keep and (info.get("text_objects") or info.get("vectors")):
        warnings.append("Raster output loses selectable text and vectors")
    if (
        not whole
        and any(doc.get(k) for k in ("bookmarks", "forms", "tagged", "attachments"))
        or (not keep and info.get("annotations"))
    ):
        if not cfg.allow_feature_loss:
            raise ValueError(
                "Reconstruction may discard forms, bookmarks, tags, attachments or annotations. Explicit approval required"
            )
        warnings.append("Document features may be lost during reconstruction")
    if not whole and info.get("annotations"):
        warnings.append("Annotation destinations and cross-page links may change")


def raster(
    source: Source,
    p: Page,
    edit: Edit,
    cfg: Export,
    limits: Settings,
    remaining: int,
    log: dict,
    debug: Path | None,
) -> tuple[Image.Image, tuple[float, float], bytes | None]:
    info = source.info["pages"][p.index]
    tick = perf_counter()
    direct = None
    if source.doc:
        points = info["points"]
        dpi = cfg.resolution or cfg.source_dpi
        if info["kind"] == "scan":
            width, height = info["images"][0]["pixels"]
            if info["rotation"] % 180:
                width, height = height, width
            original = min(width * 72 / points[0], height * 72 / points[1])
            dpi = min(dpi, original) if cfg.resolution else min(600, original)
        image = render(source, p.index, dpi, remaining, limits)
        log["render_dpi"] = dpi
        natural = tuple(points)
    else:
        dimensions(*info["pixels"], remaining, limits)
        image = _photo(source.data, limits)
        dpi = info["dpi"] or cfg.source_dpi
        natural = tuple(v * 72 / dpi for v in image.size)
        if (
            source.info["type"] == "JPEG"
            and info["orientation"] == 1
            and info["mode"] == "RGB"
            and not any(
                tag in source.data for tag in (b"\xff\xe1", b"\xff\xed", b"\xff\xfe")
            )
        ):
            direct = source.data
    log["render_ms"] = (perf_counter() - tick) * 1000
    log["input_pixels"] = image.size
    if source.doc and edit.route == "preserve" and cfg.format != "pdf":
        image = visible_image(image, source, p.index, edit, cfg, limits, log)
        natural = tuple(v * 72 / dpi for v in image.size)
        edit = edit.model_copy(update={"crop": None, "trim": False})
    if edit.crop:
        raise ValueError("PDF CropBox requires native page preservation")
    if edit.processing or edit.trim or edit.corners:
        policy = edit.processing or Options(document_type="scan")
        if edit.trim:
            enh = policy.enhancement or Enhancement(preset="original")
            policy = policy.model_copy(
                update={
                    "enhancement": enh.model_copy(
                        update={
                            "trim_whitespace": True,
                            "margins": cfg.padding,
                            "max_trim": cfg.max_trim,
                        }
                    )
                }
            )

        def save(name: str, array: np.ndarray) -> None:
            Image.fromarray(array).save(debug / f"{p.id}-{name}.png")

        image, report = scan(
            image,
            policy,
            corners=edit.corners,
            normalized=True,
            debug=save if debug else None,
        )
        if report.errors:
            raise ValueError("Page processing failed")
        log["processing"] = report.model_dump(mode="json")
        log["warnings"].extend(report.warnings)
        log["photo"] = report.classification in ("print", "portrait") or bool(
            policy.enhancement and policy.enhancement.preset == "photo"
        )
        direct = None
    if edit.rotation:
        image = image.transpose(
            {
                90: Image.Transpose.ROTATE_270,
                180: Image.Transpose.ROTATE_180,
                270: Image.Transpose.ROTATE_90,
            }[edit.rotation]
        )
        if edit.rotation % 180:
            natural = natural[::-1]
        direct = None
    if cfg.paper == "auto" or cfg.paper == "fit" or not source.doc:
        natural = tuple(v * 72 / dpi for v in image.size)
    return image, natural, direct


def assemble(
    sources: list[Source],
    pages: list[Page],
    path: Path,
    cfg: Export,
    limits: Settings,
    budget: list[int],
    debug: Path | None,
    progress: Callable[[], None] | None = None,
) -> dict:
    routes = [
        preserve(sources[p.source].info["pages"][p.index], p.edit or cfg.edit, cfg)
        for p in pages
    ]
    whole = (
        all(routes)
        and len(sources) == 1
        and [p.index for p in pages] == list(range(sources[0].info["count"]))
    )
    logs = []
    for p, keep in zip(pages, routes, strict=True):
        s = sources[p.source]
        info = s.info["pages"][p.index]
        log = {
            "id": p.id,
            "source": p.source + 1,
            "page": p.index + 1,
            "kind": info["kind"],
            "native_preserved": keep,
            "edit_rotation": (p.edit or cfg.edit).rotation,
            "route": "preserve" if keep else "raster",
            "warnings": list(info["warnings"]),
            "ocr_preserved": keep if info.get("hidden") else None,
        }
        protect(s, info, keep, whole, cfg, log)
        logs.append(log)
    digests = []
    with PdfWriter() as writer:
        if whole:
            writer.clone_document_from_reader(sources[0].reader)
        if cfg.strip_metadata:
            writer.metadata = None
            writer.root_object.pop("/Metadata", None)
        elif (
            not whole
            and len(sources) == 1
            and sources[0].reader
            and sources[0].reader.metadata
        ):
            writer.add_metadata(
                {str(k): str(v) for k, v in sources[0].reader.metadata.items()}
            )
        if cfg.metadata:
            writer.add_metadata(
                {"/" + key: value for key, value in cfg.metadata.items()}
            )
        for i, (p, keep, log) in enumerate(zip(pages, routes, logs, strict=True)):
            source = sources[p.source]
            edit = p.edit or cfg.edit
            info = source.info["pages"][p.index]
            digest = None
            if keep:
                page = (
                    writer.pages[i]
                    if whole
                    else writer.add_page(source.reader.pages[p.index])
                )
                if info["text_objects"]:
                    with closing(source.doc[p.index]) as native:
                        digest = text_digest(native)
                crop(page, source, p.index, edit, cfg, limits, log)
                if edit.rotation:
                    page.rotate(edit.rotation)
                place_native(writer, page, source, info, cfg, log)
                if edit.processing or cfg.color != "auto":
                    log["warnings"].append(
                        "Native page retained. Raster adjustments skipped"
                    )
            else:
                image, natural, direct = raster(
                    source, p, edit, cfg, limits, budget[0], log, debug
                )
                budget[0] -= max(
                    image.width * image.height,
                    log["input_pixels"][0] * log["input_pixels"][1],
                )
                if budget[0] < 0:
                    raise ValueError("Aggregate pixel limit exceeded")
                tick = perf_counter()
                if cfg.format != "pdf":
                    image = downsample(image, natural, cfg)
                    image_file(image, path, cfg, image.width * 72 / natural[0], log)
                    log["encoding_ms"] = (perf_counter() - tick) * 1000
                    if progress:
                        progress()
                    return {
                        "file": path.name,
                        "pages": logs,
                        "bytes": path.stat().st_size,
                        "validated": True,
                    }
                page = embed(writer, image, natural, cfg, log, direct)
                del image
                log["encoding_ms"] = (perf_counter() - tick) * 1000
                budget[1] -= log["encoded_bytes"]
                if budget[1] < 0:
                    raise ValueError("Compressed stream budget exceeded")
            if progress:
                progress()
            log.update(describe(page))
            digests.append(digest)
        start = perf_counter()
        if whole and cfg.strip_metadata:
            writer.compress_identical_objects(remove_duplicates=False)
        writer.write(path)
        assembly = (perf_counter() - start) * 1000
    validate(
        path, logs, digests, whole and sources[0].info.get("bookmarks", False), limits
    )
    return {
        "file": path.name,
        "pages": logs,
        "bytes": path.stat().st_size,
        "assembly_ms": assembly,
        "validated": True,
    }


def export(
    paths: list[Path],
    output: Path,
    cfg: Export = DEFAULT_EXPORT,
    *,
    pages: str | None = None,
    split: bool = False,
    groups: list[str] | None = None,
    inspect_only: bool = False,
    password: str | None = None,
    limits: Settings = DEFAULTS,
    configure: Callable[[Plan], None] | None = None,
    debug: bool = False,
    progress: Callable[[], None] | None = None,
) -> dict:
    start = perf_counter()
    directory = not inspect_only and (
        split or groups is not None or cfg.format != "pdf" or debug
    )
    if output.is_symlink() or any(
        output.resolve() == p.resolve() or (output.exists() and output.samefile(p))
        for p in paths
    ):
        raise ValueError("Output must differ from input")
    if output.exists() and (not cfg.overwrite or directory or not output.is_file()):
        raise ValueError(
            "Output exists. Use a fresh directory or authorize file overwrite"
        )
    with (
        inventory(paths, password, limits, inspect_only) as (sources, refs),
        TemporaryDirectory(dir=output.parent) as tmp,
    ):
        stage = Path(tmp) / "staged"
        report = {
            "inputs": [s.info for s in sources],
            "settings": cfg.model_dump(mode="json", exclude={"metadata"}),
            "analysis_ms": (perf_counter() - start) * 1000,
            "outputs": [],
            "warnings": [],
            "errors": [],
        }
        report["metadata_policy"] = (
            "strip document info and XMP"
            if cfg.strip_metadata
            else "retain on whole PDF clone"
        )
        report["metadata_fields"] = list(cfg.metadata)
        if inspect_only:
            report["duration_ms"] = (perf_counter() - start) * 1000
            stage.write_text(json.dumps(report, allow_nan=False, indent=2))
        else:
            if directory:
                stage.mkdir()
            if cfg.profile == "minimum":
                report["warnings"].append("Minimum size may reduce readability")
            if groups is not None and len(groups) > limits.max_pages:
                raise ValueError("Too many split groups")
            if groups is not None and (pages or cfg.format != "pdf" or configure):
                raise ValueError("Split ranges require an unmodified PDF plan")
            plan = Plan(
                select(refs, pages)
                if groups is None
                else [p for group in groups for p in select(refs, group)]
            )
            if configure:
                configure(plan)
            if len({p.id for p in plan.pages}) != len(plan.pages) or any(
                not 0 <= p.source < len(sources)
                or not 0 <= p.index < len(sources[p.source].info["pages"])
                for p in plan.pages
            ):
                raise ValueError("Invalid page reference")
            if not 1 <= len(plan.pages) <= limits.max_pages:
                raise ValueError("Empty plan or page limit exceeded")
            if groups is not None:
                batches = []
                first = 0
                for group in groups:
                    count = len(select(refs, group))
                    batches.append(plan.pages[first : first + count])
                    first += count
            elif split or cfg.format != "pdf":
                batches = [[p] for p in plan.pages]
            else:
                batches = [plan.pages]
            budget = [limits.max_total_pixels, 256 * 1024**2]
            for i, batch in enumerate(batches, 1):
                dest = stage / f"page-{i:04}.{cfg.format}" if directory else stage
                product = assemble(
                    sources,
                    batch,
                    dest,
                    cfg,
                    limits,
                    budget,
                    stage if debug else None,
                    progress,
                )
                if not directory:
                    product["file"] = output.name
                report["outputs"].append(product)
            report["size_delta"] = sum(o["bytes"] for o in report["outputs"]) - sum(
                s.info["bytes"] for s in sources
            )
            report["duration_ms"] = (perf_counter() - start) * 1000
            if directory:
                (stage / "report.json").write_text(
                    json.dumps(report, allow_nan=False, indent=2)
                )
        # Reject non-finite values before a successful publication can be reported.
        json.dumps(report, allow_nan=False)
        if directory:
            if output.exists() or output.is_symlink():
                raise ValueError("Output directory already exists")
            stage.rename(output)
        elif cfg.overwrite:
            os.replace(stage, output)
        else:
            os.link(stage, output)
        return report
