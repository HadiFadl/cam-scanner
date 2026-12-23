"""Heuristic quality measurements on bounded, aligned samples."""

import cv2
import numpy as np

from .detection import resize


def gray(rgb: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)


def chroma(rgb: np.ndarray) -> np.ndarray:
    r, g, b = cv2.split(rgb)
    return cv2.max(r, cv2.max(g, b)) - cv2.min(r, cv2.min(g, b))


def illumination(y: np.ndarray) -> np.ndarray:
    k = max(3, round(min(y.shape) * 0.055) | 1)
    closed = cv2.morphologyEx(y, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    return cv2.GaussianBlur(closed, (0, 0), max(1, k / 5))


def analyze(rgb: np.ndarray) -> tuple[dict[str, float], np.ndarray]:
    sample = resize(rgb, 800)
    y = gray(sample)
    field = illumination(y)
    dark, light = np.percentile(field, [5, 95])
    ink = cv2.subtract(field, y) > 12
    colored = chroma(sample) > 24
    paper = ~(ink | colored)
    channels = cv2.mean(sample, paper.astype(np.uint8))[:3]
    lap = cv2.Laplacian(y, cv2.CV_32F)
    return {
        "brightness": float(y.mean()),
        "contrast": float(y.std()),
        "uniformity": float(1 - field.std() / 255),
        "shadow": float((light - dark) / max(light, 1)),
        "cast": float(np.ptp(channels)),
        "blur": 100 / (100 + float(lap.var())),
        "noise": float(np.median(abs(lap)) / 0.6745 / 4.47),
        "highlights": float((y >= 254).mean()),
        "blacks": float((y <= 1).mean()),
        "separation": float(field[ink].mean() - y[ink].mean()) if ink.any() else 0.0,
        "ink": float(ink.mean()),
        "graphics": float(colored.mean()),
        "paper": float(paper.mean()),
        "background": float(np.median(field)),
    }, field


def compare(
    source: np.ndarray,
    result: np.ndarray,
    binary: bool,
    color: bool,
    local_ink: bool = False,
) -> tuple[dict[str, float], list[str]]:
    a, b = resize(source, 1000), resize(result, 1000)
    x, y = gray(a), gray(b)
    if local_ink:
        # A one-sided illumination step is not ink. Still validate its edges below.
        k = max(5, round(min(x.shape) * 0.04) | 1)
        closed = cv2.morphologyEx(x, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
        ink = cv2.subtract(closed, x) > 10
    else:
        ink = cv2.subtract(illumination(x), x) > 16
    retained = cv2.subtract(illumination(y), y) > 6
    edges = cv2.Canny(x, 40, 100) > 0
    nearby = cv2.dilate(cv2.Canny(y, 25, 70), np.ones((3, 3), np.uint8)) > 0
    colored = chroma(a) > 25
    if binary:
        # Pale highlighter fill is intentionally lost in binary. Check dark ink and edges separately.
        ink &= ~(colored & (x > 200))
    check = ink | edges | colored

    def share(mask: np.ndarray, ok: np.ndarray) -> float:
        return float(ok[mask].mean()) if mask.any() else 1.0

    contrast = float(y.std() - x.std())
    metrics = {
        "foreground": share(ink, retained),
        "edges": share(edges, nearby),
        "highlight_loss": 1 - share(check, (y < 254) | (x >= 254)),
        "dark_loss": 1 - share(check, (y > 1) | (x <= 1)),
        "contrast_change": contrast,
        "color_error": float(cv2.absdiff(a, b)[colored].mean())
        if colored.any()
        else 0.0,
        "detail_ratio": float(
            cv2.Laplacian(y, cv2.CV_32F).std()
            / max(1, cv2.Laplacian(x, cv2.CV_32F).std())
        ),
    }
    risks = []
    if metrics["foreground"] < (0.80 if binary else 0.92) or metrics["edges"] < (
        0.65 if binary else 0.80
    ):
        risks.append("Foreground or edge loss")
    if not binary:
        if (
            max(metrics["highlight_loss"], metrics["dark_loss"]) > 0.12
            or contrast < -18
        ):
            risks.append("Clipping or contrast loss")
        if metrics["detail_ratio"] > 2.2:
            risks.append("Excessive high-frequency detail")
        if color and metrics["color_error"] > 22:
            risks.append("Color drift")
    elif np.mean(y < 128) > 0.75:
        risks.append("Excessive binary ink coverage")
    return metrics, risks


def paper_light(rgb: np.ndarray, smooth: np.ndarray) -> np.ndarray:
    """Recover abrupt shadow transitions without tracking thin ink."""
    sample = gray(resize(rgb, 800))
    k = max(5, round(min(sample.shape) * 0.04) | 1)
    closed = cv2.morphologyEx(sample, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    # Use a sharp estimate at a step edge and keep smooth gradients elsewhere.
    step = cv2.absdiff(closed, smooth)
    return np.where(step >= 4, closed, smooth)


def bend(rgb: np.ndarray) -> float:
    """Median deviation of long horizontal ink runs from their chords."""
    sample = gray(resize(rgb, 800))
    h, w = sample.shape
    ink = cv2.threshold(sample, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)[1]
    joined = cv2.morphologyEx(
        ink, cv2.MORPH_CLOSE, np.ones((5, max(5, w // 8)), np.uint8)
    )
    contours, _ = cv2.findContours(joined, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    offsets = []
    for c in sorted(contours, key=cv2.contourArea, reverse=True)[:48]:
        x, y, width, height = cv2.boundingRect(c)
        if width < w * 0.32 or height > h * 0.16:
            continue
        strips = np.array_split(joined[y : y + height, x : x + width], 5, axis=1)
        if all(s.any() for s in strips):
            ys = [float(np.median(np.nonzero(s)[0])) for s in strips]
            offsets.append((ys[2] - (ys[0] + ys[-1]) / 2) / h)
    return abs(float(np.median(offsets))) if len(offsets) >= 3 else 0
