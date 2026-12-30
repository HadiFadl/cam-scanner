from collections.abc import Callable
from time import perf_counter

import cv2
import numpy as np
from PIL import Image

from .detection import Debug, detect, mapping, resize
from .enhancement import enhance
from .geometry import check_size, order, rectify, rotate
from .models import DEFAULT, Options, Points, Report
from .orientation import orientation, skew
from .paper_edges import refine_paper_edges


def supported_pale_boundary(rgb: np.ndarray, corners: Points) -> bool:
    """Look for a sustained light-paper transition on all four sides."""
    image = resize(rgb, 960)
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
    points = np.asarray(corners) * mapping(rgb.shape[1::-1], image.shape[1::-1])
    center = points.mean(axis=0)

    def sample(coordinates: np.ndarray) -> np.ndarray:
        x, y = np.rint(coordinates).astype(int).T
        if (
            (x < 0).any()
            or (y < 0).any()
            or (x >= gray.shape[1]).any()
            or (y >= gray.shape[0]).any()
        ):
            return np.zeros(len(coordinates))
        return gray[y, x].astype(float)

    for start, end in zip(points, np.roll(points, -1, axis=0), strict=True):
        edge = start + np.linspace(0.08, 0.92, 48)[:, None] * (end - start)
        step = (center - edge) * 0.045
        inner = sample(edge + step)
        outer = sample(edge - step)
        if np.mean((inner >= 195) & (outer > 0) & (inner - outer >= 8)) < 0.85:
            return False
    return True


def select(
    rgb: np.ndarray, r: Report, corners: Points | None, normalized: bool, debug: Debug
) -> np.ndarray | None:
    cfg = r.settings
    kind = cfg.document_type
    if (
        cfg.enhancement
        and cfg.enhancement.preset == "photo"
        and kind == "auto"
        and corners is None
    ):
        kind = "portrait"
    if kind != "auto":
        r.classification = kind
    if kind in ("portrait", "unknown"):
        r.warnings.append("Protected image type. Geometry skipped")
        r.review_required = kind == "unknown"
        return None
    if corners is not None:
        p = order(corners, r.original, normalized)
        if kind == "auto":
            r.classification = "document"
        return p
    if kind == "scan" or (kind == "print" and cfg.enhancement):
        return None
    if not cfg.auto_crop and kind != "auto":
        return None
    r.candidates, flat = detect(rgb, cfg, debug)
    best = r.candidates[0] if r.candidates else None
    if best:
        r.confidence = best.score
    if kind == "auto":
        if best and best.components.content >= 0.65:
            r.classification = "document"
        elif flat and not best:
            r.classification = "scan"
            return None
    if not cfg.auto_crop:
        r.review_required = r.classification == "unknown"
        return None
    r.review_required = True
    if not best or best.score < cfg.review:
        r.status = "failed"
        r.warnings.append("No reliable boundary. Original retained")
        return None
    competing = any(
        c.score >= cfg.review and c.components.content >= 0.65 for c in r.candidates[1:]
    )
    if (
        cfg.allow_clipped_crop
        and best.path == "silhouette"
        and best.score >= cfg.accept
        and best.components.content >= 0.8
        and not competing
        and set(best.risks)
        <= {
            "Boundary touches frame",
            "Incomplete boundary",
            "Review the visible page boundary before cropping.",
        }
    ):
        r.review_required = False
        r.classification = "document"
        r.warnings.append(
            "Cropped to the visible page. Check edges and use Crop to adjust."
        )
        return order(best.corners, r.original)
    pale_confirmed = (
        cfg.enhancement is not None
        and cfg.enhancement.preset in ("auto", "optical")
        and best.path == "paper"
        and best.components.content >= 0.8
        and best.score >= cfg.accept
        and not competing
        and set(best.risks)
        <= {
            "Weak separation from surroundings",
            "Possible interior frame or content outside boundary",
            "Uncertain page. Check the suggested corners in Crop.",
        }
        and supported_pale_boundary(rgb, best.corners)
    )
    if not pale_confirmed:
        r.warnings.extend(best.risks)
    if best.score < cfg.accept:
        r.warnings.append("Score below automatic threshold")
    if competing:
        r.warnings.append("Multiple plausible boundaries")
    if r.warnings or r.classification == "unknown":
        return None
    p = np.array(best.corners)
    expanded = p + (p - p.mean(axis=0)) * cfg.margin * 2
    if (expanded < 0).any() or (expanded > np.array(r.original) - 1).any():
        r.warnings.append("Safety margin crosses frame")
        return None
    r.review_required = False
    return order(expanded, r.original)


def process(
    rgb: np.ndarray, r: Report, corners: Points | None, normalized: bool, debug: Debug
) -> np.ndarray:
    cfg = r.settings
    p = select(rgb, r, corners, normalized, debug)
    if debug:
        preview = resize(rgb, cfg.detection_edge).copy()
        if p is not None:
            q = np.rint(p * mapping(r.original, preview.shape[1::-1])).astype(np.int32)
            cv2.polylines(preview, [q], True, (0, 255, 0), 2)
        debug("selected", preview)
    if r.review_required:
        if r.status != "failed":
            r.status = "review"
        if not r.warnings:
            r.warnings.append("Uncertain classification")
        return rgb
    if p is not None:
        r.selected = p.tolist()
        rgb, r.perspective = rectify(rgb, p, cfg)
        if (
            corners is None
            and cfg.enhancement
            and cfg.enhancement.preset in ("auto", "optical")
        ):
            refined = refine_paper_edges(rgb)
            r.paper_edges_refined = refined is not rgb
            rgb = refined
    if debug:
        debug("perspective", rgb)
    r.rotation = (
        0 if r.classification == "portrait" else orientation(rgb, cfg, r.warnings)
    )
    if r.rotation:
        rgb, r.orientation = rotate(rgb, -r.rotation, cfg)
    if cfg.deskew and r.classification in ("scan", "document"):
        angle, confidence = skew(rgb, cfg)
        r.estimated_angle, r.skew_confidence = angle, confidence
        if confidence >= cfg.skew_confidence and 0.12 <= abs(angle) <= cfg.max_skew:
            rgb, r.deskew = rotate(rgb, angle, cfg)
            r.applied_angle = angle
        elif confidence < cfg.skew_confidence or abs(angle) > cfg.max_skew:
            r.warnings.append("Deskew skipped. Weak or out-of-range line evidence")
    if debug:
        debug("deskewed", rgb)
    if r.perspective or r.orientation or r.deskew:
        r.status = "processed"
    return rgb


def scan(
    image: Image.Image,
    cfg: Options = DEFAULT,
    *,
    corners: Points | None = None,
    normalized: bool = False,
    debug: Debug = None,
    before_enhancement: Callable[[np.ndarray], None] | None = None,
) -> tuple[Image.Image, Report]:
    start = perf_counter()
    report = Report(settings=cfg, original=image.size, output=image.size)
    result = image
    try:
        check_size(image.size, 25_000_000)
        if image.mode != "RGB":
            raise ValueError("Expected normalized RGB")
        source = np.asarray(image)
        array = process(source, report, corners, normalized, debug)
        check_size(array.shape[1::-1], cfg.max_output_pixels)
        if before_enhancement:
            before_enhancement(array)
        if cfg.enhancement and not report.review_required:
            array = enhance(array, report, debug)
        elif cfg.enhancement:
            report.warnings.append(
                "Enhancement skipped pending geometry or type review"
            )
        if array is not source:
            result = Image.fromarray(array)
        report.output = result.size
    except (ValueError, cv2.error, np.linalg.LinAlgError, OverflowError) as exc:
        report.status = "error"
        report.review_required = True
        report.errors.append(
            "OpenCV processing failed" if isinstance(exc, cv2.error) else str(exc)
        )
    report.duration_ms = (perf_counter() - start) * 1000
    return result, report
