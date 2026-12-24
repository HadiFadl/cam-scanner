import sqlite3

import pytest
from fastapi.testclient import TestClient

from cam_scanner.web.app import create_app
from cam_scanner.web.storage import init


def test_desktop_auth(tmp_path):
    ui = tmp_path / "dist"
    ui.mkdir()
    (ui / "index.html").write_text("offline")
    key = "a" * 64
    app = create_app(
        tmp_path / "data", session=key, authority="127.0.0.1:8013", frontend=ui
    )
    with TestClient(app, base_url="http://127.0.0.1:8013") as c:
        for path in ("/", "/api/v1/ready"):
            assert c.get(path).status_code == 403
            assert (
                c.get(path, headers={"X-SmartScan-Session": "other"}).status_code == 403
            )
        c.headers["x-smartscan-session"] = key
        assert c.get("/").text == "offline"
        assert c.get("/api/v1/ready").is_success
        assert c.get("/", headers={"host": "127.0.0.1:8012"}).status_code == 403
        assert (
            c.get("/", headers={"origin": "https://example.invalid"}).status_code == 403
        )
        assert c.post("/api/v1/documents", json={"name": "test"}).status_code == 403
        assert key not in c.get("/api/v1/ready").text


def test_newer_database_untouched(tmp_path):
    path = tmp_path / "projects.sqlite"
    with sqlite3.connect(path) as c:
        c.execute("pragma user_version=99")
    before = path.read_bytes()
    with pytest.raises(RuntimeError, match="Unsupported"):
        init(tmp_path)
    assert path.read_bytes() == before


def test_frozen_dispatch(tmp_path):
    import json
    from zipfile import ZipFile

    from cam_scanner.web.frozen_pool import FrozenPool, dispatch

    source = tmp_path / "français العربية.pdf"
    source.write_bytes(b"fixture")
    output = tmp_path / "output.zip"
    args = [[(source, source.name)], output, False]
    dispatch(json.dumps(["bundle", args], default=str).encode())
    with ZipFile(output) as archive:
        assert archive.read("001-" + source.name) == b"fixture"
    with pytest.raises(KeyError):
        dispatch(b'["unknown", []]')
    with FrozenPool(1) as pool, pytest.raises(ValueError, match="Unknown job"):
        pool.submit(print)


@pytest.mark.parametrize(
    ("suffix", "expected"),
    [(".js", "text/javascript"), (".css", "text/css"), (".woff2", "font/woff2")],
)
def test_desktop_assets_ignore_windows_mime_overrides(
    tmp_path, monkeypatch, suffix, expected
):
    import mimetypes

    mimetypes.guess_type("file.js")
    monkeypatch.setitem(mimetypes.types_map, suffix, "text/plain")
    assets = tmp_path / "dist" / "assets"
    assets.mkdir(parents=True)
    (assets / ("index" + suffix)).write_bytes(b"fixture")
    with TestClient(
        create_app(tmp_path / "library", frontend=assets.parent),
        base_url="http://127.0.0.1",
    ) as client:
        response = client.get("/assets/index" + suffix)
        assert response.status_code == 200
        assert response.headers["content-type"] == expected
        assert response.headers["x-content-type-options"] == "nosniff"
