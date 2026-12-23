"""Run with uv run --locked python -m benchmarks.run."""

from time import perf_counter

import cv2
import numpy as np
from PIL import Image

from cam_scanner.detection import detect
from cam_scanner.geometry import rectify
from cam_scanner.models import Options
from cam_scanner.orientation import skew
from cam_scanner.scanner import scan

from .scenes import scene


def iou(a: np.ndarray, b: np.ndarray) -> float:
    overlap, _ = cv2.intersectConvexConvex(a, b)
    return overlap / (cv2.contourArea(a) + cv2.contourArea(b) - overlap)


def ruled(angle: float) -> Image.Image:
    page = Image.new("RGB", (800, 640), "white")
    array = np.array(page)
    for y in range(80, 580, 40):
        cv2.line(array, (80, y), (720, y), (0, 0, 0), 3)
    return Image.fromarray(array).rotate(angle, fillcolor="white")


def main() -> None:
    cv2.setNumThreads(1)
    cfg = Options(deskew=True)
    times = []
    quality = []
    clips = 0
    for seed in range(30):
        image, truth = scene(seed, (800, 1600, 2400)[seed % 3])
        rgb = np.asarray(image)
        start = perf_counter()
        candidates, _ = detect(rgb, cfg)
        detected = perf_counter()
        if not candidates:
            continue
        p = np.float32(candidates[0].corners)
        corrected, _ = rectify(rgb, p, cfg)
        warped = perf_counter()
        skew(corrected, cfg)
        end = perf_counter()
        output, r = scan(image, cfg)
        times.append(
            [
                (detected - start) * 1000,
                (warped - detected) * 1000,
                (end - warped) * 1000,
                r.duration_ms,
            ]
        )
        if r.perspective:
            error = np.linalg.norm(p - truth, axis=1).mean() / np.hypot(*image.size)
            quality.append((iou(p, truth), error))
            red = cv2.inRange(np.asarray(output), (170, 0, 0), (255, 90, 90))
            for quadrant in np.array_split(red, 2):
                for part in np.array_split(quadrant, 2, axis=1):
                    clips += int(not part.any())
    residual = []
    deskew_times = []
    for angle in (-7, -4, -2, -1, 1, 2, 4, 7):
        output, r = scan(ruled(angle), Options(document_type="scan", deskew=True))
        deskew_times.append(r.duration_ms)
        # Independent estimate from fitted line segments on the resulting raster.
        contours, _ = cv2.findContours(
            cv2.inRange(np.asarray(output), (0, 0, 0), (90, 90, 90)),
            cv2.RETR_EXTERNAL,
            cv2.CHAIN_APPROX_SIMPLE,
        )
        angles = [
            np.degrees(
                np.arctan2(
                    *cv2.fitLine(c, cv2.DIST_L2, 0, 0.01, 0.01).flatten()[:2][::-1]
                )
            )
            for c in contours
        ]
        residual.append(float(abs(np.median(angles))))
    negatives = [Image.new("RGB", (800, 640), c) for c in ("white", "gray", "black")]
    negatives += [
        Image.fromarray(
            np.random.default_rng(i).integers(0, 256, (640, 800, 3), dtype=np.uint8)
        )
        for i in range(5)
    ]
    negatives += [ruled(i) for i in (0, 3)]
    print("Automatic crops /30", len(quality), "missing markers", clips)
    print("Mean ms (detect, warp, skew estimate, full scan)", np.mean(times, axis=0))
    if quality:
        print(
            "Mean IoU, error fraction",
            np.mean(quality, axis=0),
            "min IoU",
            min(quality)[0],
            "max error",
            max(x[1] for x in quality),
        )
    print("Mean deskew including rotation ms", np.mean(deskew_times))
    print("Residual degrees", residual)
    print(
        "False crops /10",
        sum(scan(im, cfg)[1].perspective is not None for im in negatives),
    )


if __name__ == "__main__":
    main()
