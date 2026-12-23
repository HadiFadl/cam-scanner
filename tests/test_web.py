import time
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfReader

from benchmarks.pdf_samples import document
from cam_scanner.web.app import create_app, queue
from cam_scanner.web.storage import db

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
    assert not list((tmp_path / ".smartscan-tmp").iterdir())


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
        (tmp_path / ".smartscan-tmp" / "unfinished").touch()
    with client(tmp_path) as c:
        assert not (tmp_path / ".smartscan-tmp" / "unfinished").exists()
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
