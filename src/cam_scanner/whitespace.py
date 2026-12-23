"""Full-resolution protection mask and conservative outer margin proposals."""

import cv2
import numpy as np

from .presets import Assessment, Rect
from .quality import chroma


def content_mask(rgb: np.ndarray, y: np.ndarray) -> np.ndarray:
    size = max(5, min(91, round(min(y.shape) * 0.03) | 1))
    local = cv2.morphologyEx(y, cv2.MORPH_CLOSE, np.ones((size, size), np.uint8))
    ink = cv2.compare(cv2.subtract(local, y), 3, cv2.CMP_GE)
    color = cv2.compare(chroma(rgb), 16, cv2.CMP_GE)
    edges = cv2.Canny(y, 12, 30)
    kernel = np.ones((3, 3), np.uint8)
    faint = cv2.compare(cv2.morphologyEx(y, cv2.MORPH_GRADIENT, kernel), 3, cv2.CMP_GE)
    return cv2.dilate(ink | color | edges | faint, kernel)


def propose(mask: np.ndarray, a: Assessment, warnings: list[str]) -> Rect | None:
    cfg = a.effective
    h, w = mask.shape
    pixels = cv2.countNonZero(mask)
    if cfg.manual_trim is not None:
        a.proposed = cfg.manual_trim
    elif pixels:
        x, y, bw, bh = cv2.boundingRect(mask)
        l, t, r, b = cfg.margins or (cfg.padding,) * 4
        a.proposed = (
            max(0, x - round(l * w)),
            max(0, y - round(t * h)),
            min(w, x + bw + round(r * w)),
            min(h, y + bh + round(b * h)),
        )
        left, top, right, bottom = a.proposed
        dx, dy = int(w * cfg.max_trim), int(h * cfg.max_trim)
        a.proposed = (
            min(left, dx),
            min(top, dy),
            max(right, w - dx),
            max(bottom, h - dy),
        )
    if not pixels or not a.proposed:
        warnings.append("No confident foreground. Full page retained")
        return None
    l, t, r, b = a.proposed
    if not (0 <= l < r <= w and 0 <= t < b <= h):
        raise ValueError("Invalid manual trim rectangle")
    fraction = pixels / (w * h)
    a.confidence = min(1.0, pixels / 150, fraction / 0.002) if fraction < 0.65 else 0.0
    if (
        a.confidence < cfg.trim_confidence
        or min(r - l, b - t) < cfg.min_dimension
        or cv2.countNonZero(mask[t:b, l:r]) != pixels
        or a.confidence == 0
    ):
        warnings.append(
            "Trim uncertain or overlaps protected content. Full page retained"
        )
        return None
    return a.proposed if a.proposed != (0, 0, w, h) else None
