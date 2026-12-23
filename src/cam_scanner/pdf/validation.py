"""Compare reopened objects and small PDFium renders to assembly expectations."""

from contextlib import closing
from hashlib import sha256
from math import ceil
from pathlib import Path

import pypdfium2 as pdf
from pypdf import PageObject, PdfReader

from ..engine import Settings
from .analysis import dimensions


def text_digest(page: pdf.PdfPage) -> bytes:
    with closing(page.get_textpage()) as text:
        if text.count_chars() > 500000:
            raise ValueError("Text limit exceeded")
        return sha256(text.get_text_range().encode("utf-8")).digest()


def describe(page: PageObject) -> dict:
    box = page.cropbox
    annots = page.get("/Annots")
    w, h = float(box.width) * page.user_unit, float(box.height) * page.user_unit
    return {
        "object": page.indirect_reference.idnum,
        "rotation": page.rotation % 360,
        "points": list(map(float, (h, w) if page.rotation % 180 else (w, h))),
        "annotations": len(annots.get_object()) if annots else 0,
    }


def validate(
    path: Path,
    logs: list[dict],
    digests: list[bytes | None],
    bookmarks: bool,
    limits: Settings,
) -> None:
    with (
        closing(PdfReader(path, strict=True)) as reader,
        closing(pdf.PdfDocument(path)) as doc,
    ):
        if len(reader.pages) != len(logs) or len(doc) != len(logs):
            raise ValueError("Page count mismatch")
        if bookmarks and "/Outlines" not in reader.root_object:
            raise ValueError("Missing bookmarks")
        for index, (log, digest) in enumerate(zip(logs, digests, strict=True)):
            page = reader.pages[index]
            actual = describe(page)
            if any(
                actual[k] != log[k] for k in ("object", "rotation", "annotations")
            ) or any(
                abs(a - b) > 0.01
                for a, b in zip(actual["points"], log["points"], strict=True)
            ):
                raise ValueError("Page identity, rotation, annotations or size changed")
            if log["route"] == "raster":
                im = page["/Resources"]["/XObject"]["/Im0"]
                if (im["/Width"], im["/Height"]) != log["pixels"] or im[
                    "/Filter"
                ] != log["encoding"]:
                    raise ValueError("Invalid image resource")
            with closing(doc[index]) as native:
                if digest is not None and digest != text_digest(native):
                    raise ValueError("Selectable text changed")
                w, h = native.get_size()
                scale = min(1, 384 / max(w, h))
                dimensions(ceil(w * scale), ceil(h * scale), limits.max_pixels, limits)
                with closing(native.render(scale=scale)) as bitmap:
                    if not bitmap.width or not bitmap.height:
                        raise ValueError("Invalid rendered output")
