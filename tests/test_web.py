import json
import time
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, TiffImagePlugin
from pypdf import PdfReader

from benchmarks.pdf_samples import document
from cam_scanner.web.app import create_app, queue
from cam_scanner.web.storage import STAGING_NAME, db

PHOTO = Path("docs/samples/input.png").read_bytes()


def client(root):
    return TestClient(
        create_app(root),
        base_url="http://127.0.0.1/api/v1/",
        headers={"x-smartscan": "1"},
    )


@pytest.fixture
def api(tmp_path):
    with client(tmp_path) as c:
        yield c


def test_interface_locale_preserves_older_settings_format(tmp_path):
    with client(tmp_path) as c:
        old = c.get("settings").json()["values"]
        assert old.pop("locale") == "en"
        assert c.put("settings", json={**old, "locale": "ar"}).json()["locale"] == "ar"
        updated = c.put("settings", json={**old, "theme": "dark"}).json()
        assert updated["locale"] == "ar"
        with db(tmp_path) as connection:
            saved = connection.execute("SELECT value FROM preferences").fetchone()
            assert json.loads(saved[0]) == {**old, "theme": "dark"}
            assert connection.execute("PRAGMA user_version").fetchone()[0] == 2
    with client(tmp_path) as c:
        assert c.get("settings").json()["values"] == updated


def new(c):
    return "documents/" + c.post("documents", json={"name": "Notebook"}).json()["id"]


def wait(c, r, expected=("completed", "review")):
    assert r.is_success, r.text
    job = r.json()
    for _ in range(600):
        if job["state"] not in ("queued", "running"):
            break
        time.sleep(0.05)
        job = c.get("jobs/" + job["id"]).json()
    assert job["state"] in expected, job
    return job


def upload(c, d, body=PHOTO):
    file = ("../book.png", body, "application/octet-stream")
    job = wait(c, c.post(d + "/files", files={"files": file}))
    return "pages/" + job["output"]["pages"][0]


def test_projects(api, tmp_path):
    c = api
    assert c.get("health").json()["status"] == "ok"
    assert c.get("ready").json()["status"] == "ready"
    d = new(c)
    assert c.patch(d, json={"name": "Hello"}).is_success
    assert c.get("documents?q=hell").json()[0]["name"] == "Hello"
    p = upload(c, d)
    assert not (tmp_path / "book.png").exists()
    assert c.get(p + "/thumbnail").headers["content-type"] == "image/png"
    copy = c.post(p + "/duplicate").json()["id"]
    assert c.post(d + "/pages/reorder", json={"ids": [copy, p[6:]]}).is_success
    assert c.get(d + "/pages").json()[0]["id"] == copy
    assert c.delete("pages/" + copy).is_success
    assert len(c.get(d).json()["pages"]) == 1
    assert c.delete(d).is_success
    assert not (tmp_path / d.split("/")[1]).exists()
    assert c.get(p).status_code == 404


def test_validation(api, tmp_path):
    c = api
    d = new(c)
    for mime, body in [("image/png", b"bad"), ("application/pdf", PHOTO)]:
        assert (
            c.post(d + "/files", files={"files": ("a", body, mime)}).status_code == 415
        )
    assert c.get(d, headers={"Origin": "http://other.test"}).status_code == 403
    assert c.get(d, headers={"Host": "evil.test"}).status_code == 403
    assert c.post("cleanup", headers={"x-smartscan": "0"}).status_code == 403
    assert c.get("pages/..%2Fprojects.sqlite/original").status_code == 404
    assert c.put("settings", json={"edge": 100000}).status_code == 422
    assert (
        c.post(d + "/files", headers={"content-length": str(110 * 1024**2)}).status_code
        == 413
    )
    assert not list((tmp_path / STAGING_NAME).iterdir())


def test_revisions(api, tmp_path):
    c = api
    d = new(c)
    p = upload(c, d)
    wait(c, c.post(p + "/detect"))
    page = c.get(p).json()
    assert len(page["result"]["normalized"]) == 4
    change = {"revision": page["revision"], "settings": {"corners": [[0, 0]] * 4}}
    assert c.patch(p + "/settings", json=change).status_code == 422
    change["settings"] = {
        "corners": [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]],
        "enhancement": {"preset": "magic_color"},
    }
    assert c.patch(p + "/settings", json=change).is_success
    assert c.patch(p + "/settings", json=change).status_code == 409
    assert c.post(p + "/process?revision=0").status_code == 409
    wait(c, c.post(p + "/process"))
    assert c.get(p + "/preview?revision=0").status_code == 409
    assert Image.open(BytesIO(c.get(p + "/preview").content)).width > 100
    job = wait(c, c.post(d + "/export", json={"filename": "../../scan"}))
    assert job["output"]["validated"]
    path = "exports/" + job["id"]
    assert c.get(path).json()["filename"] == "scan.pdf"
    assert len(PdfReader(BytesIO(c.get(path + "/download").content)).pages) == 1
    assert c.post("cleanup").is_success
    assert next(tmp_path.glob("*/*/" + page["source"])).read_bytes() == PHOTO


def test_native_image(api, tmp_path):
    src = tmp_path / "digital.pdf"
    document(src, ["digital"])
    d = new(api)
    p = upload(api, d, src.read_bytes())
    assert api.patch(
        p + "/settings",
        json={
            "revision": 0,
            "settings": {"corners": [[0, 0], [0.5, 0], [0.5, 1], [0, 1]]},
        },
    ).is_success
    job = wait(
        api, api.post(d + "/export", json={"config": {"format": "png", "dpi": 72}})
    )
    data = api.get("exports/" + job["id"] + "/download").content
    assert Image.open(BytesIO(data)).size == (160, 450)


def test_restart_and_cancel(tmp_path):
    with client(tmp_path) as c:
        d = new(c)
        p = upload(c, d)
        row = c.get(p).json()
        with db(tmp_path, True) as con:
            job = queue(con, d[10:], "process", {"pages": [row]})
        (tmp_path / STAGING_NAME / "unfinished").touch()
    with client(tmp_path) as c:
        assert not (tmp_path / STAGING_NAME / "unfinished").exists()
        assert c.get(p).json()["source"] == row["source"]
        key = "jobs/" + job["id"]
        assert c.get(key).json()["state"] == "interrupted"
        retry = c.post(key + "/retry").json()
        key = "jobs/" + retry["id"]
        wait(c, c.post(key + "/cancel"), ("cancelled",))
        wait(c, c.post(key + "/retry"))
        assert c.get(p + "/preview").is_success


def test_multi_image_export(api):
    from zipfile import ZipFile

    d = new(api)
    p = upload(api, d)
    assert api.post(p + "/duplicate").is_success
    wait(
        api,
        api.post(
            d + "/process", json={"settings": {"enhancement": {"preset": "photo"}}}
        ),
    )
    for page in api.get(d + "/pages").json():
        settings = page["result"]["enhancement"]["effective"]
        assert not settings["whitening"] and not settings["trim_whitespace"]
    job = wait(api, api.post(d + "/export", json={"config": {"format": "jpeg"}}))
    assert job["progress"] == 2
    with ZipFile(
        BytesIO(api.get("exports/" + job["id"] + "/download").content)
    ) as archive:
        assert len(archive.namelist()) == 2 and archive.testzip() is None
        for name in archive.namelist():
            Image.open(BytesIO(archive.read(name))).verify()


def test_password(api, tmp_path):
    source = tmp_path / "locked.pdf"
    document(source, ["digital"], password="private-fixture")
    d = new(api)
    files = {"files": ("a.pdf", source.read_bytes(), "application/pdf")}
    failure = wait(api, api.post(d + "/files", files=files), ("failed",))
    assert "password" in failure["error"]
    wait(api, api.post(d + "/files", files=files, data={"password": "private-fixture"}))
    assert b"private-fixture" not in (tmp_path / "projects.sqlite").read_bytes()
    assert len(api.get(d + "/pages").json()) == 1


def test_index_lifecycle(api):
    from benchmarks.recognition import sample

    image, _ = sample()
    buf = BytesIO()
    image.save(buf, "PNG")
    d = new(api)
    p = upload(api, d, buf.getvalue())
    assert api.get(p + "/ocr").json()["status"] == "unindexed"
    body = {"ocr": {"psm": 6}}
    wait(api, api.post(p + "/ocr", json=body))
    assert wait(api, api.post(d + "/ocr", json=body))["output"]["hits"] == 1
    assert api.get(p + "/ocr").json()["words"][0]["text"] == "Invoice"

    def find(q):
        return api.get("search", params={"q": q, "doc": d[10:]}).json()

    assert find('"invoice number"')[0]["page"] == p[6:]
    assert find("number 12345") and not find('"; NEAR * ()')
    assert api.post("search/reindex").json()["indexed"] == 1
    assert find("12345")
    for fmt in ("txt", "tsv", "json"):
        assert "Invoice" in api.post(d + "/text/export", json={"format": fmt}).text
    job = wait(api, api.post(d + "/export", json=body))
    pdf = PdfReader(BytesIO(api.get("exports/" + job["id"] + "/download").content))
    assert pdf.pages[0].extract_text().count("Invoice") == 1
    assert api.patch(
        p + "/settings", json={"revision": 0, "settings": {"rotation": 90}}
    ).is_success
    assert not find("invoice")
    assert api.get(p + "/ocr").json()["status"] == "unindexed"
    assert api.post(d + "/text/export", json={}).status_code == 409
    assert api.delete(d).is_success
    assert not find("invoice")


def test_native_index(api, tmp_path):
    source = tmp_path / "digital.pdf"
    document(source, ["digital", "ocr", "mixed"])
    d = new(api)
    p = upload(api, d, source.read_bytes())
    wait(api, api.post(d + "/ocr", json={}))
    results = api.get(d + "/text").json()
    assert all(r["provider"] == "native" and r["raw"] for r in results)
    assert api.delete(p + "/ocr").is_success
    assert api.get(p + "/ocr").json()["status"] == "unindexed"
    assert api.delete(d).is_success
    assert api.post("search/reindex").json()["indexed"] == 0


def test_ocr_stale(api):
    d = new(api)
    p = upload(api, d)
    r = api.post(p + "/ocr", json={})
    assert api.patch(
        p + "/settings", json={"revision": 0, "settings": {"rotation": 180}}
    ).is_success
    wait(api, r, ("completed", "failed", "review"))
    assert api.get(p + "/ocr").json()["status"] == "unindexed"


def batch_done(c, key):
    for _ in range(300):
        result = c.get(key).json()
        if result["state"] not in ("running", "cancelling"):
            return result
        time.sleep(0.1)
    raise AssertionError("batch timeout")


def test_batch_recovery(api):
    from zipfile import ZipFile

    docs = [new(api) for _ in range(2)]
    for d in docs:
        upload(api, d)
    payload = {
        "documents": [d[10:] for d in docs],
        "profile": {"name": "Test"},
        "overrides": {docs[1][10:]: {"name": "Missing", "ocr": {"languages": "zzz"}}},
    }
    key = "batches/" + api.post("batches", json=payload).json()["id"]
    assert api.post(key + "/start").is_success
    first = batch_done(api, key)
    assert first["state"] == "partial", first
    assert "zzz" in first["items"][1]["error"]
    assert api.post(key + "/retry").is_success
    second = batch_done(api, key)
    assert first["items"][0]["job"] == second["items"][0]["job"]
    assert first["items"][1]["job"] != second["items"][1]["job"]
    with ZipFile(BytesIO(api.get(key + "/download").content)) as z:
        assert len(z.namelist()) == 1 and not z.testzip()
    assert api.delete(key).is_success
    assert api.get(key).status_code == 404


def test_profiles_and_cancel(api):
    assert len(api.get("profiles").json()) >= 6
    assert (
        api.post(
            "profiles", json={"name": "Bad", "controls": {"rasterize": True}}
        ).status_code
        == 422
    )
    key = "profiles/" + api.post("profiles", json={"name": "Sample"}).json()["id"]
    assert api.patch(key, json={"name": "Edited"}).is_success
    assert api.get(key).json()["name"] == "Edited"
    assert api.delete(key).is_success
    d = new(api)
    upload(api, d)
    key = (
        "batches/"
        + api.post(
            "batches",
            json={
                "documents": [d[10:]],
                "profile": {"name": "OCR", "ocr": {}},
                "combine": True,
            },
        ).json()["id"]
    )
    assert api.post(key + "/start").is_success
    assert api.post(key + "/cancel").is_success
    assert batch_done(api, key)["state"] == "cancelled"
    api.post(key + "/retry")
    assert batch_done(api, key)["state"] == "completed"
    assert len(PdfReader(BytesIO(api.get(key + "/download").content)).pages) == 1


def test_search_scope(api, tmp_path):
    from cam_scanner.ocr.provider import normalize

    d = new(api)
    p = upload(api, d)
    other = api.post(p + "/duplicate").json()["id"]
    raw = "École أحمد ١٢ 2026-03-18"
    with db(tmp_path, True) as c:
        for key in [p[6:], other]:
            c.execute("INSERT INTO recognition(page,result) VALUES(?,?)", (key, "{}"))
            c.execute("INSERT INTO texts VALUES(?,?)", (key, normalize(raw)))
    for q in ["ecole", "أحمد", "١٢", "ÉCOLE أحمد", "2026-03-18"]:
        found = api.get("search", params={"q": q, "offset": 1, "limit": 1}).json()
        assert found[0]["page"] == other and "【" in found[0]["snippet"]
    assert api.get("search?q=Notebook").json()[0]["doc"] == d[10:]
    assert api.get("search?q=***").json() == []
    assert api.delete(p).is_success
    assert len(api.get("search?q=ecole").json()) == 1
    assert api.delete(d).is_success
    assert api.get("search?q=ecole").json() == []


def test_batch_formats_and_sidecar(api, tmp_path):
    from zipfile import ZipFile

    source = tmp_path / "note.pdf"
    document(source, ["digital"])
    d = new(api)
    p = upload(api, d, source.read_bytes())
    assert api.get(p + "/ocr").json()["raw"]
    job = wait(
        api,
        api.post(
            d + "/export", json={"ocr": {}, "saved_ocr": True, "include_text": True}
        ),
    )
    with ZipFile(BytesIO(api.get("exports/" + job["id"] + "/download").content)) as z:
        assert z.read("document.txt").strip() and z.read("document.pdf").startswith(
            b"%PDF"
        )
    d2 = new(api)
    upload(api, d2)
    payload = {
        "documents": [d[10:], d2[10:]],
        "profile": {"name": "Images", "config": {"format": "png"}},
        "overrides": {d[10:]: {"name": "Text", "ocr": {}, "text": "txt"}},
    }
    key = "batches/" + api.post("batches", json=payload).json()["id"]
    api.post(key + "/start")
    result = batch_done(api, key)
    assert result["state"] == "completed", result
    assert all(i["total"] == i["progress"] == 1 for i in result["items"])
    with ZipFile(BytesIO(api.get(key + "/download").content)) as z:
        assert z.read("001-Notebook.txt").strip()
        Image.open(BytesIO(z.read("002-Notebook.png"))).verify()


def test_batch_limits(api, monkeypatch):
    monkeypatch.setenv("SMARTSCAN_BATCH_SIZE", "1")
    docs = [new(api)[10:] for _ in range(2)]
    assert (
        api.post(
            "batches", json={"profile": {"name": "Test"}, "documents": docs}
        ).status_code
        == 400
    )
    assert (
        api.post(
            "batches", json={"profile": {"name": "Test"}, "documents": ["../bad"]}
        ).status_code
        == 404
    )


def test_v1_upgrade_and_batch_restart(tmp_path):
    # Remove only the new objects in this disposable fixture to simulate a v1 store.
    with client(tmp_path) as api:
        d = new(api)
        p = upload(api, d)
    with db(tmp_path, True) as c:
        c.executescript("""
        DROP TRIGGER invalidate;
        DROP TABLE items;
        DROP TABLE batches;
        DROP TABLE profiles;
        DROP TABLE requests;
        DROP TABLE recognition;
        DROP TABLE texts;
        PRAGMA user_version=1;
        """)
    with client(tmp_path) as api:
        import sqlite3

        with sqlite3.connect(
            next((tmp_path.parent / "migration-backups").glob("schema-1-*.sqlite"))
        ) as copy:
            assert copy.execute("PRAGMA user_version").fetchone()[0] == 1
            assert copy.execute("SELECT id FROM documents").fetchone()[0] == d[10:]
        assert api.get(p + "/original").is_success
        key = api.post(
            "batches", json={"documents": [d[10:]], "profile": {"name": "Test"}}
        ).json()["id"]
        with db(tmp_path, True) as c:
            assert c.execute("pragma user_version").fetchone()[0] == 2
            job = queue(c, d[10:], "export", {"pages": []})
            c.execute("UPDATE batches SET state='running' WHERE id=?", (key,))
            c.execute("UPDATE items SET job=? WHERE batch=?", (job["id"], key))
    with client(tmp_path) as api:
        endpoint = "batches/" + key
        assert api.get(endpoint).json()["state"] == "interrupted"
        assert api.post(endpoint + "/retry").is_success
        assert batch_done(api, endpoint)["state"] == "completed"


def test_multilingual_search_after_restart(tmp_path):
    from benchmarks.recognition import sample
    from cam_scanner.ocr.provider import Tesseract

    if not {"fra", "ara"} <= set(Tesseract().status()["languages"]):
        pytest.skip("Arabic and French models required")
    with client(tmp_path) as api:
        buf = BytesIO()
        sample("eng+ara+fra")[0].save(buf, "PNG")
        d = new(api)
        p = upload(api, d, buf.getvalue())
        wait(
            api,
            api.post(p + "/ocr", json={"ocr": {"languages": "eng+ara+fra", "psm": 6}}),
        )
    with client(tmp_path) as api:
        result = api.get(p + "/ocr").json()
        assert api.get(
            p + "/ocr/image", params={"key": result["key"]}
        ).content.startswith(b"\x89PNG")
        assert (
            api.get("search", params={"q": "فاتورة ecole 12345"}).json()[0]["page"]
            == p[6:]
        )
        api.delete(d)
        assert api.get("search", params={"q": "فاتورة"}).json() == []


def test_recreate_upload_folder(api, tmp_path):
    doc = new(api)
    for body in (PHOTO, Path("docs/samples/searchable/eng.pdf").read_bytes()):
        (tmp_path / STAGING_NAME).rmdir()
        assert upload(api, doc, body)


def test_upload_folder_denied(api, tmp_path, monkeypatch, caplog):
    doc = new(api)
    mkdir = Path.mkdir

    def deny(self, *args, **kwargs):
        if self.parent == tmp_path / STAGING_NAME:
            raise PermissionError(13, "SECRET")
        return mkdir(self, *args, **kwargs)

    monkeypatch.setattr(Path, "mkdir", deny)
    response = api.post(doc + "/files", files={"files": ("SECRET.png", PHOTO)})
    assert response.status_code == 503
    assert "upload-workdir:OS-13" in response.text
    assert "Access denied" in response.text
    assert "SECRET" not in response.text + caplog.text


def test_auto_import_controls(api, tmp_path):
    doc = new(api)
    image = api.get(upload(api, doc)).json()["settings"]
    assert image["automatic"] and image["deskew"]
    assert image["enhancement"]["preset"] == "auto"
    native = tmp_path / "native.pdf"
    document(native, ["digital"])
    digital = api.get(upload(api, doc, native.read_bytes())).json()["settings"]
    assert not digital["automatic"] and not digital["deskew"]
    assert digital["enhancement"]["preset"] == "original"


@pytest.mark.parametrize("confidence,expected", [("14.4", 270), ("8", 0), ("bad", 0)])
def test_orientation_threshold(monkeypatch, confidence, expected):
    from cam_scanner.web.workers import Tesseract, reading_turn

    monkeypatch.setattr(
        Tesseract,
        "orientation",
        lambda *_: {"Rotate": "270", "Orientation confidence": confidence},
    )
    assert reading_turn(Path("test.png")) == expected


@pytest.mark.parametrize(
    "size,truncate,stage,code",
    [
        ((640, 480), True, "import-decode", "IMAGE-DECODE"),
        ((6000, 5000), False, "import-inspect", "PIXEL-LIMIT"),
    ],
)
def test_image_import_failure_diagnostics(api, size, truncate, stage, code):
    image = BytesIO()
    Image.new("RGB", size, "white").save(image, "JPEG")
    data = image.getvalue()
    if truncate:
        data = data[: len(data) // 2]
    doc = new(api)
    response = api.post(doc + "/files", files={"files": ("private.jpg", data)})
    job = wait(api, response, expected=("failed",))
    assert (
        api.get("jobs/" + job["id"]).headers["X-SmartScan-Failure"] == f"{stage}:{code}"
    )
    assert f"[{stage}:{code}]" in job["error"]
    assert "private.jpg" not in job["error"]
    assert api.get(doc).json()["pages"] == []


def test_optional_orientation_can_fail_without_rejecting_import(tmp_path, monkeypatch):
    from cam_scanner.web.workers import Tesseract, reading_turn

    def unavailable(*_):
        raise PermissionError("Private local path")

    monkeypatch.setattr(Tesseract, "orientation", unavailable)
    assert reading_turn(tmp_path / "original.png") == 0


def test_phone_size_exif_jpeg_import(api):
    data = BytesIO()
    exif = Image.Exif()
    exif[274] = 6
    Image.new("RGB", (4000, 3000), (240, 235, 220)).save(data, "JPEG", exif=exif)
    page = api.get(upload(api, new(api), data.getvalue())).json()
    assert page["info"]["pixels"] == [4000, 3000]
    width, height = page["info"]["size"]
    assert height > width


def test_import_jpeg_with_fractional_exif_resolution(api):
    exif = Image.Exif()
    exif[274] = 0
    exif[282] = TiffImagePlugin.IFDRational(601, 2)
    exif[283] = TiffImagePlugin.IFDRational(601, 2)
    exif[296] = 2  # Pixels per inch.
    data = BytesIO()
    Image.new("RGB", (640, 480), "white").save(data, "JPEG", exif=exif)
    page = upload(api, new(api), data.getvalue())
    assert api.get(page).json()["info"]["dpi"] == 300.5
    assert api.get(page + "/original").content.startswith(b"\x89PNG")
