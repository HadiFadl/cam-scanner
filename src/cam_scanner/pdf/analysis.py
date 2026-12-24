"""Inspect native objects without extracting private document text into reports."""

from collections.abc import Iterator
from contextlib import ExitStack, closing, contextmanager
from dataclasses import dataclass
from io import BytesIO
from math import ceil, isfinite
from pathlib import Path
from time import perf_counter

import pypdfium2 as pdf
from PIL import Image
from pypdf import PdfReader
from pypdf.constants import UserAccessPermissions as Rights

from ..engine import _PDF_LOCK, DEFAULTS, Settings, _check
from .pages import Page

raw = pdf.raw


@dataclass
class Source:
    data: bytes
    info: dict
    reader: PdfReader | None = None
    doc: pdf.PdfDocument | None = None


def dimensions(w: int, h: int, remaining: int, limits: Settings) -> int:
    if max(w, h) >= 32767:
        raise ValueError("Raster dimension exceeds limit")
    return _check(w, h, remaining, limits)


def classify(
    text: int,
    hidden: int,
    vectors: int,
    images: list,
    complex_page: bool,
    annotations: int,
) -> tuple[str, float, str]:
    if complex_page:
        return "unknown", 0.3, "preserve"
    if images and text and hidden and max(i["coverage"] for i in images) > 0.6:
        return "ocr", 0.9, "preserve"
    if images and (text or vectors or annotations):
        return "mixed", 0.9, "preserve"
    if images:
        if (
            len(images) == 1
            and images[0]["coverage"] >= 0.88
            and images[0]["aligned"]
            and min(images[0]["pixels"]) >= 64
        ):
            return "scan", 0.8, "process-if-requested"
        return "unknown", 0.4, "preserve"
    if text or vectors:
        return "digital", 0.95, "preserve"
    return ("unknown", 0.3, "preserve") if annotations else ("blank", 0.95, "preserve")


def inspect_page(page, native, limits: Settings) -> dict:
    boxes = {
        key: list(map(float, getattr(page, key)))
        for key in ("mediabox", "cropbox", "trimbox", "bleedbox", "artbox")
    }
    unit = float(page.user_unit)
    rot = int(page.rotation) % 360
    left, bottom, right, top = boxes["cropbox"]
    w, h = right - left, top - bottom
    if (
        not all(isfinite(x) for box in boxes.values() for x in box)
        or not 0 < unit <= 75000
        or min(w, h) <= 0
        or max(w, h) * unit > 14400
        or rot % 90
    ):
        raise ValueError("Invalid page geometry")
    bounds = []
    images = []
    text = hidden = vectors = 0
    complex_page = False
    embedded_budget = limits.max_total_pixels
    for n, obj in enumerate(native.get_objects(max_depth=8)):
        if n >= 50000:
            raise ValueError("Page object limit exceeded")
        if not obj.level:
            box = list(obj.get_bounds())
            if not all(map(isfinite, box)):
                raise ValueError("Invalid object bounds")
            bounds.append(box)
        if obj.type == raw.FPDF_PAGEOBJ_TEXT:
            text += 1
            hidden += int(raw.FPDFTextObj_GetTextRenderMode(obj) == 3)
        elif obj.type == raw.FPDF_PAGEOBJ_IMAGE:
            iw, ih = obj.get_px_size()
            embedded_budget = dimensions(iw, ih, embedded_budget, limits)
            x, y, u, v = obj.get_bounds()
            coverage = (
                max(0, min(right, u) - max(left, x))
                * max(0, min(top, v) - max(bottom, y))
                / (w * h)
            )
            images.append(
                {
                    "pixels": [iw, ih],
                    "coverage": coverage,
                    "aligned": max(
                        abs(x - left), abs(y - bottom), abs(u - right), abs(v - top)
                    )
                    < 0.04 * min(w, h),
                    "filters": obj.get_filters(),
                }
            )
        elif obj.type in (raw.FPDF_PAGEOBJ_PATH, raw.FPDF_PAGEOBJ_SHADING):
            vectors += 1
        else:
            complex_page = True
    annots = page.get("/Annots")
    annotations = annots.get_object() if annots else []
    if len(annotations) > 10000:
        raise ValueError("Annotation limit exceeded")
    for ref in annotations:
        rect = ref.get_object().get("/Rect")
        if rect and len(rect) == 4:
            coords = list(map(float, rect))
            if not all(map(isfinite, coords)):
                raise ValueError("Invalid annotation geometry")
            bounds.append(coords)
        else:
            complex_page = True
    resources = page.get("/Resources")
    fonts = resources.get_object().get("/Font") if resources else None
    names = (
        [
            str(font.get_object().get("/BaseFont", "embedded"))
            for font in fonts.get_object().values()
        ]
        if fonts
        else []
    )
    start = perf_counter()
    kind, confidence, route = classify(
        text, hidden, vectors, images, complex_page, len(annotations)
    )
    warnings = []
    if kind == "unknown":
        warnings.append("Uncertain or nested content. Preserve and review")
    if hidden:
        warnings.append("Invisible text may be an OCR layer")
    return {
        "kind": kind,
        "confidence": confidence,
        "route": route,
        "warnings": warnings,
        "classification_ms": (perf_counter() - start) * 1000,
        "boxes": boxes,
        "unit": unit,
        "rotation": rot,
        "points": [d * unit for d in ((h, w) if rot % 180 else (w, h))],
        "text_objects": text,
        "hidden": hidden,
        "vectors": vectors,
        "images": images,
        "fonts": names,
        "annotations": len(annotations),
        "bounds": [
            min(x[0] for x in bounds),
            min(x[1] for x in bounds),
            max(x[2] for x in bounds),
            max(x[3] for x in bounds),
        ]
        if bounds
        else None,
    }


def load(
    path: Path,
    password: str | None,
    stack: ExitStack,
    limits: Settings,
    inspect_only: bool,
) -> Source:
    if not path.is_file():
        raise ValueError("Expected a regular input")
    with path.open("rb") as f:
        data = f.read(limits.max_bytes + 1)
    if len(data) > limits.max_bytes:
        raise ValueError("Input size limit exceeded")
    info = {"file": path.name, "bytes": len(data), "pages": []}
    if not data.startswith(b"%PDF-"):
        with Image.open(BytesIO(data), formats=["JPEG", "PNG"]) as im:
            dimensions(*im.size, limits.max_pixels, limits)
            if getattr(im, "n_frames", 1) != 1:
                raise ValueError("Animated input unsupported")
            # Pillow can return IFDRational for EXIF resolution. Convert it
            # before the inventory is persisted or returned as JSON.
            try:
                dpi = float(im.info.get("dpi", (0, 0))[0])
            except (IndexError, TypeError, ValueError, OverflowError):
                dpi = 0.0
            info.update(
                type=im.format,
                count=1,
                pages=[
                    {
                        "kind": "image",
                        "pixels": im.size,
                        "dpi": dpi if 36 <= dpi <= 1200 else None,
                        "orientation": im.getexif().get(274, 1),
                        "mode": im.mode,
                        "warnings": [],
                    }
                ],
            )
        return Source(data, info)
    reader = stack.enter_context(closing(PdfReader(BytesIO(data), strict=True)))
    info.update(type="PDF", version=reader.pdf_header, encrypted=reader.is_encrypted)
    if reader.is_encrypted:
        if password is None:
            if inspect_only:
                info.update(locked=True, count=None)
                return Source(data, info)
            raise ValueError("Encrypted PDF requires an authorized password")
        access = reader.decrypt(password)
        if not access:
            raise ValueError("Incorrect PDF password")
        rights = Rights.EXTRACT | Rights.MODIFY | Rights.ASSEMBLE_DOC
        if (
            not inspect_only
            and access == 1
            and reader.user_access_permissions & rights != rights
        ):
            raise ValueError("PDF permissions prohibit export")
    doc = stack.enter_context(
        closing(
            pdf.PdfDocument(data, password=password if reader.is_encrypted else None)
        )
    )
    if not 1 <= len(doc) <= limits.max_pages or len(doc) != len(reader.pages):
        raise ValueError("Invalid PDF page count or page limit exceeded")
    root = reader.root_object
    form = root.get("/AcroForm")
    forms = form.get_object() if form else {}
    names = root.get("/Names")
    signed = bool(
        raw.FPDF_GetSignatureCount(doc)
        or "/Perms" in root
        or forms.get("/SigFlags")
        or b"/ByteRange" in data
    )
    info.update(
        count=len(doc),
        signed=signed,
        forms=bool(forms),
        bookmarks="/Outlines" in root,
        attachments=bool(
            "/AF" in root or (names and "/EmbeddedFiles" in names.get_object())
        ),
        tagged="/StructTreeRoot" in root,
        metadata_keys=[
            k
            for k in (reader.metadata or {})
            if k
            in (
                "/Author",
                "/CreationDate",
                "/ModDate",
                "/Creator",
                "/Title",
                "/Subject",
                "/Keywords",
                "/Producer",
            )
        ],
        xmp="/Metadata" in root,
    )
    info["warnings"] = []
    if signed:
        info["warnings"].append(
            "Signature indicators detected. Rewriting can invalidate signatures"
        )
    if any(info[key] for key in ("forms", "bookmarks", "tagged", "attachments")):
        info["warnings"].append(
            "Document features may be lost when pages are reconstructed"
        )
    for i, page in enumerate(reader.pages):
        with closing(doc[i]) as native:
            info["pages"].append(inspect_page(page, native, limits))
    return Source(data, info, reader, doc)


@contextmanager
def inventory(
    paths: list[Path],
    password: str | None = None,
    limits: Settings = DEFAULTS,
    inspect_only: bool = False,
) -> Iterator[tuple[list[Source], list[Page]]]:
    with _PDF_LOCK, ExitStack() as stack:
        sources = []
        pages = []
        if not 1 <= len(paths) <= limits.max_pages:
            raise ValueError("Input count exceeds limit")
        for i, path in enumerate(paths):
            source = load(path, password, stack, limits, inspect_only)
            sources.append(source)
            if sum(len(s.data) for s in sources) > 100 * 1024**2:
                raise ValueError("Aggregate input limit exceeded")
            for j, info in enumerate(source.info["pages"]):
                ident = f"s{i + 1}p{j + 1}"
                info["id"] = ident
                pages.append(Page(ident, i, j))
            if len(pages) > limits.max_pages:
                raise ValueError("Aggregate page limit exceeded")
        yield sources, pages


def render(
    source: Source, index: int, dpi: float, remaining: int, limits: Settings
) -> Image.Image:
    with closing(source.doc[index]) as page:
        scale = dpi * source.info["pages"][index]["unit"] / 72
        w, h = page.get_size()
        dimensions(ceil(w * scale), ceil(h * scale), remaining, limits)
        with closing(
            page.render(scale=scale, draw_annots=True, fill_color=(255, 255, 255, 255))
        ) as bitmap:
            return bitmap.to_pil().convert("RGB")
