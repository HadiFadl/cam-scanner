"""Single-channel operations on uint8 luminance."""

import cv2
import numpy as np

from .presets import Enhancement


def shadows(y: np.ndarray, field: np.ndarray, strength: float) -> np.ndarray:
    if not strength:
        return y
    target = max(240, float(np.percentile(field, 95)))
    gain = 1 + strength * np.clip(
        target / np.maximum(field.astype(np.float32), 64) - 1, 0, 0.85
    )
    gain = cv2.resize(gain, y.shape[::-1], interpolation=cv2.INTER_LINEAR)
    return cv2.multiply(y, gain, dtype=cv2.CV_8U)


def whiten(y: np.ndarray, mask: np.ndarray, strength: float) -> np.ndarray:
    # Feather the protection mask to avoid abrupt changes near strokes.
    if not strength:
        return y
    levels = np.arange(256)
    lift = np.rint(
        (250 - levels).clip(0, 30) * np.clip((levels - 155) / 65, 0, 1) * strength
    )
    amount = cv2.LUT(y, lift.astype(np.uint8))
    weight = cv2.GaussianBlur(cv2.bitwise_not(mask), (7, 7), 0)
    return cv2.add(y, cv2.multiply(amount, weight, scale=1 / 255))


def balance(rgb: np.ndarray, mask: np.ndarray, strength: float) -> np.ndarray:
    if not strength:
        return rgb
    means = np.array(cv2.mean(rgb, cv2.bitwise_not(mask))[:3])
    shift = np.clip(means.mean() - means, -8, 8) * strength
    return cv2.add(rgb, tuple(map(float, shift)))


def denoise(y: np.ndarray, strength: float) -> np.ndarray:
    if not strength:
        return y
    smooth = cv2.bilateralFilter(y, 5, 16, 2)
    return cv2.addWeighted(y, 1 - strength, smooth, strength, 0)


def tone(y: np.ndarray, cfg: Enhancement) -> np.ndarray:
    levels = np.arange(256, dtype=float)
    if cfg.stretch:
        lo, hi = np.percentile(y[::3, ::3], [1, 99])
        if hi - lo > 32:
            levels += cfg.stretch * (
                np.clip((levels - lo) * 255 / (hi - lo), 0, 255) - levels
            )
    levels = 255 * (levels / 255) ** (1 / cfg.gamma)
    # Endpoint-preserving contrast around midtones.
    levels += (
        (cfg.contrast or 0) * (levels - 128) * 4 * levels * (255 - levels) / 255**2
    )
    levels += 255 * (cfg.brightness or 0)
    out = cv2.LUT(y, np.rint(levels.clip(0, 255)).astype(np.uint8))
    if cfg.clahe:
        local = cv2.createCLAHE(clipLimit=1.6, tileGridSize=(8, 8)).apply(out)
        out = cv2.addWeighted(out, 1 - cfg.clahe, local, cfg.clahe, 0)
    return out


def sharpen(y: np.ndarray, strength: float) -> np.ndarray:
    if not strength:
        return y
    blur = cv2.GaussianBlur(y, (5, 5), 1)
    delta = cv2.subtract(y, blur, dtype=cv2.CV_16S)
    delta[abs(delta) < 4] = 0
    np.clip(delta, -20, 20, out=delta)
    return cv2.addWeighted(y, 1, delta, strength, 0, dtype=cv2.CV_8U)


def binary(y: np.ndarray, cfg: Enhancement) -> np.ndarray:
    if cfg.threshold == "otsu":
        threshold, _ = cv2.threshold(y, 0, 255, cv2.THRESH_OTSU)
        return cv2.threshold(
            y, min(254, max(0, threshold - cfg.offset + 7)), 255, cv2.THRESH_BINARY
        )[1]
    k = cfg.window or min(151, max(15, round(min(y.shape) * 0.045) | 1))
    if cfg.threshold == "sauvola":
        mean = cv2.boxFilter(y, cv2.CV_32F, (k, k))
        var = cv2.sqrBoxFilter(y, cv2.CV_32F, (k, k))
        var -= mean * mean
        np.maximum(var, 0, out=var)
        np.sqrt(var, out=var)
        mean *= 1 + cfg.sauvola_k * (var / cfg.sauvola_r - 1)
        return (y > mean - cfg.offset + 7).astype(np.uint8) * 255
    method = (
        cv2.ADAPTIVE_THRESH_MEAN_C
        if cfg.threshold == "mean"
        else cv2.ADAPTIVE_THRESH_GAUSSIAN_C
    )
    return cv2.adaptiveThreshold(y, 255, method, cv2.THRESH_BINARY, k, cfg.offset)


def recolor(
    rgb: np.ndarray, y: np.ndarray, updated: np.ndarray, preserve: bool
) -> np.ndarray:
    from .quality import chroma

    # The pointwise operation has no halo. Limit temporary channel copies to a strip.
    out = np.empty_like(rgb)
    for top in range(0, len(y), 256):
        rows = slice(top, top + 256)
        delta = cv2.subtract(updated[rows], y[rows], dtype=cv2.CV_16S)
        if preserve:
            delta[chroma(rgb[rows]) > 20] = 0
        cv2.merge(
            [cv2.add(c, delta, dtype=cv2.CV_8U) for c in cv2.split(rgb[rows])],
            out[rows],
        )
    return out
