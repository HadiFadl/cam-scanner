import subprocess
from hashlib import sha256
from types import SimpleNamespace

import numpy as np
import pytest
from PIL import Image

from benchmarks.enhancement import fixture, measure
from benchmarks.run import iou
from benchmarks.scenes import scene
from benchmarks.vision import page
from cam_scanner import segmentation
from cam_scanner.detection import detect
from cam_scanner.models import Options
from cam_scanner.presets import Enhancement
from cam_scanner.scanner import scan
from cam_scanner.web.storage import STAGING_NAME, init


def apply(im, mode, **kw):
    original = im.tobytes()
    out, r = scan(
        im, Options(document_type="scan", enhancement=Enhancement(preset=mode, **kw))
    )
    assert im.tobytes() == original and r.errors == [] and out.size == im.size
    return np.asarray(out), r


@pytest.mark.parametrize("case", ["soft", "hard", "gradient"])
def test_optical(case):
    ref, a = fixture(case)
    im = Image.fromarray(a)
    out, r = apply(im, "optical", preserve_colors=False, quality_validation=False)
    old, _ = apply(im, "auto")
    assert not r.enhancement.fallback
    assert measure(ref, out)[0] < 0.65 * measure(ref, old)[0]
    color = np.ptp(a, axis=2) >= 12
    assert np.array_equal(out[color], a[color])
    assert measure(ref, out)[2] >= 99.9


def test_official_and_receipt():
    for kind in ["official", "receipt"]:
        im = page(kind)
        a = np.asarray(im)
        out, r = apply(im, kind, trim_whitespace=True, shadow_strength=0.55)
        assert not r.enhancement.effective.trim_whitespace
        if kind == "official":
            marked = np.any(a != a[0, 0], axis=2)
            assert np.array_equal(out[marked], a[marked])
        else:
            assert out[-35:].min() < 150
        assert not r.enhancement.fallback


def test_book():
    _, r = apply(page("book"), "book")
    assert r.enhancement.before["bend"] > 0.005
    assert "dewarping" in r.enhancement.skipped
    assert any("curved" in w for w in r.warnings)
    assert np.allclose(r.cumulative.forward, np.eye(3))


@pytest.mark.parametrize(
    "im",
    [
        Image.new("RGB", (400, 500), "white"),
        page("portrait"),
        Image.fromarray(fixture("colored")[1]),
    ],
)
def test_uncertain_paper(im):
    out, r = apply(im, "optical")
    assert np.array_equal(out, np.asarray(im))
    assert r.review_required and r.enhancement.fallback


@pytest.mark.parametrize("level", [222, 233])
def test_review_only(level):
    im, p = scene(3, background=level)
    out, r = scan(im)
    assert out.tobytes() == im.tobytes() and r.review_required and not r.perspective
    assert iou(p, np.float32(r.candidates[0].corners)) > 0.98
    assert r.candidates[0].risks


def test_storage_links(tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    root = tmp_path / "doc"
    root.mkdir()
    (root / STAGING_NAME).symlink_to(outside, target_is_directory=True)
    with pytest.raises(RuntimeError, match="Symbolic"):
        init(root)
    assert not list(outside.iterdir())


def test_model_rejection(tmp_path, monkeypatch):
    p = tmp_path / "test.onnx"
    model = segmentation.Model(
        identifier="fixture",
        version="1",
        source="test",
        license="test",
        weight_license="test",
        download="none",
        checksum=sha256(b"test").hexdigest(),
        edge=128,
        limitations="test",
    )
    p.write_bytes(b"test")
    assert segmentation.verified(model, p) is None
    monkeypatch.setattr(segmentation, "MANIFEST", (model,))
    assert segmentation.verified(model, p) == b"test"
    q = tmp_path / "link.onnx"
    q.symlink_to(p)
    assert segmentation.verified(model, q) is None
    p.write_bytes(b"unapproved")
    assert segmentation.verified(model, p) is None
    p.write_bytes(b"test")
    rgb = np.full((300, 300, 3), 220, np.uint8)

    def timeout(*args, **kw):
        raise subprocess.TimeoutExpired("inference", 1)

    monkeypatch.setattr(subprocess, "run", timeout)
    assert detect(rgb, Options(), provider=(model, p)) == detect(rgb, Options())
    monkeypatch.setattr(
        subprocess, "run", lambda *a, **kw: SimpleNamespace(stdout=b"x" * 128**2)
    )
    assert segmentation.segment(model, p, rgb) is None


def test_rectified_warm_paper_preserves_distinct_ink_color():
    im = np.full((640, 480, 3), (220, 195, 151), dtype=np.uint8)
    for y in range(70, 570, 17):
        for x in range(35, 438, 13):
            im[y : y + 6, x : x + 7] = (63, 50, 34)
    im[20:40, 20:40] = (25, 85, 205)
    out, report = scan(
        Image.fromarray(im),
        Options(enhancement=Enhancement(preset="optical")),
        corners=[(0, 0), (479, 0), (479, 639), (0, 639)],
    )
    assert report.enhancement and not report.enhancement.fallback
    assert "paper-color-correction" in report.enhancement.applied
    result = np.asarray(out)
    assert result[10, 10].min() >= 199
    assert np.ptp(result[10, 10]) < 5
    assert np.array_equal(result[30, 30], im[30, 30])


def test_visible_crop_requires_opt_in_and_an_unambiguous_boundary(monkeypatch):
    from cam_scanner import scanner
    from cam_scanner.models import Candidate, Factors, Report

    points = [(10, 10), (145, 20), (150, 220), (0, 210)]
    candidate = Candidate(
        corners=points,
        score=0.92,
        components=Factors(content=1),
        risks=["Boundary touches frame"],
        path="silhouette",
    )
    candidates = [candidate]
    monkeypatch.setattr(scanner, "detect", lambda *_: (candidates, False))
    rgb = np.full((240, 180, 3), 200, dtype=np.uint8)

    def select(allow):
        report = Report(
            settings=Options(allow_clipped_crop=allow),
            original=(180, 240),
            output=(180, 240),
        )
        return scanner.select(rgb, report, None, False, None), report

    crop, report = select(False)
    assert crop is None and report.review_required
    crop, report = select(True)
    assert np.array_equal(crop, points) and not report.review_required

    candidates.append(candidate.model_copy(update={"score": 0.87}))
    crop, report = select(True)
    assert crop is None and report.review_required


def test_refine_bowed_paper_edge_preserves_ink():
    from cam_scanner.paper_edges import refine_paper_edges

    image = np.full((750, 550, 3), 225, np.uint8)
    x = np.linspace(-1, 1, image.shape[1])
    for col, depth in enumerate((44 - 28 * x**2).astype(int)):
        image[:depth, col] = (55, 85, 60)
    image[115:122, 50:500] = 25
    refined = refine_paper_edges(image)
    assert 690 < refined.shape[0] < 725
    assert refined.shape[1] == image.shape[1]
    assert refined[:5].min() > 205
    assert (refined[:, 100:450, 0] < 90).sum() >= 1750
    assert refine_paper_edges(np.full_like(image, 225)).shape == image.shape


def test_warm_paper_estimate_ignores_white_rotation_padding():
    from cam_scanner.photometry import neutralize_warm_paper

    image = np.full((500, 400, 3), (228, 208, 173), dtype=np.uint8)
    image[:45] = 255
    image[-45:] = 255
    corrected = neutralize_warm_paper(image)
    assert np.ptp(corrected[250, 200]) < 4
    assert np.all(corrected[:45] == 255)


def test_optical_auto_crop_on_pale_backing():
    from benchmarks.scenes import scene

    image, _ = scene(3, background=230)
    result, report = scan(image, Options(enhancement=Enhancement(preset="auto")))
    assert not report.review_required
    assert report.paper_edges_refined
    assert result.width < image.width
    assert result.height < image.height
    pixels = np.asarray(result)
    for edge in (pixels[0], pixels[-1], pixels[:, 0], pixels[:, -1]):
        assert np.percentile(edge, 10) >= 242
    h, w = pixels.shape[:2]
    for y in (slice(0, 38), slice(h - 38, h)):
        for x in (slice(0, 38), slice(w - 38, w)):
            mark = pixels[y, x].astype(int)
            assert np.count_nonzero(mark[..., 0] - mark[..., 1] > 80) >= 20


def test_pale_boundary_requires_separation_on_each_side():
    from cam_scanner.scanner import supported_pale_boundary

    image = np.full((400, 400, 3), 230, np.uint8)
    image[40:361, 40:361] = 245
    corners = [(40, 40), (360, 40), (360, 360), (40, 360)]
    assert supported_pale_boundary(image, corners)
    image[:, :44] = 245
    assert not supported_pale_boundary(image, corners)
