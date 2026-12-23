"""Read one bounded snapshot and deliver independent RGB pages in order."""

from contextlib import closing
from io import BytesIO
from math import ceil, isfinite
from pathlib import Path
from threading import RLock
from typing import Protocol

import pypdfium2 as pdfium
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field, PositiveInt

_PDF_LOCK = RLock()  # PDFium cannot be called concurrently, even across documents.


class Settings(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True)
    max_bytes: PositiveInt = 50 * 1024**2
    max_pages: PositiveInt = 100
    max_pixels: PositiveInt = 25_000_000
    max_total_pixels: PositiveInt = 250_000_000
    dpi: int = Field(default=144, ge=36, le=600)
    preview_edge: PositiveInt = 1600
    thumbnail_edge: PositiveInt = 256


class InputError(ValueError):
    """A source cannot safely be decoded."""


class PageSink(Protocol):
    def __call__(self, number: int, image: Image.Image, /) -> None: ...


def resized(image: Image.Image, edge: int) -> Image.Image:
    result = image.copy()
    result.thumbnail((edge, edge), Image.Resampling.LANCZOS)
    return result


def _check(width: int, height: int, remaining: int, cfg: Settings) -> int:
    pixels = width * height
    if min(width, height) <= 0 or pixels > min(remaining, cfg.max_pixels):
        raise InputError("Invalid dimensions or pixel limit exceeded")
    return remaining - pixels


def _photo(data: bytes, cfg: Settings) -> Image.Image:
    with Image.open(BytesIO(data), formats=["JPEG", "PNG"]) as source:
        _check(*source.size, cfg.max_total_pixels, cfg)
        if getattr(source, "n_frames", 1) != 1:
            raise InputError("Animated images are unsupported")
        if source.format == "PNG":
            source.verify()
    with Image.open(BytesIO(data), formats=["JPEG", "PNG"]) as source:
        image = ImageOps.exif_transpose(source)
        if image.has_transparency_data:
            rgba = image.convert("RGBA")
            white = Image.new("RGB", image.size, "white")
            white.paste(rgba, mask=rgba.getchannel("A"))
            return white
        if image.mode.startswith("I;16"):
            return image.convert("I").point(lambda x: x / 257).convert("RGB")
        return image.convert("RGB")


def _pdf(data: bytes, sink: PageSink, cfg: Settings) -> int:
    scale = cfg.dpi / 72
    remaining = cfg.max_total_pixels
    with _PDF_LOCK, closing(pdfium.PdfDocument(data)) as doc:
        count = len(doc)
        if not 1 <= count <= cfg.max_pages:
            raise InputError("Empty PDF or page limit exceeded")
        for index in range(count):
            with closing(doc[index]) as page:
                width, height = page.get_size()
                if not (isfinite(width) and isfinite(height)):
                    raise InputError("Invalid PDF dimensions")
                remaining = _check(
                    ceil(width * scale), ceil(height * scale), remaining, cfg
                )
                with closing(page.render(scale=scale)) as bitmap:
                    image = bitmap.to_pil().convert("RGB")
            sink(index + 1, image)
            del image
        return count


DEFAULTS = Settings()


def ingest(path: Path, sink: PageSink, cfg: Settings = DEFAULTS) -> int:
    if not path.is_file():
        raise InputError("Expected a regular input file")
    with path.open("rb") as source:
        data = source.read(cfg.max_bytes + 1)
    if len(data) > cfg.max_bytes:
        raise InputError("File size limit exceeded")
    if data.startswith(b"%PDF-"):
        try:
            return _pdf(data, sink, cfg)
        except pdfium.PdfiumError as exc:
            raise InputError(
                "Cannot read PDF. Check for damage or password protection"
            ) from exc
    try:
        image = _photo(data, cfg)
    except InputError:
        raise
    except (
        OSError,
        ValueError,
        RuntimeError,
        OverflowError,
        SyntaxError,
        Image.DecompressionBombError,
        EOFError,
    ) as exc:
        raise InputError("Cannot decode image. Expected JPEG, PNG or PDF") from exc
    sink(1, image)
    return 1
