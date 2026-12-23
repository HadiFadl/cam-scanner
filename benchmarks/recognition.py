"""Synthetic OCR and batch timings. Run as python -m benchmarks.recognition."""

import os
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter, sleep

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from cam_scanner.ocr.document import Config, normalize, process
from cam_scanner.pdf.export import export
from cam_scanner.pdf.settings import Export

LINES = {
    "eng": "Invoice number 12345\nPayment received in full\nOfficial reference 2026",
    "ara": "فاتورة رقم الحساب الجديد\nتم استلام المبلغ بالكامل\nوزارة التعليم والبحث العلمي",
    "fra": "Référence école française\nFacture réglée en décembre\nMontant total payé",
}
LINES["eng+ara+fra"] = "\n".join(t.splitlines()[0] for t in LINES.values())


def sample(lang="eng", case="clean"):
    text = LINES[lang]
    if case == "receipt":
        text = "Market receipt\nAPPLES  12.50\nTOTAL  12.50"
    if case == "official":
        text = "Official certificate\nDepartment of Education\nApplication ID 78435"
    if case == "columns":
        text = "Invoice 135                 Invoice 246\nJuly 2026                   June 2026"
    if case == "rotated":
        text = LINES["eng"] + "\n" + LINES["eng"] + "\n" + LINES["eng"]
    im = Image.new("RGB", (1220, 940 if case == "rotated" else 350), "white")
    font = ImageFont.truetype(
        os.getenv("SMARTSCAN_FONT", "DejaVuSans.ttf"), 19 if case == "small" else 54
    )
    draw = ImageDraw.Draw(im)
    for i, line in enumerate(text.splitlines()):
        draw.text(
            (72, 20 + 95 * i),
            line,
            fill="#bbbbbb" if case == "faint" else "black",
            font=font,
        )
    if case == "blur":
        im = im.filter(ImageFilter.GaussianBlur(2))
    if case == "shadow":
        mask = Image.linear_gradient("L").resize(im.size).point(lambda i: i // 3)
        im = Image.composite(Image.new("RGB", im.size, "black"), im, mask)
    if case == "rotated":
        im = im.transpose(Image.Transpose.ROTATE_270)
    return im, text


def rate(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        nxt = [i]
        for j, y in enumerate(b, 1):
            nxt.append(min(nxt[-1] + 1, row[j] + 1, row[j - 1] + int(x != y)))
        row = nxt
    return round(row[-1] * 100 / max(len(a), 1), 2)


def coverage(image, result, path):
    """Fraction of dark ink under Tesseract and independent Poppler word rectangles."""
    ink = np.asarray(image.convert("L")) < 128

    def covered(boxes, w, h):
        mask = np.zeros_like(ink)
        for x, y, r, b in boxes:
            l, t, u, v = [
                max(0, round(a * scale))
                for a, scale in zip(
                    (x, y, r, b), (image.width / w, image.height / h) * 2, strict=True
                )
            ]
            mask[t:v, l:u] = True
        return round(100 * (ink & mask).sum() / ink.sum(), 1) if ink.any() else None

    xml = ET.fromstring(subprocess.check_output(["pdftotext", "-bbox", str(path), "-"]))
    page = xml.find(".//{*}page")
    words = [
        [float(el.attrib[k]) for k in ("xMin", "yMin", "xMax", "yMax")]
        for el in page.findall(".//{*}word")
    ]
    return covered([word["box"] for word in result["words"]], *result["size"]), covered(
        words, float(page.attrib["width"]), float(page.attrib["height"])
    )


def bench(folder):
    for lang, case in [(k, "clean") for k in LINES] + [
        ("eng", case)
        for case in [
            "small",
            "receipt",
            "official",
            "columns",
            "faint",
            "shadow",
            "blur",
            "rotated",
        ]
    ]:
        image, truth = sample(lang, case)
        src = folder / "input.png"
        image.save(src)
        dest = folder / f"{lang}-{case}.pdf"
        report = export([src], dest, Export())
        start = perf_counter()
        result = process(
            dest,
            report["outputs"][0]["pages"],
            Config(
                languages=lang,
                psm=3 if case in ("rotated", "columns") else 6,
                orientation=case == "rotated",
            ),
        )[0]
        ms = round(1000 * (perf_counter() - start))
        raw = result["raw"]
        a, b = normalize(truth), normalize(raw)
        extracted = normalize(
            subprocess.check_output(["pdftotext", str(dest), "-"]).decode()
        )
        print(
            lang,
            case,
            rate(truth, raw),
            rate(truth.split(), raw.split()),
            rate(a, b),
            rate(a.split(), b.split()),
            ms,
            dest.stat().st_size,
            rate(b, extracted),
            coverage(image, result, dest),
            result.get("orientation"),
            flush=True,
        )


def batches(folder):
    import resource

    from fastapi.testclient import TestClient

    from cam_scanner.web.app import create_app

    image, _ = sample()
    image.save(folder / "input.png")
    with TestClient(
        create_app(folder / "data"),
        base_url="http://127.0.0.1/api/v1/",
        headers={"x-smartscan": "1"},
    ) as c:
        docs = []
        for n in [5, 10, 25, 50]:
            while len(docs) < n:
                d = c.post("documents", json={"name": "Test"}).json()["id"]
                docs.append(d)
                job = c.post(
                    f"documents/{d}/files",
                    files={
                        "files": (
                            "note.png",
                            (folder / "input.png").read_bytes(),
                            "image/png",
                        )
                    },
                ).json()
                while job["state"] in ("queued", "running"):
                    sleep(0.025)
                    job = c.get("jobs/" + job["id"]).json()
                assert job["state"] == "completed", job
            start = perf_counter()
            key = (
                "batches/"
                + c.post(
                    "batches",
                    json={
                        "documents": docs,
                        "profile": {"name": "English", "ocr": {"psm": 6}},
                    },
                ).json()["id"]
            )
            batch = c.post(key + "/start").json()
            queued = perf_counter() - start
            while batch["state"] == "running":
                sleep(0.1)
                batch = c.get(key).json()
            elapsed = perf_counter() - start
            print(
                n,
                batch["state"],
                round(queued, 3),
                round(elapsed, 2),
                round(n * 60 / elapsed, 1),
                flush=True,
            )
            assert batch["state"] == "completed", batch["items"][0]
        for _ in range(2):
            start = perf_counter()
            job = c.post(f"documents/{docs[0]}/ocr", json={"ocr": {"psm": 6}}).json()
            while job["state"] in ("queued", "running"):
                sleep(0.025)
                job = c.get("jobs/" + job["id"]).json()
            print("index ms", round(1000 * (perf_counter() - start)), job["output"])
        start = perf_counter()
        print(
            "reindex",
            c.post("search/reindex").json(),
            round(1000 * (perf_counter() - start)),
        )
    print("max child KiB", resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss)


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        if "--batch" in sys.argv:
            batches(Path(tmp))
        else:
            bench(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tmp))
