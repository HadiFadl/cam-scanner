import json
import subprocess

import pytest
from PIL import Image
from pydantic import ValidationError

from cam_scanner.engine import InputError, Settings, ingest, resized


def pdf(path, pages=2):
    first = Image.new("RGB", (72, 36), "red")
    first.save(
        path,
        "PDF",
        save_all=True,
        append_images=[Image.new("RGB", (36, 72), "blue")] * (pages - 1),
    )


def read(path, **options):
    images = []
    original = path.read_bytes()
    count = ingest(path, lambda n, im: images.append((n, im)), Settings(**options))
    assert count == len(images)
    assert path.read_bytes() == original
    assert all(im.mode == "RGB" for _, im in images)
    return images


def test_jpeg_orientation(tmp_path):
    path = tmp_path / "photo.bin"
    exif = Image.Exif()
    exif[274] = 6
    image = Image.new("L", (40, 20), 0)
    image.paste(255, (0, 0, 20, 20))
    image.save(path, "JPEG", exif=exif)
    _, result = read(path)[0]
    assert result.size == (20, 40)
    assert result.getpixel((10, 5))[0] > 240
    assert result.getpixel((10, 35))[0] < 10
    assert result.getexif().get(274, 1) == 1


@pytest.mark.parametrize(
    "mode,color,expected",
    [
        ("RGBA", (255, 0, 0, 0), (255, 255, 255)),
        ("L", 50, (50,) * 3),
        ("RGB", (10, 20, 30), (10, 20, 30)),
        ("I;16", 32896, (128,) * 3),
    ],
)
def test_png(tmp_path, mode, color, expected):
    path = tmp_path / "scan.png"
    Image.new(mode, (4, 5), color).save(path)
    assert read(path)[0][1].getpixel((0, 0)) == expected


@pytest.mark.parametrize("pages", [1, 2])
def test_pdf(tmp_path, pages):
    path = tmp_path / "scan.pdf"
    pdf(path, pages)
    images = read(path)
    assert [(n, i.size) for n, i in images] == [(1, (144, 72)), (2, (72, 144))][:pages]
    assert images[0][1].getpixel((0, 0))[0] > 245
    if pages == 2:
        assert images[1][1].getpixel((0, 0))[2] > 245


@pytest.mark.parametrize(
    "limits",
    [
        {"max_bytes": 1},
        {"max_pages": 1},
        {"max_pixels": 100},
        {"max_total_pixels": 11000},
    ],
)
def test_limits(tmp_path, limits):
    path = tmp_path / "scan.pdf"
    pdf(path)
    with pytest.raises(InputError, match="limit"):
        read(path, **limits)


def test_png_limit(tmp_path):
    path = tmp_path / "scan.png"
    Image.new("RGB", (10, 20)).save(path)
    with pytest.raises(InputError, match="pixel"):
        read(path, max_pixels=199)
    with pytest.raises(ValidationError):
        Settings(dpi=0)


def test_resize():
    image = Image.new("RGB", (400, 200))
    assert resized(image, 100).size == (100, 50)
    assert resized(image, 600).size == image.size == (400, 200)


def run(path, out):
    return subprocess.run(
        ["cam-scanner", path, out], check=False, capture_output=True, text=True
    )


@pytest.mark.parametrize(
    "data", [b"", b"GIF89a", b"%PDF-1.7 invalid", b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n"]
)
def test_bad_input(tmp_path, data):
    path = tmp_path / "bad.jpg"
    path.write_bytes(data)
    out = tmp_path / "out"
    result = run(path, out)
    assert result.returncode == 1
    assert json.loads(result.stderr)["event"] == "failed"
    assert not out.exists()
    assert path.read_bytes() == data


def test_cli(tmp_path):
    path = tmp_path / "scan.pdf"
    pdf(path)
    out = tmp_path / "out"
    result = run(path, out)
    assert result.returncode == 0
    assert json.loads(result.stdout)["pages"] == 2
    assert len(list(out.iterdir())) == 4
    assert Image.open(out / "page-0002-preview.png").size == (72, 144)
    assert run(path, out).returncode == 1
    assert len(list(out.iterdir())) == 4


def test_cli_large_png(tmp_path):
    path = tmp_path / "photo.png"
    Image.new("L", (2000, 1000)).save(path)
    out = tmp_path / "out"
    assert run(path, out).returncode == 0
    assert Image.open(out / "page-0001-thumbnail.png").size == (256, 128)
    assert Image.open(out / "page-0001-preview.png").size == (1600, 800)


def test_pdf_sink_failure(tmp_path):
    path = tmp_path / "source.pdf"
    pdf(path)

    def fail(number, image):
        raise OSError("disk full")

    with pytest.raises(OSError, match="disk full"):
        ingest(path, fail)
    assert len(read(path)) == 2
