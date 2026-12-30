"""Black-box checks on a frozen tree, using only non-sensitive fixtures."""

import json
import os
import secrets
import subprocess
import sys
import tempfile
from io import BytesIO
from pathlib import Path
from time import monotonic, sleep
from zipfile import ZipFile

import httpx
from PIL import Image, TiffImagePlugin
from pypdf import PdfReader


def job(client, request):
    row = request.raise_for_status().json()
    end = monotonic() + 90
    while row["state"] in ("queued", "running") and monotonic() < end:
        sleep(0.1)
        row = client.get("jobs/" + row["id"]).raise_for_status().json()
    assert row["state"] in ("completed", "review"), (
        row["state"],
        row["kind"],
        row["progress"],
        row.get("error"),
    )
    return row


def exercise(c):
    ids = []
    for lang, word in (
        ("eng", "Invoice"),
        ("ara", "فاتورة"),
        ("fra", "école"),
        ("eng+ara+fra", "Invoice"),
    ):
        start = monotonic()
        doc = (
            c.post("documents", json={"name": "Offline"})
            .raise_for_status()
            .json()["id"]
        )
        ids.append(doc)
        d = "documents/" + doc
        img = Path("desktop/fixtures", lang + ".png").read_bytes()
        p = job(
            c, c.post(d + "/files", files={"files": ("test.png", img, "image/png")})
        )["output"]["pages"][0]
        job(
            c,
            c.post(
                d + "/process",
                json={"settings": {"enhancement": {"preset": "optical"}}},
            ),
        )
        opts = {"ocr": {"languages": lang, "psm": 6, "orientation": lang == "eng"}}
        job(c, c.post(d + "/ocr", json=opts))
        assert word in c.get("pages/" + p + "/ocr").json()["raw"]
        output = job(c, c.post(d + "/export", json=opts))
        pdf = c.get("exports/" + output["id"] + "/download").raise_for_status()
        pages = PdfReader(BytesIO(pdf.content), strict=True).pages
        assert len(pages) == 1 and pages[0].extract_text().strip()
        print(
            lang,
            "OCR and searchable export ms",
            round(1000 * (monotonic() - start)),
            flush=True,
        )
    exif = Image.Exif()
    exif[282] = TiffImagePlugin.IFDRational(601, 2)
    exif[283] = TiffImagePlugin.IFDRational(601, 2)
    exif[296] = 2
    jpeg = BytesIO()
    Image.new("RGB", (800, 600), "white").save(jpeg, "JPEG", exif=exif)
    result = job(
        c,
        c.post(
            d + "/files", files={"files": ("camera.jpg", jpeg.getvalue(), "image/jpeg")}
        ),
    )
    page = c.get("pages/" + result["output"]["pages"][0]).raise_for_status().json()
    assert page["info"]["dpi"] == 300.5
    assert c.delete("pages/" + page["id"]).is_success
    print("Fractional EXIF DPI JPEG imported", flush=True)
    assert c.get("search", params={"q": "فاتورة ecole 12345"}).json()
    b = (
        "batches/"
        + c.post("batches", json={"documents": ids, "profile": {"name": "Smoke"}})
        .raise_for_status()
        .json()["id"]
    )
    c.post(b + "/start").raise_for_status()
    for _ in range(600):
        state = c.get(b).json()["state"]
        if state == "completed":
            break
        sleep(0.15)
    assert state == "completed"
    with ZipFile(BytesIO(c.get(b + "/download").content)) as z:
        assert len(z.namelist()) == 4 and z.testzip() is None


def session(tree, library, restart):
    secret = secrets.token_hex(32)
    root = tree / "resources"
    exe = root / "backend" / ("backend.exe" if os.name == "nt" else "backend")
    start = monotonic()
    env = {
        k: v
        for k, v in os.environ.items()
        if k
        not in ("PYTHONPATH", "TESSDATA_PREFIX", "SMARTSCAN_TESSERACT", "VIRTUAL_ENV")
    }
    env["PATH"] = (
        str(Path(env["SYSTEMROOT"]) / "System32") if os.name == "nt" else "/nonexistent"
    )
    with subprocess.Popen(
        [exe], stdin=subprocess.PIPE, stdout=subprocess.PIPE, cwd=root, env=env
    ) as server:
        try:
            server.stdin.write(
                (json.dumps({"token": secret, "library": str(library)}) + "\n").encode()
            )
            server.stdin.flush()
            info = json.loads(server.stdout.readline())
            url = "http://127.0.0.1:" + str(info["port"])
            assert set(info["languages"]) >= {"eng", "fra", "ara", "osd"}
            with httpx.Client(
                base_url=url + "/api/v1/", trust_env=False, timeout=30
            ) as c:
                for _ in range(120):
                    try:
                        assert c.get("ready").status_code == 403
                        break
                    except httpx.ConnectError:
                        sleep(0.1)
                c.headers.update({"x-smartscan-session": secret, "x-smartscan": "1"})
                assert c.get("ready").json()["status"] == "ready"
                assert c.get("ready", headers={"host": "localhost"}).status_code == 403
                assert (
                    c.get(
                        "ready", headers={"origin": "https://example.invalid"}
                    ).status_code
                    == 403
                )
                assert "SmartScan" in c.get(url + "/").raise_for_status().text
                print(
                    "startup ms",
                    round(1000 * (monotonic() - start)),
                    info["ocr"],
                    flush=True,
                )
                if restart:
                    assert c.get("search", params={"q": "فاتورة ecole 12345"}).json()
                else:
                    exercise(c)
        finally:
            server.stdin.close()
            server.wait(timeout=40)
        assert server.returncode == 0


if __name__ == "__main__":
    tree = Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as tmp:
        library = Path(tmp) / "SmartScan français العربية"
        for restart in (False, True):
            session(tree, library, restart)
