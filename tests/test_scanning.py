import json
import subprocess

import cv2
import numpy as np
import pytest
from PIL import Image, ImageDraw

from benchmarks.run import iou, ruled
from benchmarks.scenes import scene
from cam_scanner.detection import mapping
from cam_scanner.geometry import order
from cam_scanner.models import Factors, Options, Report
from cam_scanner.scanner import scan

from .test_ingestion import pdf


@pytest.mark.parametrize("width", [800, 2400])
@pytest.mark.parametrize(
    "quad",
    [
        None,
        [[0.35, 0.03], [0.91, 0.36], [0.65, 0.97], [0.09, 0.64]],
        [[0.42, 0.06], [0.58, 0.06], [0.58, 0.94], [0.42, 0.94]],
    ],
)
def test_auto(width, quad):
    im, truth = scene(3, width, quad=None if quad is None else np.array(quad))
    before = im.tobytes()
    out, r = scan(im)
    assert r.status == "processed", r
    assert im.tobytes() == before
    assert iou(np.float32(r.candidates[0].corners), truth) > 0.95
    assert r.perspective.size == out.size
    assert r.confidence >= 0.85
    assert Report.model_validate_json(r.model_dump_json()) == r
    assert np.allclose(
        np.array(r.perspective.forward) @ r.perspective.inverse, np.eye(3)
    )
    w, h = out.size
    assert np.allclose(
        cv2.perspectiveTransform(
            np.float32([r.selected]), np.array(r.perspective.forward)
        )[0],
        [[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]],
        atol=0.01,
    )


def test_mapping():
    assert np.allclose(mapping((801, 601), (1601, 1201)) * [400, 300], [800, 600])


@pytest.mark.parametrize("normalized", [True, False])
def test_manual(normalized, monkeypatch):
    im, p = scene()
    monkeypatch.setattr(
        "cam_scanner.scanner.detect", lambda *args: pytest.fail("unexpected detection")
    )
    if normalized:
        p = p / (np.array(im.size) - 1)
    out, r = scan(
        im,
        Options(aspect=2),
        corners=np.roll(p[::-1], 1, axis=0),
        normalized=normalized,
    )
    assert out.width == 2 * out.height
    assert r.perspective and not r.candidates


@pytest.mark.parametrize(
    "point",
    [(0, 0), (-1, 1), (100, 99), (float("inf"), 1), (float("nan"), 1), (2, 2), (0, 1)],
)
def test_invalid(point):
    with pytest.raises(ValueError):
        order([[0, 0], [90, 0], point, [0, 90]], (100, 100))


def test_crossing_and_bad_count():
    for p in ([[0, 0], [90, 90], [90, 0], [0, 90]], [[0, 0]] * 3):
        with pytest.raises(ValueError):
            order(p, (100, 100))


def test_bounded(monkeypatch):
    im, p = scene()
    monkeypatch.setattr(
        cv2, "warpPerspective", lambda *a, **k: pytest.fail("allocation")
    )
    out, r = scan(im, Options(max_output_pixels=100), corners=p)
    assert r.errors and out is im


@pytest.mark.parametrize(
    "kwargs",
    [
        {"complex_bg": True},
        {"background": 230},
        {"quad": np.array([[0, 0.1], [0.8, 0.1], [0.8, 0.9], [0, 0.9]])},
    ],
)
def test_review(kwargs):
    im, _ = scene(**kwargs)
    out, r = scan(im)
    assert out is im and r.review_required and r.warnings


def test_competing_pages():
    im, _ = scene()
    pair = Image.new("RGB", (1600, 640))
    pair.paste(im)
    pair.paste(im, (800, 0))
    out, r = scan(pair)
    assert len(r.candidates) >= 2 and r.review_required and out is pair


def test_thresholds():
    im, _ = scene()
    for review, status in [(0.6, "review"), (0.9999, "failed")]:
        out, r = scan(im, Options(accept=1, review=review))
        assert out is im and r.status == status
    assert (
        Factors().score(Factors(area=1, content=0, geometry=0, aspect=0, edge=0))
        == 0.25
    )


def test_portrait():
    im = Image.new("RGB", (320, 480), "navy")
    draw = ImageDraw.Draw(im)
    draw.ellipse((60, 50, 260, 330), fill="tan")
    draw.ellipse((30, 330, 290, 600), fill="gray")
    for kind in ("auto", "unknown", "portrait", "print"):
        out, r = scan(im, Options(document_type=kind, deskew=True))
        assert out is im and not r.deskew and not r.perspective


@pytest.mark.parametrize("angle", [0, 90, 180, 270])
def test_rotation(angle):
    im, _ = scene()
    out, r = scan(im, Options(document_type="scan", rotation=angle))
    assert np.array_equal(out, np.rot90(np.asarray(im), -angle // 90))
    assert r.rotation == angle


def test_blank():
    im = Image.new("RGB", (640, 480), "white")
    assert scan(im)[1].review_required
    out, r = scan(im, Options(document_type="scan", deskew=True, rotation="auto"))
    assert out is im and r.warnings and not r.applied_angle


@pytest.mark.parametrize("angle", [-5, 3, 12])
def test_deskew(angle):
    im = ruled(angle)
    out, r = scan(im, Options(document_type="scan", deskew=True))
    if angle > 8:
        assert out is im and not r.applied_angle
    else:
        assert abs(angle + r.applied_angle) < 0.5
        assert out.width > im.width and out.height > im.height
        assert r.deskew and r.skew_confidence > 0.65


def test_debug(tmp_path):
    path = tmp_path / "page.jpg"
    scene()[0].save(path)
    before = path.read_bytes()
    target = tmp_path / "out"
    subprocess.run(
        ["cam-scanner", path, target, "--auto-crop", "--debug", "--deskew"], check=True
    )
    assert path.read_bytes() == before
    for name in (
        "gray",
        "edges",
        "threshold",
        "closed",
        "contours",
        "candidates",
        "selected",
        "perspective",
        "deskewed",
        "detection",
    ):
        assert (target / f"page-0001-debug-{name}.png").is_file()
    assert json.loads((target / "page-0001.json").read_text())["status"] == "processed"


def test_pdf_scan(tmp_path):
    path = tmp_path / "pages.pdf"
    pdf(path)
    out = tmp_path / "out"
    subprocess.run(["cam-scanner", path, out, "--scan", "--deskew"], check=True)
    assert len(list(out.iterdir())) == 4
    assert Image.open(out / "page-0002.png").size == (72, 144)


def test_interior_border():
    im = Image.new("RGB", (800, 640), "white")
    draw = ImageDraw.Draw(im)
    draw.rectangle((90, 90, 710, 550), outline="black", width=4)
    for y in range(120, 500, 25):
        draw.line((130, y, 660, y), fill="black", width=4)
    draw.text((100, 580), "Outside footer", fill="red")
    out, r = scan(im)
    assert r.review_required and out is im


def test_opencv_error(monkeypatch):
    def fail(*args):
        raise cv2.error("failure")

    monkeypatch.setattr(cv2, "Canny", fail)
    im, _ = scene()
    out, r = scan(im)
    assert out is im and r.errors and r.review_required


def test_cli_manual(tmp_path):
    path = tmp_path / "input.png"
    scene()[0].save(path)
    target = tmp_path / "out"
    subprocess.run(
        [
            "cam-scanner",
            path,
            target,
            "--normalized",
            "--corners",
            "0",
            "0",
            "1",
            "0",
            "1",
            "1",
            "0",
            "1",
            "--rotation",
            "90",
        ],
        check=True,
    )
    assert Image.open(target / "page-0001.png").size == (640, 800)
    assert len(list(target.iterdir())) == 2


def test_strong_skew():
    p = [[100, 45], [320, 150], [480, 490], [12, 390]]
    assert np.array_equal(order(p[::-1], (500, 500)), p)
