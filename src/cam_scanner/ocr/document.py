"""Recognize the final page, then compose only transparent glyphs over it."""

import json
from collections.abc import Callable
from contextlib import closing
from hashlib import sha256
from io import BytesIO
from math import ceil
from pathlib import Path
from time import perf_counter

import pypdfium2 as pdf
from pypdf import PdfReader, PdfWriter, Transformation

from ..engine import DEFAULTS
from ..pdf.analysis import dimensions
from .provider import Config, Provider, RecognitionError, Tesseract, normalize


def extract(page) -> str:
    with closing(page.get_textpage()) as text:
        if text.count_chars() > 500000:
            raise RecognitionError("Text limit exceeded.")
        return text.get_text_range()


def render(page, scale: float):
    w, h = page.get_size()
    dimensions(ceil(w * scale), ceil(h * scale), DEFAULTS.max_pixels, DEFAULTS)
    with closing(page.render(scale=scale)) as bitmap:
        return bitmap.to_pil().convert("RGB").copy()


def fingerprint(page) -> tuple:
    size = page.get_size()
    return (
        size,
        page.get_rotation(),
        sha256(render(page, min(1, 800 / max(size))).tobytes()).digest(),
    )


def process(
    path: Path,
    logs: list[dict],
    config: Config,
    *,
    provider: Provider | None = None,
    lookup: Callable | None = None,
    publish: Callable | None = None,
    check: Callable | None = None,
    rows: list[dict] | None = None,
    write: bool = True,
) -> list[dict]:
    default_config = config
    engine = provider or Tesseract()
    status = engine.status()
    results = []
    expected = []
    changed = False
    budget = DEFAULTS.max_total_pixels
    with (
        closing(pdf.PdfDocument(path)) as source,
        closing(PdfReader(path, strict=True)) as reader,
        PdfWriter(clone_from=reader) as writer,
    ):
        if len(source) != len(logs):
            raise RecognitionError("Unexpected page count.")
        for i, log in enumerate(logs):
            if check:
                check()
            start = perf_counter()
            row = rows[i] if rows else {}
            config = (
                Config(**row["recognition"])
                if row.get("recognition")
                else default_config
            )
            with closing(source[i]) as page:
                size = page.get_size()
                x, y, width, height = (
                    log.get("placement", (0, 0, *size))
                    if not log.get("native_preserved")
                    else (0, 0, *size)
                )

                native = extract(page)
                visible = fingerprint(page)
                key = sha256(
                    json.dumps(
                        [
                            2,
                            status,
                            config.model_dump(),
                            row.get("info", {}).get("checksum"),
                            row.get("idx"),
                            row.get("settings"),
                            log.get("placement"),
                            log.get("pixels"),
                            log.get("encoded_bytes"),
                            log.get("encoding"),
                            log.get("jpeg_quality"),
                            visible[:2],
                            visible[2].hex(),
                            sha256(native.encode()).hexdigest(),
                        ],
                        sort_keys=True,
                    ).encode()
                ).hexdigest()
                hit = lookup(i, key) if lookup else None
                layer = b""
                if hit:
                    result, layer = hit
                else:
                    result = {
                        "raw": native,
                        "words": [],
                        "lines": [],
                        "blocks": [],
                        "paragraphs": [],
                        "confidence": None,
                        "low": 0,
                        "warnings": [],
                        "size": size,
                        "provider": "native",
                        "status": "preserved",
                    }
                    if (
                        native.strip()
                        or log.get("native_preserved")
                        and log["kind"] not in ("scan", "blank")
                    ):
                        if log["kind"] in ("mixed", "unknown"):
                            result["warnings"].append(
                                "Preserved native content. Embedded regions were not recognized separately."
                            )
                    elif log.get("photo") and not config.photos:
                        result.update(
                            status="protected",
                            warnings=[
                                "Photo skipped. Enable photo recognition explicitly."
                            ],
                        )
                    elif log["kind"] == "blank":
                        result.update(status="blank")
                    elif log.get("native_preserved") and (
                        page.get_rotation() or tuple(page.get_bbox())[:2] != (0, 0)
                    ):
                        raise RecognitionError(
                            "Enable page rasterization to recognize this rotated or offset scan."
                        )
                    else:
                        dpi = max(
                            70,
                            min(
                                config.dpi,
                                round(min(log.get("effective_dpi", [config.dpi]))),
                            ),
                        )
                        scale = dpi / 72
                        budget -= ceil(size[0] * scale) * ceil(size[1] * scale)
                        if budget < 0:
                            raise RecognitionError(
                                "OCR pixel budget exceeded. Reduce DPI."
                            )
                        if log.get("placement") and log["route"] == "raster":
                            # The Phase 4 writer has already encoded the final visible pixels.
                            image = reader.pages[i].images[0].image.convert("RGB")
                            image.thumbnail(
                                (ceil(width * scale) + 5, ceil(height * scale) + 5)
                            )
                        else:
                            image = render(page, scale)
                        result.update(
                            size=image.size,
                            dpi=dpi,
                            scale=[
                                a / b
                                for a, b in zip(
                                    image.size, (width, height), strict=True
                                )
                            ],
                        )
                        if (
                            image.convert("L").getextrema()[0]
                            == image.convert("L").getextrema()[1]
                        ):
                            result.update(status="blank")
                        else:
                            info, layer = engine.recognize(
                                image, config.model_copy(update={"dpi": dpi})
                            )
                            result.update(info)
                            result.update(
                                provider=status["version"],
                                status="recognized" if layer else "empty",
                            )
                    result.update(
                        key=key,
                        normalized=normalize(result["raw"]),
                        settings=config.model_dump(),
                        settings_hash=sha256(
                            config.model_dump_json().encode()
                        ).hexdigest(),
                        source_checksum=row.get("info", {}).get("checksum"),
                        source_index=row.get("idx", i),
                        points=size,
                        placement=[x, y, width, height],
                        source_size=log.get("pixels", size),
                        page=row.get("id", log["id"]),
                        doc=row.get("doc"),
                        revision=row.get("revision", 0),
                        index=i,
                    )
                result.update(
                    cached=bool(hit),
                    index=i,
                    ms=round((perf_counter() - start) * 1000, 2),
                )
                if write and layer:
                    if native.strip():
                        raise RecognitionError("Refused duplicate text layer.")
                    with (
                        closing(pdf.PdfDocument(layer)) as overlay,
                        closing(overlay[0]) as glyphs,
                    ):
                        native = extract(glyphs)
                        if not native.strip():
                            raise RecognitionError("Empty text layer.")
                    text_page = PdfReader(BytesIO(layer)).pages[0]
                    target = writer.pages[i]
                    matrix = Transformation().scale(
                        width / float(text_page.mediabox.width),
                        height / float(text_page.mediabox.height),
                    )
                    target.merge_transformed_page(text_page, matrix.translate(x, y))
                    changed = True
                expected.append((visible, native))
                if publish:
                    proof = BytesIO()
                    if not write and result["words"] and not hit:
                        image.thumbnail((1350, 1350))
                        image.save(proof, "PNG")
                    publish(i, result, layer, proof.getvalue())
                results.append(result)
        if not changed:
            return results
        dest = path.with_suffix(".searchable.pdf")
        if dest.exists():
            raise RecognitionError("Staging conflict.")
        with dest.open("xb") as stream:
            writer.write(stream)
    with (
        closing(pdf.PdfDocument(dest)) as doc,
        closing(PdfReader(dest, strict=True)) as reopened,
    ):
        if len(doc) != len(expected) or len(reopened.pages) != len(doc):
            raise RecognitionError("Page count changed.")
        for i, (visible, raw) in enumerate(expected):
            with closing(doc[i]) as page:
                if visible != fingerprint(page) or normalize(
                    extract(page)
                ) != normalize(raw):
                    raise RecognitionError(
                        "Searchable PDF failed visual or text validation."
                    )
    dest.replace(path)
    return results


def serialize(results: list[dict], fmt: str, separator: str = "\n\f\n") -> str:
    if fmt == "json":
        return json.dumps(results, ensure_ascii=False, indent=2)
    if fmt == "txt":
        return separator.join(r["raw"] for r in results)
    lines = ["page\tleft\ttop\tright\tbottom\tconfidence\ttext"]
    for i, r in enumerate(results, 1):
        for word in r["words"] or [
            {"box": [""] * 4, "confidence": "", "text": r["raw"]}
        ]:
            text = " ".join(word["text"].splitlines()).replace("\t", " ")
            if text.startswith(("=", "+", "-", "@")):
                text = "'" + text
            lines.append(
                "\t".join(map(str, [i, *word["box"], word["confidence"], text]))
            )
    return "\n".join(lines)
