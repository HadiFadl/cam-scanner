"""Measure automatic crops on a local, annotated set of document photos."""

import argparse
import json
from collections import defaultdict
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

from cam_scanner.engine import DEFAULTS
from cam_scanner.geometry import order
from cam_scanner.models import Options
from cam_scanner.scanner import scan

from .run import iou


def evaluate(manifest: Path) -> dict:
    cases = json.loads(manifest.read_text(encoding="utf-8"))
    if not isinstance(cases, list) or not cases:
        raise ValueError("Expected a nonempty list of capture cases")
    groups = defaultdict(list)
    settings = Options(document_type="auto", auto_crop=True, deskew=True)
    for index, case in enumerate(cases, 1):
        try:
            with Image.open(manifest.parent / case["image"]) as source:
                if source.width * source.height > DEFAULTS.max_pixels:
                    raise ValueError("Image exceeds pixel limit")
                image = ImageOps.exif_transpose(source).convert("RGB")
            corners = case["corners"]
            expected = (
                order(corners, image.size, normalized=True).astype(np.float32)
                if corners is not None
                else None
            )
            _, report = scan(image, settings)
            selected = (
                np.float32(report.selected) if report.perspective is not None else None
            )
            overlap = (
                float(iou(expected, selected))
                if expected is not None and selected is not None
                else None
            )
            groups[case["group"]].append(
                (
                    expected is not None,
                    selected is not None,
                    overlap,
                    report.duration_ms,
                )
            )
        except (ValueError, OSError, TypeError, KeyError) as exc:
            raise ValueError(f"Could not evaluate case {index}") from exc

    totals = {}
    for group, rows in groups.items():
        scores = [score for _, _, score, _ in rows if score is not None]
        totals[group] = {
            "cases": len(rows),
            "eligible": sum(positive for positive, _, _, _ in rows),
            "automatic_crops_at_iou_0_95": sum(score >= 0.95 for score in scores),
            "eligible_without_crop": sum(
                positive and not cropped for positive, cropped, _, _ in rows
            ),
            "unexpected_crops": sum(
                not positive and cropped for positive, cropped, _, _ in rows
            ),
            "median_iou_on_applied_eligible_crops": (
                round(float(np.median(scores)), 4) if scores else None
            ),
            "median_processing_ms": round(float(np.median([r[3] for r in rows])), 1),
        }
    return totals


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    cv2.setNumThreads(1)
    print(json.dumps(evaluate(args.manifest), indent=2))


if __name__ == "__main__":
    main()
