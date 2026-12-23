import subprocess

import pytest
from pydantic import ValidationError

from benchmarks.recognition import sample
from cam_scanner.ocr.document import process
from cam_scanner.ocr.provider import Config, RecognitionError, Tesseract, normalize
from cam_scanner.pdf.export import export
from cam_scanner.pdf.settings import Export


def test_normalization():
    assert (
        normalize("École \n فَاتُورَة ١٢ 12 A-123 2026/12")
        == "ecole فاتورة ١٢ 12 a-123 2026/12"
    )


@pytest.mark.parametrize(
    "bad",
    [
        {"psm": 100},
        {"dpi": 2000},
        {"languages": "eng;ls"},
        {"languages": "../../bad"},
        {"timeout": 0},
    ],
)
def test_arguments(bad):
    with pytest.raises(ValidationError):
        Config(**bad)


def test_unavailable(monkeypatch):
    monkeypatch.setenv("SMARTSCAN_TESSERACT", "/nonexistent/tesseract")
    assert not Tesseract().status()["available"]
    with pytest.raises(RecognitionError):
        Tesseract().recognize(sample()[0], Config())


def test_timeout(monkeypatch):
    def fail(*args, **kwargs):
        raise subprocess.TimeoutExpired("test", 1)

    monkeypatch.setattr(subprocess, "run", fail)
    with pytest.raises(RecognitionError, match="timed out"):
        Tesseract().call(["--version"], 1)


@pytest.mark.parametrize("lang", ["eng", "ara", "fra", "eng+ara+fra"])
def test_unicode(lang, tmp_path):
    if set(lang.split("+")) - set(Tesseract().status()["languages"]):
        pytest.skip("Missing test models: " + lang)
    image, text = sample(lang)
    src = tmp_path / "in.png"
    image.save(src)
    dest = tmp_path / "out.pdf"
    report = export([src], dest, Export(paper="A4", margins=(8, 8, 8, 8)))
    result = process(
        dest, report["outputs"][0]["pages"], Config(languages=lang, psm=6)
    )[0]
    raw = normalize(result["raw"])
    pdf = normalize(subprocess.check_output(["pdftotext", str(dest), "-"]).decode())
    for line in text.splitlines():
        assert normalize(line.split()[0]) in raw and normalize(line.split()[0]) in pdf
    assert result["confidence"] > 50 and result["lines"]
    w, h = result["size"]
    for word in result["words"]:
        l, t, r, b = word["box"]
        assert 0 <= l < r <= w and 0 <= t < b <= h


def test_rotation(tmp_path):
    image, _ = sample(case="rotated")
    path = tmp_path / "rotate.png"
    image.save(path)
    assert Tesseract().orientation(path, 20)["Rotate"] == "270"


def test_protected(tmp_path):
    image, _ = sample()
    src = tmp_path / "photo.png"
    image.save(src)
    dest = tmp_path / "out.pdf"
    logs = export([src], dest, Export())["outputs"][0]["pages"]
    logs[0]["photo"] = True
    assert process(dest, logs, Config())[0]["status"] == "protected"
    image.paste("white", (0, 0, *image.size))
    image.save(src)
    logs = export([src], dest, Export(overwrite=True))["outputs"][0]["pages"]
    assert process(dest, logs, Config())[0]["status"] == "blank"
