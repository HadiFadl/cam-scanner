"""Refine a rectified page using bounded, smooth paper edge measurements."""

import cv2
import numpy as np


def _edge(
    side: np.ndarray, level: float, *, near_white: bool = False
) -> np.ndarray | None:
    depth, length = side.shape
    region = side[: round(depth * 0.12)]
    bright = (region >= level).astype(np.uint8)
    stable = cv2.erode(bright, np.ones((5, 1), np.uint8), anchor=(0, 0))
    first = stable.argmax(axis=0)
    columns = np.arange(length)
    usable = (
        stable.any(axis=0)
        & (first >= (2 if near_white else 3))
        & (first < len(region) - 7)
        & (columns > length * 0.04)
        & (columns < length * 0.96)
    )
    # Require a clear change from the exterior to a sustained bright interior.
    gap = side[np.minimum(first + 5, depth - 1), columns].astype(float)
    gap -= side[np.maximum(first - 3, 0), columns]
    usable &= gap >= (10 if near_white else 20)
    if usable.mean() < 0.50:
        return None
    axis = np.linspace(-1, 1, length)
    fit = np.polynomial.polynomial.polyval(
        axis, np.polynomial.polynomial.polyfit(axis[usable], first[usable], 2)
    )
    residual = abs(first[usable] - fit[usable])
    if (
        np.percentile(residual, 90) > max(3, depth * 0.008)
        or fit.min() < -depth * 0.02
        or fit.max() > depth * (0.04 if near_white else 0.10)
    ):
        return None
    # Step slightly into the paper to exclude the transition pixels.
    return np.clip(fit + 2, 0, depth * 0.10).astype(np.float32)


def refine_paper_edges(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    if min(w, h) < 220:
        return rgb
    scale = min(1, 960 / max(w, h))
    sample = cv2.resize(
        rgb, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA
    )
    sh, sw = sample.shape[:2]
    gray = cv2.GaussianBlur(cv2.cvtColor(sample, cv2.COLOR_RGB2GRAY), (7, 7), 0)
    level = float(np.percentile(gray[sh // 5 : -sh // 5, sw // 5 : -sw // 5], 75))
    if level < 166:
        return rgb
    profiles = []
    for side in (gray, gray[::-1], gray.T, gray.T[::-1]):
        profile = _edge(side, level - 26)
        if profile is None and level >= 225:
            profile = _edge(side, level - 8, near_white=True)
        profiles.append(profile)
    top, bottom, left, right = profiles
    if all(profile is None for profile in (top, bottom, left, right)):
        return rgb

    def scaled(profile: np.ndarray | None, count: int, factor: float) -> np.ndarray:
        if profile is None:
            return np.zeros(count, dtype=np.float32)
        return cv2.resize(profile[None], (count, 1))[0] * factor

    out_w = w - round(
        sum(float(np.median(p)) for p in (left, right) if p is not None) * w / sw
    )
    out_h = h - round(
        sum(float(np.median(p)) for p in (top, bottom) if p is not None) * h / sh
    )
    top = scaled(top, out_w, h / sh)
    bottom = scaled(bottom, out_w, h / sh)
    left = scaled(left, out_h, w / sw)
    right = scaled(right, out_h, w / sw)
    u = np.linspace(0, 1, out_w, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, out_h, dtype=np.float32)
    result = np.empty((out_h, out_w, 3), dtype=np.uint8)
    # Warp in strips to keep the working memory bounded at export resolution.
    for start in range(0, out_h, 256):
        rows = slice(start, start + 256)
        x = left[rows, None] + u * (w - 1 - left[rows, None] - right[rows, None])
        y = top[None, :] + v[rows, None] * (h - 1 - top[None, :] - bottom[None, :])
        result[rows] = cv2.remap(
            rgb, x, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE
        )
    return result
