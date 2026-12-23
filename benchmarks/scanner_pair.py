"""Measure pre-aligned, non-sensitive scanner and camera pairs locally."""

import argparse
import json
from pathlib import Path

import numpy as np

from benchmarks.recognition import rate
from cam_scanner.engine import Settings, ingest
from cam_scanner.models import Options
from cam_scanner.ocr.provider import Config, Tesseract, normalize
from cam_scanner.presets import Enhancement
from cam_scanner.quality import chroma, gray
from cam_scanner.scanner import scan


def read(path: Path):
    pages = []
    ingest(
        path,
        lambda _, im: pages.append(im),
        Settings(max_pages=1, max_pixels=4_000_000),
    )
    return pages[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("camera", type=Path)
    parser.add_argument("--language", default="eng")
    args = parser.parse_args()
    ref, im = read(args.reference), read(args.camera)
    if im.size != ref.size:
        parser.error("Register the images on the same grid first.")
    out, r = scan(
        im, Options(document_type="scan", enhancement=Enhancement(preset="optical"))
    )
    if r.errors:
        raise ValueError("Cannot enhance this image")
    provider = Tesseract()

    def text(image):
        raw = provider.recognize(image, Config(languages=args.language, psm=6))[0][
            "raw"
        ]
        return normalize(raw)

    a = np.asarray(ref)
    y = gray(a)
    paper = (y > 220) & (chroma(a) < 15)
    color = chroma(a) > 30
    dark = y < 140
    baseline = text(ref)
    for name, image in [("camera", im), ("optical", out)]:
        b = np.asarray(image)
        v = gray(b)
        diff = abs(a.astype(np.int16) - b)
        # Cap quadratic edit distance work and never print OCR text.
        transcript = text(image)
        print(
            name,
            json.dumps(
                {
                    "background_sd": float(v[paper].std()) if paper.any() else None,
                    "color_mae": float(diff[color].mean()) if color.any() else None,
                    "dark_recall": float((v[dark] < 170).mean())
                    if dark.any()
                    else None,
                    "ocr_disagreement_pct": rate(baseline, transcript)
                    if baseline and max(len(baseline), len(transcript)) <= 3000
                    else None,
                    "fallback": bool(r.enhancement.fallback)
                    if name == "optical"
                    else False,
                }
            ),
        )


if __name__ == "__main__":
    main()
