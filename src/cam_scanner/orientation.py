import cv2
import numpy as np

from .detection import resize
from .models import Options


def orientation(rgb: np.ndarray, cfg: Options, warnings: list[str]) -> int:
    """Return clockwise degrees. A future reading-direction provider can use RGB."""
    if cfg.rotation == "auto":
        warnings.append("Reading direction uncertain without OCR. Rotation skipped")
        return 0
    return cfg.rotation


def skew(rgb: np.ndarray, cfg: Options) -> tuple[float, float]:
    small = resize(rgb, cfg.detection_edge)
    gray = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    h, w = gray.shape
    edges = cv2.Canny(gray, 50, 150)
    lines = cv2.HoughLinesP(
        edges,
        1,
        np.pi / 720,
        threshold=max(15, w // 16),
        minLineLength=max(15, w // 7),
        maxLineGap=max(3, w // 60),
    )
    if lines is None:
        return 0.0, 0.0
    x, y, u, v = lines[:, 0].T
    angles = np.degrees(np.arctan2(v - y, u - x))
    valid = (abs(angles) <= 25) & (y > 0.035 * h) & (y < 0.965 * h)
    if not valid.any():
        return 0.0, 0.0
    median = np.median(angles[valid])
    good = valid & (abs(angles - median) < 0.8)
    rows = len(np.unique((y[good] + v[good]) / 2 // max(8, h * 0.035)))
    confidence = min(1.0, rows / 5) * good.sum() / valid.sum()
    if not good.any():
        return 0.0, 0.0
    return float(np.median(angles[good])), float(confidence)
