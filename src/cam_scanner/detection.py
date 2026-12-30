"""Bounded classical detection, independent of output policy."""

from collections.abc import Callable
from pathlib import Path

import cv2
import numpy as np

from .geometry import order
from .models import Candidate, Factors, Options, Size
from .segmentation import Model, segment

type Debug = Callable[[str, np.ndarray], None] | None


def resize(rgb: np.ndarray, edge: int) -> np.ndarray:
    h, w = rgb.shape[:2]
    ratio = min(1, edge / max(w, h))
    if ratio == 1:
        return rgb
    return cv2.resize(
        rgb,
        (max(1, round(w * ratio)), max(1, round(h * ratio))),
        interpolation=cv2.INTER_AREA,
    )


def mapping(source: Size, target: Size) -> np.ndarray:
    return (np.asarray(target) - 1) / np.maximum(1, np.asarray(source) - 1)


def preprocess(
    rgb: np.ndarray, cfg: Options, debug: Debug = None
) -> tuple[np.ndarray, ...]:
    small = resize(rgb, cfg.detection_edge)
    gray = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    smooth = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(smooth, cfg.canny_low, cfg.canny_high)
    threshold = cv2.adaptiveThreshold(
        smooth, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 5
    )
    kernel = np.ones((5, 5), np.uint8)
    closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, kernel)
    alternate = cv2.morphologyEx(threshold, cv2.MORPH_CLOSE, kernel)
    if debug:
        for name, image in zip(
            ("detection", "gray", "edges", "threshold", "closed", "alternate"),
            (small, gray, edges, threshold, closed, alternate),
            strict=True,
        ):
            debug(name, image)
    return small, gray, edges, closed, alternate


def text_evidence(gray: np.ndarray, mask: np.ndarray) -> float:
    """Count sparse ink-like components on light paper."""
    area = cv2.countNonZero(mask)
    if not area or cv2.mean(gray, mask)[0] < 155:
        return 0.0
    ink = cv2.bitwise_and(cv2.inRange(gray, 0, 145), mask)
    if cv2.countNonZero(ink) > 0.28 * area:
        return 0.0
    contours, _ = cv2.findContours(ink, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    glyphs = lines = 0
    for c in contours[:2000]:
        _, (a, b), _ = cv2.minAreaRect(c)
        if min(a, b) < 1:
            continue
        if max(a, b) > 6 * min(a, b):
            lines += 1
        elif 5 < a * b < area * 0.005:
            glyphs += 1
        if lines >= 4 or glyphs >= 24:
            return 1.0
    return min(1.0, lines / 4 + glyphs / 24)


def evaluate(
    p: np.ndarray,
    gray: np.ndarray,
    support: np.ndarray,
    scale: np.ndarray,
    path: str,
    cfg: Options,
) -> Candidate:
    h, w = gray.shape
    area = cv2.contourArea(p) / (w * h)
    ends = np.roll(p, -1, axis=0)
    vectors = ends - p
    lengths = np.linalg.norm(vectors, axis=1)
    unit = vectors / lengths[:, None]
    angles = abs((unit * np.roll(unit, 1, axis=0)).sum(axis=1))
    ratio = lengths[::2].sum() / lengths[1::2].sum()
    samples = np.rint(np.linspace(p, ends, 120)).astype(int)
    sides = (support[samples[:, :, 1], samples[:, :, 0]] > 0).mean(axis=0)
    mask = np.zeros_like(gray)
    cv2.fillConvexPoly(mask, p.astype(np.int32), 255)
    kernel = np.ones((9, 9), np.uint8)
    inside = cv2.erode(mask, kernel)
    outside = cv2.subtract(cv2.dilate(mask, kernel), mask)
    # A dark frame printed on a larger white sheet can mimic a page edge.
    reach = max(8, round(min(h, w) * 0.025))
    band = cv2.dilate(mask, np.ones((2 * reach + 1, 2 * reach + 1), np.uint8))
    ring = cv2.subtract(band, cv2.dilate(mask, kernel))
    content = text_evidence(gray, inside)
    risks = []
    if p.min() < 3 or (np.array([w - 1, h - 1]) - p).min() < 3:
        risks.append("Boundary touches frame")
    if sides.min() < 0.65:
        risks.append("Incomplete boundary")
    if cv2.mean(gray, inside)[0] - cv2.mean(gray, outside)[0] < 18:
        risks.append("Weak separation from surroundings")
    if cv2.mean(gray, ring)[0] >= cv2.mean(gray, inside)[0] - 10:
        risks.append("Possible interior frame or content outside boundary")
    if content < 0.65:
        risks.append("Insufficient document evidence")
    factors = Factors(
        area=min(1.0, float(np.sqrt(area / 0.45))),
        edge=float(sides.mean()),
        geometry=max(0.0, 1 - float(angles.mean())),
        content=content,
        aspect=min(1.0, 8 * min(float(ratio), 1 / float(ratio))),
    )
    return Candidate(
        corners=(p * scale).tolist(),
        components=factors,
        score=factors.score(cfg.weights),
        risks=risks,
        path=path,
    )


def duplicate(a: Candidate, b: Candidate) -> bool:
    first, second = np.float32(a.corners), np.float32(b.corners)
    intersection, _ = cv2.intersectConvexConvex(first, second)
    return intersection > 0.90 * (
        cv2.contourArea(first) + cv2.contourArea(second) - intersection
    )


def detect(
    rgb: np.ndarray,
    cfg: Options,
    debug: Debug = None,
    *,
    provider: tuple[Model, Path] | None = None,
) -> tuple[list[Candidate], bool]:
    small, gray, edges, closed, alternate = preprocess(rgb, cfg, debug)
    h, w = gray.shape
    scale = mapping((w, h), rgb.shape[1::-1])
    support = cv2.dilate(edges, np.ones((7, 7), np.uint8))
    candidates = []
    overlay = small.copy() if debug else None
    for name, binary in (("canny", closed), ("adaptive", alternate)):
        if name == "adaptive":
            # Evaluate the alternate path against softer gradients independently.
            soft = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 15, 40)
            support = cv2.dilate(cv2.bitwise_or(edges, soft), np.ones((7, 7), np.uint8))
        contours, _ = cv2.findContours(binary, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        if debug:
            cv2.drawContours(overlay, contours, -1, (0, 255, 0), 1)
        for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:64]:
            if cv2.contourArea(contour) < cfg.min_area * w * h:
                break
            q = cv2.approxPolyDP(contour, 0.018 * cv2.arcLength(contour, True), True)
            if (
                len(q) != 4
                or not cfg.min_area <= cv2.contourArea(q) / (w * h) <= cfg.max_area
            ):
                continue
            try:
                p = order(q[:, 0], (w, h))
            except ValueError:
                continue
            candidates.append(evaluate(p, gray, support, scale, name, cfg))
    # A bright sheet against pale backing may have no usable Canny contour.
    # The scanner checks the pale-paper proposal against all four sides.
    if not candidates and min(w, h) >= 128:
        proposals = []
        border = np.concatenate((gray[0], gray[-1], gray[:, 0], gray[:, -1]))
        floor = float(np.median(border))
        ceiling = float(np.percentile(gray, 90))
        if 110 < floor < ceiling - 7 and ceiling > 175:
            _, paper = cv2.threshold(
                gray, (floor + ceiling) / 2, 255, cv2.THRESH_BINARY
            )
            paper = cv2.morphologyEx(paper, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
            proposals.append(("paper", paper))
        if provider and not proposals:
            mask = segment(*provider, small)
            if mask is not None:
                proposals.append(("model", mask))
        for path, paper in proposals:
            if debug:
                debug(path + "-proposal", paper)
            contours, _ = cv2.findContours(
                paper, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
            )
            for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:4]:
                q = cv2.approxPolyDP(
                    contour, 0.016 * cv2.arcLength(contour, True), True
                )
                if (
                    len(q) != 4
                    or not cfg.min_area <= cv2.contourArea(q) / (w * h) <= cfg.max_area
                ):
                    continue
                try:
                    p = order(q[:, 0], (w, h))
                except ValueError:
                    continue
                candidate = evaluate(p, gray, support, scale, path, cfg)
                if candidate.components.content >= 0.65:
                    candidate.risks.append(
                        "Uncertain page. Check the suggested corners in Crop."
                    )
                    candidates.append(candidate)
    # A bright photographed sheet can be interrupted by texture, curl, or
    # the image frame. Its visible silhouette gives a reviewable crop.
    if not any(c.components.content >= 0.65 for c in candidates) and min(w, h) >= 128:
        smooth = cv2.GaussianBlur(gray, (7, 7), 0)
        _, paper = cv2.threshold(smooth, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
        k = max(5, round(min(w, h) * 0.016) | 1)
        paper = cv2.morphologyEx(paper, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
        contours, _ = cv2.findContours(
            paper, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )
        for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:3]:
            q = cv2.approxPolyDP(contour, 0.018 * cv2.arcLength(contour, True), True)
            area = cv2.contourArea(q) / (w * h)
            if len(q) != 4 or not cfg.min_area <= area <= cfg.max_area:
                continue
            try:
                p = order(q[:, 0], (w, h))
            except ValueError:
                continue
            candidate = evaluate(p, gray, support, scale, "silhouette", cfg)
            if candidate.components.content >= 0.65:
                candidate.risks.append(
                    "Review the visible page boundary before cropping."
                )
                candidates.append(candidate)
    unique = []
    for c in sorted(candidates, key=lambda c: c.score, reverse=True):
        if not any(duplicate(c, other) for other in unique):
            unique.append(c)
    if debug:
        debug("contours", overlay)
        overlay = small.copy()
        for c in unique:
            cv2.polylines(overlay, [np.int32(c.corners / scale)], True, (255, 0, 0), 2)
        debug("candidates", overlay)
    paper_level = float(np.percentile(gray, 85))
    scan = (
        text_evidence(gray, np.full_like(gray, 255)) >= 0.8
        and np.mean(gray > 200) > 0.78
        and all(
            np.mean(side > 200) > 0.9 and abs(np.median(side) - paper_level) < 10
            for side in (gray[0], gray[-1], gray[:, 0], gray[:, -1])
        )
    )
    return unique, bool(scan)
