"""Preserve native streams. Crop in unrotated default user coordinates."""

from copy import copy

import cv2
import numpy as np
from PIL import Image
from pypdf import PageObject
from pypdf.generic import RectangleObject

from ..engine import Settings
from ..quality import gray
from ..whitespace import content_mask
from .analysis import Source, render
from .settings import Edit, Export


def crop(
    page: PageObject,
    source: Source,
    index: int,
    edit: Edit,
    cfg: Export,
    limits: Settings,
    log: dict,
) -> None:
    info = source.info["pages"][index]
    l, b, r, t = info["boxes"]["cropbox"]
    w, h = r - l, t - b
    bounds = info["bounds"]
    if not edit.crop and not edit.trim:
        return
    if edit.crop:
        x, y, u, v = edit.crop
        if not l <= x < u <= r or not b <= y < v <= t:
            raise ValueError("Crop outside visible page")
        log["warnings"].append(
            "Explicit CropBox may hide content. This is not redaction"
        )
    else:
        if (
            not bounds
            or info["kind"] not in ("mixed", "digital")
            or source.info["forms"]
        ):
            log["warnings"].append("No reliable digital crop. Preserved full page")
            return
        preview = render(
            source, index, 1000 * 72 / max(info["points"]), limits.max_pixels, limits
        )
        rgb = np.asarray(preview)
        mask = content_mask(rgb, gray(rgb))
        if not cv2.countNonZero(mask):
            log["warnings"].append("Blank preview. No crop")
            return
        px, py, pw, ph = cv2.boundingRect(mask)
        xs, ys = [], []
        for a, c in (
            (px / preview.width, py / preview.height),
            ((px + pw) / preview.width, (py + ph) / preview.height),
        ):
            fx, fy = {0: (a, 1 - c), 90: (c, a), 180: (1 - a, c), 270: (1 - c, 1 - a)}[
                info["rotation"]
            ]
            xs.append(l + fx * w)
            ys.append(b + fy * h)
        left, top, right, bottom = (
            (edit.trim_padding,) * 4 if edit.trim_padding is not None else cfg.padding
        )
        limit = edit.trim_limit if edit.trim_limit is not None else cfg.max_trim
        x = max(l, min(min(xs), bounds[0]) - left * w)
        y = max(b, min(min(ys), bounds[1]) - bottom * h)
        u = min(r, max(max(xs), bounds[2]) + right * w)
        v = min(t, max(max(ys), bounds[3]) + top * h)
        x, y, u, v = (
            min(x, l + w * limit),
            min(y, b + h * limit),
            max(u, r - w * limit),
            max(v, t - h * limit),
        )
        if min(u - x, v - y) * info["unit"] < cfg.min_points:
            log["warnings"].append("Proposed crop too small")
            return
    page.cropbox = RectangleObject((x, y, u, v))
    log["cropbox"] = [x, y, u, v]


def place_native(
    writer, page: PageObject, source: Source, info: dict, cfg: Export, log: dict
) -> None:
    """Wrap existing streams in a clipped transform without decoding their content."""
    from pypdf.generic import ArrayObject, DecodedStreamObject, NameObject, NumberObject

    from .settings import layout

    if (
        cfg.paper in ("original", "auto", "fit")
        and not any(cfg.margins)
        and cfg.orientation == "auto"
    ):
        return
    if (
        info["annotations"]
        or any(source.info[k] for k in ("bookmarks", "forms", "tagged", "attachments"))
        or info["kind"] == "unknown"
    ):
        log["warnings"].append(
            "Native layout skipped for complex structure or destinations"
        )
        return
    rotation = page.rotation % 360
    box = page.cropbox
    left, bottom, right, top = map(float, box)
    width, height = right - left, top - bottom
    display = (height, width) if rotation % 180 else (width, height)
    natural = tuple(d * float(page.user_unit) for d in display)
    (x, y, w, h), (sw, sh) = layout(display, natural, cfg)
    # Invert the viewer's /Rotate to place content in unrotated page space.
    dx, dy = {
        0: (x, y),
        90: (sh - y - h, x),
        180: (sw - x - w, sh - y - h),
        270: (y, sw - x - w),
    }[rotation]
    scale = w / display[0]

    def stream(data: bytes):
        wrapper = DecodedStreamObject()
        wrapper.set_data(data)
        return writer._add_object(wrapper)

    prefix = (
        f"q {scale:.12f} 0 0 {scale:.12f} {dx - left * scale:.10f} {dy - bottom * scale:.10f} cm "
        f"{left:.10f} {bottom:.10f} {width:.10f} {height:.10f} re W n\n"
    )
    if "/Contents" in page:
        previous = page["/Contents"]
        parts = (
            list(previous)
            if isinstance(previous, ArrayObject)
            else [page.raw_get("/Contents")]
        )
        page[NameObject("/Contents")] = ArrayObject(
            [stream(prefix.encode()), *parts, stream(b"\nQ")]
        )
    page[NameObject("/UserUnit")] = NumberObject(1)
    for key in ("/TrimBox", "/ArtBox", "/BleedBox"):
        page.pop(key, None)
    page.mediabox = RectangleObject(
        (0, 0, sh, sw) if rotation % 180 else (0, 0, sw, sh)
    )
    page.cropbox = RectangleObject(page.mediabox)
    log["placement"] = [x, y, w, h]


def visible_image(
    image: Image.Image,
    source: Source,
    index: int,
    edit: Edit,
    cfg: Export,
    limits: Settings,
    log: dict,
) -> Image.Image:
    """Use the same visible rectangle for native previews and image downloads."""
    info = source.info["pages"][index]
    crop(copy(source.reader.pages[index]), source, index, edit, cfg, limits, log)
    if "cropbox" in log:
        l, b, r, t = info["boxes"]["cropbox"]
        x, y, u, v = log["cropbox"]
        a, c, d, f = (
            (x - l) / (r - l),
            (y - b) / (t - b),
            (u - l) / (r - l),
            (v - b) / (t - b),
        )
        rect = {
            0: (a, 1 - f, d, 1 - c),
            90: (c, a, f, d),
            180: (1 - d, c, 1 - a, f),
            270: (1 - f, 1 - d, 1 - c),
        }[info["rotation"]]
        image = image.crop(
            tuple(
                round(value * dim)
                for value, dim in zip(rect, image.size * 2, strict=True)
            )
        )
    return image
