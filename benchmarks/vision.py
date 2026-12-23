"""Reproduce paired measurements with python -m benchmarks.vision auto|optical."""

import hashlib
import json
import resource
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

import cv2
import numpy as np
from PIL import Image
from pypdf import PdfReader

from benchmarks.enhancement import fixture, measure
from benchmarks.pdf_samples import document
from benchmarks.recognition import LINES, rate, sample
from benchmarks.run import iou
from benchmarks.scenes import scene
from cam_scanner.models import Options
from cam_scanner.ocr.document import Config, process
from cam_scanner.pdf.export import export
from cam_scanner.pdf.settings import Export
from cam_scanner.presets import Enhancement
from cam_scanner.scanner import scan


def page(case, seed=0):
    rng = np.random.default_rng(seed)
    _, a = fixture(
        ("soft", "gradient", "hard")[seed % 3] if case == "shadow" else "clean"
    )
    y, x = np.indices(a.shape[:2], dtype=np.float32)
    if case == "book":
        a = cv2.remap(
            a,
            x,
            y - (22 + seed % 20) * np.sin(x * np.pi / 640),
            cv2.INTER_LINEAR,
            borderMode=cv2.BORDER_REPLICATE,
        )
        a = (a * (1 - 0.32 * np.exp(-x / 64))[:, :, None]).astype("uint8")
    if case == "receipt":
        a = np.tile(a[:, 85:535], (2, 1, 1))
        cv2.putText(a, "TOTAL 125.00", (60, 1585), 0, 1, (108, 108, 108), 2)
    if case == "portrait":
        a[:] = (154, 180, 207)
        cv2.ellipse(a, (320, 360), (180, 230), 0, 0, 360, (222, 173, 128), -1)
        for cx in (255, 385):
            cv2.circle(a, (cx, 330), 13, (42, 35, 32), -1)
        cv2.ellipse(a, (320, 430), (66, 30), 0, 0, 180, (108, 62, 48), 5)
    if case == "official":
        cv2.putText(a, "COPY", (160, 88), 0, 1.5, (221, 221, 221), 1)
        cv2.line(a, (25, 788), (500, 788), (90, 92, 200), 1)
    return Image.fromarray(cv2.convertScaleAbs(a, alpha=rng.uniform(0.89, 1)))


def run(preset, folder):
    cv2.setNumThreads(1)
    records = []

    def record(case, i, data, **values):
        records.append(
            dict(
                case=case,
                seed=i,
                split=("development", "validation", "test")[i % 3],
                sha256=hashlib.sha256(data).hexdigest(),
                **values,
            )
        )

    for case, n in [
        ("ordinary", 100),
        ("perspective", 75),
        ("complex", 50),
        ("pale", 20),
    ]:
        for i in range(n):
            quad = None
            if case == "perspective":
                quad = np.array(
                    [[0.27, 0.09], [0.73, 0.16], [0.91, 0.91], [0.12, 0.84]]
                ) + np.random.default_rng(i).uniform(-0.03, 0.03, (4, 2))
            im, p = scene(
                1000 + i,
                800,
                complex_bg=case == "complex",
                background=222 + i % 12 if case == "pale" else 52,
                quad=quad,
            )
            out, r = scan(im, Options())
            assert not r.errors
            c = np.float32(r.candidates[0].corners) if r.candidates else None
            marks = cv2.inRange(np.asarray(out), (150, 0, 0), (255, 80, 80))
            record(
                case,
                i,
                im.tobytes(),
                ms=r.duration_ms,
                automatic=bool(r.perspective),
                iou=iou(p, c) if c is not None else 0,
                error=float(np.linalg.norm(c - p, axis=1).mean() / np.hypot(*im.size))
                if c is not None
                else None,
                markers=cv2.connectedComponents(marks)[0] - 1,
            )
    for case, n in [
        ("shadow", 75),
        ("official", 40),
        ("receipt", 40),
        ("book", 30),
        ("portrait", 30),
    ]:
        mode = (
            "photo"
            if case == "portrait"
            else preset
            if preset == "auto" or case == "shadow"
            else case
        )
        for i in range(n):
            im = page(case, i)
            out, r = scan(
                im,
                Options(
                    document_type="portrait" if case == "portrait" else "scan",
                    enhancement=Enhancement(preset=mode),
                ),
            )
            assert not r.errors and out.size == im.size
            a = r.enhancement
            record(
                case,
                i,
                im.tobytes(),
                ms=r.duration_ms,
                fallback=bool(a.fallback),
                **a.preservation,
            )
    for case in ["soft", "gradient", "hard", "colored", "clean"]:
        ref, a = fixture(case)
        out, r = scan(
            Image.fromarray(a),
            Options(document_type="scan", enhancement=Enhancement(preset=preset)),
        )
        assert not r.errors
        print(case, np.round(measure(ref, np.asarray(out)), 3), flush=True)
    for lang in LINES:
        im, truth = sample(lang)
        out, r = scan(
            im, Options(document_type="scan", enhancement=Enhancement(preset=preset))
        )
        assert not r.errors
        out.save(folder / "img.png")
        pdf = folder / (lang + ".pdf")
        report = export([folder / "img.png"], pdf, Export())
        t = perf_counter()
        raw = process(
            pdf, report["outputs"][0]["pages"], Config(languages=lang, psm=6)
        )[0]["raw"]
        print(
            lang,
            rate(truth, raw),
            rate(truth.split(), raw.split()),
            round((perf_counter() - t) * 1000),
            flush=True,
        )
    for case in ("digital", "mixed"):
        src = folder / (case + ".pdf")
        document(src, [case] * 30)
        dest = folder / (case + "-out.pdf")
        t = perf_counter()
        export([src], dest, Export())
        a, b = PdfReader(src), PdfReader(dest, strict=True)
        assert len(a.pages) == len(b.pages) == 30
        for i, (first, last) in enumerate(zip(a.pages, b.pages, strict=True)):
            assert first.extract_text() == last.extract_text()
            record(case, i, first.get_contents().get_data())
        print(case, round((perf_counter() - t) * 1000))
    print("peak MiB", resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)
    with Path(preset + ".json").open("x") as file:
        json.dump(records, file, indent=2)
    for case in dict.fromkeys(r["case"] for r in records):
        rows = [r for r in records if r["case"] == case]
        print(
            case,
            len(rows),
            {
                k: np.round(np.percentile([r[k] for r in rows], [50, 95]), 1).tolist()
                if k == "ms"
                else round(
                    float(np.mean([r[k] for r in rows if r.get(k) is not None])), 4
                )
                for k in [
                    "ms",
                    "automatic",
                    "iou",
                    "markers",
                    "fallback",
                    "foreground",
                    "edges",
                    "color_error",
                ]
                if k in rows[0]
            },
        )


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        if sys.argv[1] not in ("optical", "auto"):
            raise SystemExit("Choose optical or auto")
        run(sys.argv[1], Path(tmp))
