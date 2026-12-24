"""Translate the editor model to the same scanner and PDF page plan as the CLI."""

import json
from hashlib import sha256
from pathlib import Path

import numpy as np
from PIL import Image

from ..engine import DEFAULTS, _photo, resized
from ..geometry import order
from ..models import Options
from ..pdf.analysis import Source, inventory, render
from ..pdf.export import export
from ..pdf.native import visible_image
from ..pdf.pages import Page, Plan
from ..pdf.settings import Edit, Export
from ..scanner import scan
from .schemas import Controls
from .storage import Problem


def original(source: Source, index: int, edge: int) -> Image.Image:
    if source.doc:
        points = source.info["pages"][index]["points"]
        return render(
            source,
            index,
            min(600, 72 * edge / max(points)),
            DEFAULTS.max_pixels,
            DEFAULTS,
        )
    return resized(_photo(source.data, DEFAULTS), edge)


def native_box(info: dict, points: list) -> tuple:
    l, b, r, t = info["boxes"]["cropbox"]
    coords = []
    for x, y in points:
        a, c = {0: (x, 1 - y), 90: (y, x), 180: (1 - x, y), 270: (1 - y, 1 - x)}[
            info["rotation"]
        ]
        coords.append((l + a * (r - l), b + c * (t - b)))
    xs, ys = zip(*coords, strict=True)
    return min(xs), min(ys), max(xs), max(ys)


def translate(page: dict) -> Edit:
    ctrl = Controls(**page["settings"])
    info = page["info"]
    e = ctrl.enhancement
    if info["native"] and not ctrl.rasterize:
        return Edit(
            route="preserve",
            rotation=ctrl.rotation,
            trim=e.trim_whitespace,
            trim_padding=e.padding,
            trim_limit=e.max_trim,
            crop=native_box(info, ctrl.corners) if ctrl.corners else None,
        )
    if e.preset == "photo":
        return Edit(
            route="raster",
            processing=Options(
                document_type="portrait", auto_crop=False, enhancement=e
            ),
            rotation=ctrl.rotation,
        )
    return Edit(
        route="raster",
        processing=Options(
            document_type="auto" if ctrl.automatic and not ctrl.corners else "scan",
            auto_crop=ctrl.automatic,
            allow_clipped_crop=ctrl.allow_clipped_crop,
            rotation=ctrl.rotation,
            deskew=ctrl.deskew,
            enhancement=e,
        ),
        corners=ctrl.corners,
    )


def native_preview(
    image: Image.Image, source: Source, page: dict, edit: Edit
) -> tuple[Image.Image, dict]:
    log = {"warnings": []}
    image = visible_image(image, source, page["idx"], edit, Export(), DEFAULTS, log)
    return image.rotate(-edit.rotation, expand=True), log


def preview(src: Path, page: dict, edge: int, folder: Path) -> dict:
    info = page["info"]
    key = sha256(
        json.dumps(
            [info["checksum"], page["idx"], page["settings"], edge, "engine-7.2"],
            sort_keys=True,
        ).encode()
    ).hexdigest()
    target = folder / key
    if (target / "result.json").exists():
        return json.loads((target / "result.json").read_text())
    folder.mkdir(exist_ok=True)
    from tempfile import TemporaryDirectory

    with TemporaryDirectory(dir=folder) as tmp:
        path = Path(tmp)
        with inventory([src]) as (sources, _):
            image = original(sources[0], page["idx"], edge)
            edit = translate(page)
            if edit.route == "preserve":
                out, log = native_preview(image, sources[0], page, edit)
                before = out
            else:

                def capture(array: np.ndarray) -> None:
                    nonlocal before
                    before = Image.fromarray(array)

                out, report = scan(
                    image,
                    edit.processing,
                    corners=edit.corners,
                    normalized=True,
                    before_enhancement=capture,
                )
                if report.errors:
                    raise Problem(
                        "Cannot process this crop. Reset the corners or reduce trimming."
                    )
                log = report.model_dump(mode="json")
                before.save(path / "uncut.png", compress_level=1)
                log["uncut"] = before.size
                if report.enhancement and report.enhancement.cropped:
                    before = before.crop(report.enhancement.cropped)
                if edit.rotation:
                    before = before.rotate(-edit.rotation, expand=True)
                    out = out.rotate(-edit.rotation, expand=True)
                if report.review_required and not report.selected:
                    alternatives = []
                    for candidate in report.candidates[:4]:
                        points = np.array(candidate.corners)
                        points += (points - points.mean(axis=0)) * 0.03
                        normalized = (points / (np.array(image.size) - 1)).clip(0, 1)
                        try:
                            order(normalized, (1001, 1001), True)
                        except ValueError:
                            continue
                        alternatives.append(
                            {"points": normalized.tolist(), "score": candidate.score}
                        )
                    if alternatives:
                        log["boundaries"] = alternatives
                        if len(alternatives) == 1:
                            log["suggestion"] = alternatives[0]["points"]
                if report.selected:
                    log["normalized"] = (
                        np.array(report.selected) / (np.array(image.size) - 1)
                    ).tolist()
            if min(image.size) < 300:
                log["warnings"].append(
                    "Low resolution. Check small text before export."
                )
            if (
                0.05 < (np.asarray(image.convert("L")) == 255).mean() < 0.5
                and info["kind"] == "image"
            ):
                log["warnings"].append(
                    "Bright clipped areas may indicate glare. Check the source."
                )
            log.update(key=key, edge=edge, dimensions=out.size)
            before.save(path / "before.png", compress_level=1)
            out.save(path / "preview.png", compress_level=1)
            (path / "result.json").write_text(json.dumps(log))
        try:
            path.rename(target)
        except OSError:
            if not target.is_dir():
                raise
    return log


def final(
    paths: dict[str, Path], pages: list[dict], dest: Path, cfg: Export, tick
) -> dict:
    def configure(plan: Plan) -> None:
        plan.pages.clear()
        for p in pages:
            edit = translate(p)
            plan.insert(
                len(plan.pages),
                Page(p["id"], list(paths).index(p["source"]), p["idx"], edit),
            )

    return export(list(paths.values()), dest, cfg, configure=configure, progress=tick)
