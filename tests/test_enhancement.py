import json
import subprocess

import cv2
import numpy as np
import pytest
from PIL import Image
from pydantic import ValidationError

from benchmarks.enhancement import fixture, measure
from cam_scanner.models import Options, Report
from cam_scanner.photometry import binary
from cam_scanner.presets import Enhancement
from cam_scanner.scanner import scan

from .test_ingestion import pdf


def run(im, **kwargs):
    source = Image.fromarray(im)
    before = source.tobytes()
    out, r = scan(
        source, Options(document_type="scan", enhancement=Enhancement(**kwargs))
    )
    assert not r.errors, r.errors
    assert source.tobytes() == before
    assert Report.model_validate_json(r.model_dump_json()) == r
    return np.asarray(out), r


@pytest.mark.parametrize("case", ["clean", "soft", "hard", "gradient", "colored"])
@pytest.mark.parametrize(
    "preset", ["original", "auto", "magic_color", "grayscale", "black_white", "photo"]
)
def test_reference(case, preset):
    ref, im = fixture(case)
    out, r = run(im, preset=preset)
    assert not r.enhancement.fallback
    assert out.dtype == np.uint8 and out.shape == im.shape
    if preset == "original":
        assert np.array_equal(out, im)
    if preset in ("auto", "magic_color"):
        mask = np.ptp(im, axis=2) > 20
        assert np.array_equal(im[mask], out[mask])
        metrics = measure(ref, out)
        assert metrics[2] >= 95 and metrics[3] >= 95
        if case in ("soft", "gradient", "hard"):
            assert metrics[0] < measure(ref, im)[0] / 2
    if preset == "grayscale":
        assert not np.ptp(out, axis=2).any() and len(np.unique(out)) > 4
    if preset == "black_white":
        assert set(np.unique(out)) == {0, 255} and r.warnings


@pytest.mark.parametrize("method", ["mean", "otsu", "gaussian", "sauvola"])
def test_threshold(method):
    y = np.full((320, 300), 212, np.uint8)
    y[120, 10:290] = 65
    out = binary(y, Enhancement(threshold=method, window=25))
    assert out[120, 130] == 0 and out[130, 130] == 255


@pytest.mark.parametrize(
    "settings",
    [
        {"window": 4},
        {"window": 257},
        {"sharpness": 1.2},
        {"gamma": 0},
        {"padding": -0.1},
        {"shadow_strength": float("nan")},
        {"denoise": 2},
        {"margins": [0, 0, 0, 1]},
    ],
)
def test_config(settings):
    with pytest.raises(ValidationError):
        Enhancement(**settings)


def test_disabled():
    _, im = fixture("soft")
    out, r = run(
        im,
        shadow_strength=0,
        whitening=0,
        denoise=0,
        sharpness=0,
        white_balance=0,
        contrast=0,
        brightness=0,
        clahe=0,
    )
    assert np.array_equal(im, out) and not r.enhancement.applied


def test_fallback():
    _, im = fixture("clean")
    out, r = run(im, brightness=1)
    assert r.review_required and r.enhancement.fallback and np.array_equal(im, out)


@pytest.mark.parametrize(
    "color", [(255, 255, 255), (210, 210, 210), (249, 240, 200), (88, 161, 176)]
)
def test_blank_and_cast(color):
    im = np.full((600, 400, 3), color, np.uint8)
    out, r = run(im, trim_whitespace=True)
    assert not r.enhancement.cropped and out.shape == im.shape
    if np.ptp(color) > 20:
        assert np.array_equal(im, out) and r.enhancement.effective.whitening == 0


@pytest.mark.parametrize("kind", ["portrait", "print"])
def test_protected(kind):
    im = Image.new("RGB", (420, 500), (220, 170, 140))
    pixels = np.array(im)
    cv2.ellipse(pixels, (210, 175), (90, 120), 0, 0, 360, (174, 135, 100), -1)
    out, r = scan(
        Image.fromarray(pixels),
        Options(
            document_type=kind,
            auto_crop=False,
            enhancement=Enhancement(
                preset="black_white",
                whitening=1,
                shadow_strength=1,
                trim_whitespace=True,
            ),
        ),
    )
    a = r.enhancement
    assert a.effective.preset == "photo" and not a.cropped and out.size == im.size
    assert a.effective.whitening == a.effective.shadow_strength == 0
    assert np.ptp(np.array(out), axis=2).mean() > 40


def test_unknown():
    im = Image.new("RGB", (200, 300), "gray")
    out, r = scan(im, Options(enhancement=Enhancement(trim_whitespace=True)))
    assert out is im and r.review_required and not r.enhancement


@pytest.mark.parametrize("shape", [(2, 2), (1350, 250), (2100, 2100)])
def test_sizes(shape):
    im = np.full((*shape, 3), 243, np.uint8)
    out, _ = run(im)
    assert out.shape == im.shape


def test_faint_margins():
    ref, _ = fixture("clean")
    ref[4, 40:91] = 241
    ref[-6, 500:560] = (244, 238, 189)
    ref[410:440, 8:40] = 239
    ref[380:401, 611:630] = (223, 243, 245)
    out, r = run(ref, trim_whitespace=True)
    assert out.shape == ref.shape and not r.enhancement.cropped
    out, r = run(ref, manual_trim=(90, 80, 560, 710))
    assert out.shape == ref.shape and r.warnings


def test_manual_and_transform():
    ref, _ = fixture("clean")
    result, r = scan(
        Image.fromarray(ref),
        Options(
            document_type="scan",
            rotation=180,
            enhancement=Enhancement(preset="original", manual_trim=(30, 40, 590, 760)),
        ),
    )
    assert result.size == (560, 720)
    assert np.array_equal(np.array(result), ref[::-1, ::-1][40:760, 30:590])
    assert np.allclose(np.array(r.cumulative.forward) @ [609, 759, 1], [0, 0, 1])


def test_padding_and_cap():
    ref, _ = fixture("clean")
    _, r = run(ref, trim_whitespace=True, margins=(0, 0.01, 0.02, 0.03), max_trim=0.1)
    assert r.enhancement.cropped == (64, 80, 576, 729)


def test_trim_blank_speck():
    im = np.full((600, 600, 3), 245, np.uint8)
    im[300, 300] = 40
    _, r = run(im, trim_whitespace=True)
    assert r.enhancement.cropped is None


def test_determinism_and_noise():
    ref, _ = fixture("clean")
    rng = np.random.default_rng(20)
    im = np.clip(ref.astype(float) + rng.normal(0, 4, ref.shape), 0, 255).astype(
        np.uint8
    )
    out, r = run(im, denoise=0.6)
    assert np.array_equal(out, run(im, denoise=0.6)[0])
    assert "denoised" in r.enhancement.applied and out[:70].std() < im[:70].std()


def test_blurred():
    ref, _ = fixture("clean")
    _, r = run(cv2.GaussianBlur(ref, (41, 41), 8))
    assert r.enhancement.effective.sharpness == 0 and r.warnings


def test_cli(tmp_path):
    path = tmp_path / "in.png"
    Image.fromarray(fixture("soft")[1]).save(path)
    before = path.read_bytes()
    out = tmp_path / "result"
    subprocess.run(
        [
            "cam-scanner",
            path,
            out,
            "--document-type",
            "scan",
            "--preset",
            "magic_color",
            "--debug",
            "--trim-whitespace",
            "--white-balance",
            ".2",
            "--denoise",
            ".15",
            "--remove-shadows",
        ],
        check=True,
    )
    assert path.read_bytes() == before
    for stage in (
        "illumination",
        "foreground",
        "final",
        "denoised",
        "white-balance",
        "trim-proposal",
        "contrast",
        "sharpened",
        "background",
        "shadow-mask",
    ):
        assert (out / f"page-0001-debug-{stage}.png").is_file()
    assert json.loads((out / "page-0001.json").read_text())["enhancement"]["cropped"]


def test_pdf(tmp_path):
    path = tmp_path / "in.pdf"
    pdf(path)
    original = path.read_bytes()
    out = tmp_path / "result"
    subprocess.run(
        ["cam-scanner", path, out, "--document-type", "scan", "--preset", "grayscale"],
        check=True,
    )
    assert len(list(out.iterdir())) == 4 and path.read_bytes() == original


def test_receipt_low_contrast_and_pencil():
    im = np.full((1280, 260, 3), 235, np.uint8)
    for y in range(100, 1190, 55):
        cv2.putText(im, "Item    12.34", (32, y), 0, 0.7, (190, 190, 190), 1)
    im[32, 13:136] = 228
    im[1250, 80:235] = 225
    result, r = run(im, trim_whitespace=True)
    assert not r.enhancement.fallback
    left, top, right, bottom = r.enhancement.cropped
    assert (top, bottom) == (0, 1280)
    assert np.all(im[:, :left] == 235) and np.all(im[:, right:] == 235)
    assert result[32, 80 - left, 0] < result[12, 80, 0]
    assert result[1250, 120 - left, 0] < result[1260, 120, 0]


def test_graphic_rich_and_tinted_paper():
    im = np.full((640, 640, 3), (248, 245, 214), np.uint8)
    im[75:500, 100:300] = (30, 80, 228)
    im[100:440, 350:550] = (185, 30, 60)
    result, r = run(im, preset="magic_color", trim_whitespace=True)
    assert not r.enhancement.cropped and r.enhancement.effective.whitening == 0
    assert np.array_equal(im, result)


def test_geometry_survives_validation_failure():
    ref, _ = fixture("clean")
    image = Image.fromarray(ref)
    out, r = scan(
        image,
        Options(
            document_type="scan",
            rotation=90,
            enhancement=Enhancement(brightness=1, trim_whitespace=True),
        ),
    )
    assert r.review_required and not r.enhancement.cropped
    assert np.array_equal(out, np.rot90(ref, -1))
    assert r.cumulative == r.orientation
