"""Pixel centers, clockwise winding in screen coordinates."""

from math import ceil

import cv2
import numpy as np

from .models import Options, Points, Size, Transform


def order(
    points: Points | np.ndarray, size: Size, normalized: bool = False
) -> np.ndarray:
    p = np.asarray(points, dtype=float)
    limit = np.array(size) - 1
    if (
        p.shape != (4, 2)
        or not np.isfinite(p).all()
        or (p < 0).any()
        or (p > (1 if normalized else limit)).any()
    ):
        raise ValueError("Expected four finite in-frame corners")
    if normalized:
        p = p * limit
    p = p.astype(np.float32)
    if not cv2.isContourConvex(p) or cv2.contourArea(p) < 64:
        raise ValueError("Expected convex corners in perimeter order")
    if cv2.contourArea(p, oriented=True) < 0:
        p = p[::-1]
    edges = np.roll(p, -1, axis=0) - p
    lengths = np.linalg.norm(edges, axis=1)
    unit = edges / lengths[:, None]
    if (
        lengths.min() < 5
        or np.max(abs((unit * np.roll(unit, 1, axis=0)).sum(axis=1))) > 0.985
    ):
        raise ValueError("Short edge or near-collinear points")
    # Choose the rightward edge closest to horizontal, breaking ties by height.
    start = max(range(4), key=lambda i: (unit[i, 0], -p[i, 1]))
    return np.roll(p, -start, axis=0).copy()


def check_size(size: Size, limit: int) -> None:
    w, h = size
    if min(size) < 2 or max(size) >= 32767 or w * h > limit:
        raise ValueError("Transformation dimension or pixel limit exceeded")


def warp(
    rgb: np.ndarray, m: np.ndarray, size: Size, cfg: Options
) -> tuple[np.ndarray, Transform]:
    check_size(size, cfg.max_output_pixels)
    if not np.isfinite(m).all() or np.linalg.cond(m) > 1e12:
        raise ValueError("Singular transformation")
    transform = Transform(
        forward=m.tolist(), inverse=np.linalg.inv(m).tolist(), size=size
    )
    flag = {
        "linear": cv2.INTER_LINEAR,
        "nearest": cv2.INTER_NEAREST,
        "cubic": cv2.INTER_CUBIC,
    }[cfg.interpolation]
    return cv2.warpPerspective(
        rgb, m, size, flags=flag, borderValue=(255, 255, 255)
    ), transform


def rectify(
    rgb: np.ndarray, p: np.ndarray, cfg: Options
) -> tuple[np.ndarray, Transform]:
    p = order(p, rgb.shape[1::-1])
    top, right, bottom, left = np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1)
    w, h = round(float(max(top, bottom))) + 1, round(float(max(left, right))) + 1
    if cfg.aspect:
        if w / h < cfg.aspect:
            w = round(h * cfg.aspect)
        else:
            h = round(w / cfg.aspect)
    size = (w, h)
    check_size(size, cfg.max_output_pixels)
    dst = np.float32([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]])
    m = cv2.getPerspectiveTransform(p, dst)
    if not np.allclose(cv2.perspectiveTransform(p[None], m)[0], dst, atol=0.05):
        raise ValueError("Unstable perspective")
    return warp(rgb, m, size, cfg)


def rotate(rgb: np.ndarray, ccw: float, cfg: Options) -> tuple[np.ndarray, Transform]:
    h, w = rgb.shape[:2]
    center = np.array([w - 1, h - 1]) / 2
    m = cv2.getRotationMatrix2D(tuple(center), ccw, 1)
    size = tuple(ceil(v - 1e-8) for v in abs(m[:, :2]) @ [w, h])
    m[:, 2] += (np.array(size) - 1) / 2 - center
    return warp(rgb, np.vstack([m, [0, 0, 1]]), size, cfg)
