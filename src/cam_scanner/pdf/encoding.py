import zlib
from io import BytesIO
from pathlib import Path

from PIL import Image
from pypdf import PageObject, PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, EncodedStreamObject
from pypdf.generic import NameObject as Name
from pypdf.generic import NumberObject as Number

from .settings import Export, layout


def prepare(image: Image.Image, cfg: Export, log: dict) -> Image.Image:
    if cfg.color == "binary":
        log["warnings"].append("Explicit 1-bit conversion discards color and tones")
        image = image.convert("1", dither=Image.Dither.NONE)
    elif cfg.color == "gray":
        image = image.convert("L")
    elif (
        cfg.color == "auto"
        and image.mode == "RGB"
        and image.convert("HSV").getextrema()[1] == (0, 0)
    ):
        image = image.convert("L")
        if sum(image.histogram()[1:255]) == 0:
            image = image.convert("1")
    if image.mode == "1" and cfg.format == "jpeg":
        image = image.convert("L")
    return image


def downsample(
    image: Image.Image, physical: tuple[float, float], cfg: Export
) -> Image.Image:
    if cfg.resolution:
        target = tuple(max(1, round(v * cfg.resolution / 72)) for v in physical)
        if image.width > target[0] or image.height > target[1]:
            image = image.copy()
            image.thumbnail(target, Image.Resampling.LANCZOS)
    return image


def image_file(
    image: Image.Image, path: Path, cfg: Export, dpi: float, log: dict
) -> None:
    image = prepare(image, cfg, log)
    image.info.clear()
    kwargs = {"dpi": (dpi, dpi)}
    if cfg.format == "jpeg":
        kwargs["quality"] = cfg.quality
        log["jpeg_quality"] = cfg.quality
    elif cfg.format == "tiff":
        kwargs["compression"] = "tiff_deflate"
    image.save(path, format=cfg.format.upper(), **kwargs)
    log.update(
        encoding=cfg.format,
        pixels=image.size,
        mode=image.mode,
        effective_dpi=[dpi, dpi],
    )
    with Image.open(path) as check:
        check.load()
        if (
            check.size != image.size
            or check.mode != image.mode
            or check.getexif().get(274, 1) != 1
        ):
            raise ValueError("Image validation failed")


def embed(
    writer: PdfWriter,
    image: Image.Image,
    natural: tuple[float, float],
    cfg: Export,
    log: dict,
    direct: bytes | None,
) -> PageObject:
    (x, y, w, h), sheet = layout(image.size, natural, cfg)
    size = image.size
    image = downsample(image, (w, h), cfg)
    if size != image.size or cfg.color != "auto":
        direct = None
    if not direct:
        image = prepare(image, cfg, log)
    jpeg = cfg.encoding == "jpeg" or (
        cfg.encoding == "auto"
        and cfg.profile != "lossless"
        and (
            direct
            or cfg.profile in ("compact", "minimum")
            or image.mode == "RGB"
            and log.get("photo")
        )
    )
    if jpeg and image.mode != "1":
        if (
            not direct
            or cfg.jpeg_quality
            or cfg.encoding == "jpeg"
            or cfg.profile in ("compact", "minimum")
        ):
            buf = BytesIO()
            image.save(buf, format="JPEG", quality=cfg.quality)
            data = buf.getvalue()
            log["jpeg_quality"] = cfg.quality
        else:
            data = direct
            log["direct"] = True
        codec = "/DCTDecode"
    else:
        data = zlib.compress(image.tobytes())
        codec = "/FlateDecode"
    stream = EncodedStreamObject()
    stream._data = data
    stream.update(
        {
            Name("/Type"): Name("/XObject"),
            Name("/Subtype"): Name("/Image"),
            Name("/Width"): Number(image.width),
            Name("/Height"): Number(image.height),
            Name("/ColorSpace"): Name(
                "/DeviceRGB" if image.mode == "RGB" else "/DeviceGray"
            ),
            Name("/BitsPerComponent"): Number(1 if image.mode == "1" else 8),
            Name("/Filter"): Name(codec),
        }
    )
    page = writer.add_blank_page(*sheet)
    page[Name("/Resources")] = DictionaryObject(
        {Name("/XObject"): DictionaryObject({Name("/Im0"): writer._add_object(stream)})}
    )
    commands = DecodedStreamObject()
    commands.set_data(f"q {w:.8f} 0 0 {h:.8f} {x:.8f} {y:.8f} cm /Im0 Do Q".encode())
    page[Name("/Contents")] = writer._add_object(commands)
    log.update(
        encoding=codec,
        encoded_bytes=len(data),
        pixels=image.size,
        mode=image.mode,
        placement=[x, y, w, h],
        effective_dpi=[image.width * 72 / w, image.height * 72 / h],
    )
    return page
