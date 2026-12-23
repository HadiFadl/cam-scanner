import json
import subprocess

import pytest
from PIL import Image
from pydantic import ValidationError
from pypdf import PdfReader

from benchmarks.pdf_samples import document, sheet
from cam_scanner.engine import Settings
from cam_scanner.models import Options
from cam_scanner.pdf.export import export
from cam_scanner.pdf.pages import Plan
from cam_scanner.pdf.settings import PAPER, PROFILES, Edit, Export
from cam_scanner.presets import Enhancement


def first(report):
    return report["outputs"][0]["pages"][0]


@pytest.fixture
def paths(tmp_path):
    return tmp_path / "input.pdf", tmp_path / "out.pdf"


def test_inventory_and_routes(paths):
    src, out = paths
    document(src, ["digital", "mixed", "ocr", "scan", "blank", "vector"])
    before = src.read_bytes()
    cfg = Export(
        edit=Edit(processing=Options(document_type="scan", enhancement=Enhancement()))
    )
    report = export([src], out, cfg)
    rows = report["outputs"][0]["pages"]
    assert [p["kind"] for p in rows] == [
        "digital",
        "mixed",
        "ocr",
        "scan",
        "blank",
        "digital",
    ]
    assert [p["route"] for p in rows].count("raster") == 1
    assert rows[3]["processing"]["enhancement"]["applied"]
    assert rows[2]["ocr_preserved"]
    assert src.read_bytes() == before and "Sample 1" not in json.dumps(report)
    reader = PdfReader(out)
    assert len(reader.pages) == 6
    for i in range(3):
        assert f"Sample {i + 1}" in reader.pages[i].extract_text()
    assert b" re S" in reader.pages[-1].get_contents().get_data()


def test_ocr_guard(paths):
    src, out = paths
    document(src, ["ocr"])
    edit = Edit(route="raster")
    with pytest.raises(ValueError, match="OCR"):
        export([src], out, Export(edit=edit))
    assert not out.exists()
    row = first(export([src], out, Export(edit=edit, allow_ocr_loss=True)))
    assert not row["ocr_preserved"] and any("discarded" in w for w in row["warnings"])
    assert not PdfReader(out).pages[0].extract_text()


def test_merge_manage(paths, tmp_path):
    src, out = paths
    document(src, ["digital", "digital", "digital"])
    img = tmp_path / "scan.png"
    sheet().save(img)

    def configure(plan: Plan):
        plan.delete("s1p2")
        plan.reorder(["s1p3", "s2p1", "s1p1"])
        plan.insert(3, plan.pages[0])
        plan.change(plan.pages[-1].id, Edit(rotation=90))

    rows = export([src, img], out, configure=configure)["outputs"][0]["pages"]
    assert len({p["id"] for p in rows}) == 4
    reader = PdfReader(out)
    assert [p.extract_text().strip() for p in reader.pages] == [
        "Sample 3",
        "",
        "Sample 1",
        "Sample 3",
    ]
    assert [p.rotation for p in reader.pages] == [0, 0, 0, 90]


def test_split(paths):
    src, out = paths
    document(src, ["digital"] * 3)
    report = export([src], out, groups=["3,1", "2"])
    assert len(report["outputs"]) == 2
    assert [
        p.extract_text().strip() for p in PdfReader(out / "page-0001.pdf").pages
    ] == ["Sample 3", "Sample 1"]
    assert (out / "report.json").exists()


@pytest.mark.parametrize("ranges", ["0", "2-1", "1,3", "a", "1-3000000", "", "1,,2"])
def test_ranges(paths, ranges):
    src, out = paths
    document(src, ["digital"] * 2)
    with pytest.raises(ValueError):
        export([src], out, pages=ranges)
    assert not out.exists()


def test_crop(paths):
    src, out = paths
    document(src, ["scaled", "blank"])
    rows = export([src], out, Export(edit=Edit(trim=True)))["outputs"][0]["pages"]
    assert "cropbox" not in rows[1]
    page = PdfReader(out).pages[0]
    assert page.user_unit == 2 and page.rotation == 90
    assert list(page.mediabox) == [10, 20, 330, 470]
    assert 20 < page.cropbox.left < 45 and 140 < page.cropbox.top < 460
    assert (
        b" re S" in page.get_contents().get_data() and "Sample" in page.extract_text()
    )


def test_manual_crop(paths):
    src, out = paths
    document(src, ["digital"])
    export([src], out, Export(edit=Edit(crop=(10, 20, 300, 380), rotation=270)))
    page = PdfReader(out).pages[0]
    assert list(page.cropbox) == [10, 20, 300, 380] and page.rotation == 270


def test_features(paths):
    src, out = paths
    document(src, ["digital", "blank"], extras=True)
    with pytest.raises(ValueError, match="forms"):
        export([src], out, pages="1")
    export([src], out)
    reader = PdfReader(out)
    assert reader.outline[0].title == "First"
    assert (
        reader.pages[0].annotations[0].get_object()["/A"]["/URI"]
        == "https://example.invalid/"
    )
    assert "/AcroForm" in reader.root_object
    assert "fixture.txt" in reader.attachments


def test_signed(paths):
    src, out = paths
    document(src, ["digital"], signed=True)
    with pytest.raises(ValueError, match="Signed"):
        export([src], out)
    assert first(export([src], out, Export(allow_signed=True)))["warnings"]


def test_encrypted(paths, tmp_path):
    src, out = paths
    document(src, ["digital"], password="sample-key")
    assert export([src], tmp_path / "report.json", inspect_only=True)["inputs"][0][
        "locked"
    ]
    for password in (None, "wrong"):
        with pytest.raises(ValueError, match="password"):
            export([src], out, password=password)
    report = export([src], out, password="sample-key")
    assert "sample-key" not in json.dumps(report) and not PdfReader(out).is_encrypted


def test_permissions(paths):
    src, out = paths
    document(src, ["digital"], password="sample-key", restricted=True)
    with pytest.raises(ValueError, match="permissions"):
        export([src], out, password="sample-key")


def test_metadata(paths):
    src, out = paths
    document(src, ["digital"])
    report = export([src], out, Export(metadata={"Title": "Report title"}))
    assert PdfReader(out).metadata.title == "Report title"
    assert b"Synthetic Author" not in out.read_bytes()
    assert "Report title" not in json.dumps(report)


@pytest.mark.parametrize("fmt", ["png", "jpeg", "tiff"])
def test_image_files(paths, fmt):
    src, out = paths
    document(src, ["digital", "blank"])
    export(
        [src], out, Export(format=fmt, dpi=144, color="gray", edit=Edit(rotation=90))
    )
    with Image.open(out / f"page-0001.{fmt}") as im:
        assert im.mode == "L" and im.size == (900, 640)
    assert (out / f"page-0002.{fmt}").exists()


@pytest.mark.parametrize("profile", list(PROFILES))
def test_profiles(paths, profile):
    src, out = paths
    src = src.with_suffix(".png")
    sheet().save(src)
    row = first(export([src], out, Export(profile=profile)))
    assert row["pixels"][0] <= 600 and row["effective_dpi"][0] <= 300.1
    if profile in ("compact", "minimum"):
        assert (
            row["encoding"] == "/DCTDecode"
            and row["jpeg_quality"] == PROFILES[profile][1]
        )
    else:
        assert row["encoding"] == "/FlateDecode"


@pytest.mark.parametrize("paper", [*PAPER, "custom", "fit", "original", "auto"])
def test_layout(paths, paper):
    src, out = paths
    src = src.with_suffix(".png")
    sheet().save(src)
    row = first(
        export(
            [src],
            out,
            Export(
                paper=paper,
                custom=(6, 9),
                unit="in",
                margins=(0.1, 0.2, 0.1, 0.2),
                orientation="landscape",
            ),
        )
    )
    w, h = row["points"]
    x, y, u, v = row["placement"]
    assert w >= h and x >= 7.19 and y >= 14.39 and u / v == pytest.approx(0.75)
    if paper == "custom":
        assert (w, h) == (648, 432)


def test_jpeg(paths):
    src, out = paths
    src = src.with_suffix(".jpg")
    sheet().save(src)
    row = first(export([src], out))
    assert row["direct"]
    assert (
        PdfReader(out).pages[0]["/Resources"]["/XObject"]["/Im0"]._data
        == src.read_bytes()
    )


def test_binary_transparency(paths):
    src, out = paths
    src = src.with_suffix(".png")
    Image.new("RGBA", (211, 320), (0, 0, 0, 0)).save(src)
    export([src], out, Export(color="binary"))
    image = PdfReader(out).pages[0].images[0].image
    assert image.getpixel((0, 0)) and image.size == (211, 320)


def test_limits(paths):
    src, out = paths
    document(src, ["digital"] * 2)
    for limit in (
        Settings(max_pages=1),
        Settings(max_bytes=20),
        Settings(max_pixels=10),
        Settings(max_total_pixels=500000),
    ):
        with pytest.raises(ValueError):
            export([src], out, Export(format="png", dpi=144), limits=limit)
        assert not out.exists()


def test_overwrite_cleanup(paths, monkeypatch):
    src, out = paths
    document(src, ["digital"])
    out.write_bytes(b"old")
    with pytest.raises(ValueError):
        export([src], out)
    with pytest.raises(ValueError):
        export([src], src, Export(overwrite=True))

    def fail(*args):
        raise ValueError("validation failed")

    monkeypatch.setattr("cam_scanner.pdf.export.validate", fail)
    with pytest.raises(ValueError, match="validation"):
        export([src], out, Export(overwrite=True))
    assert out.read_bytes() == b"old" and len(list(src.parent.iterdir())) == 2


@pytest.mark.parametrize("data", [b"%PDF-1.7 broken", b"GIF89a"])
def test_cli_errors(paths, data):
    src, out = paths
    src.write_bytes(data)
    result = subprocess.run(
        ["cam-scanner", "export", src, "-o", out], capture_output=True, check=False
    )
    assert (
        result.returncode == 1
        and not out.exists()
        and json.loads(result.stderr)["errors"]
    )


def test_cli(paths):
    src, out = paths
    document(src, ["digital", "blank"])
    result = subprocess.run(
        ["cam-scanner", "extract", src, "--pages", "2,1", "-o", out],
        capture_output=True,
        check=True,
    )
    assert first(json.loads(result.stdout))["kind"] == "blank"


def test_bad_options():
    with pytest.raises(ValidationError):
        Export(dpi=900)


@pytest.mark.parametrize("rotation", [0, 90, 180, 270])
def test_native_layout(paths, rotation):
    src, out = paths
    document(src, ["digital", "scaled"])
    cfg = Export(
        paper="A4",
        orientation="portrait",
        margins=(5, 10, 15, 20),
        edit=Edit(rotation=rotation),
    )
    rows = export([src], out, cfg)["outputs"][0]["pages"]
    for i, page in enumerate(PdfReader(out).pages):
        assert rows[i]["points"] == pytest.approx([210 * 72 / 25.4, 297 * 72 / 25.4])
        assert f"Sample {i + 1}" in page.extract_text()
        assert not list(page.images)
        assert b" re W n" in page.get_contents().get_data()


def test_exif_and_overwrite(paths):
    src, out = paths
    photo = src.with_suffix(".jpg")
    exif = Image.Exif()
    exif[274] = 6
    exif[315] = "Personal field"
    sheet().save(photo, exif=exif)
    out.write_bytes(b"old")
    row = first(export([photo], out, Export(overwrite=True)))
    assert row["pixels"] == (800, 600)
    assert b"Personal field" not in out.read_bytes()
    assert not row.get("direct")


def test_combine_pdfs(paths, tmp_path):
    src, out = paths
    another = tmp_path / "second.pdf"
    document(src, ["digital", "blank"])
    document(another, ["digital", "vector"])
    result = export([src, another], out, pages="4,2,3,1")
    assert [(p["source"], p["page"]) for p in result["outputs"][0]["pages"]] == [
        (2, 2),
        (1, 2),
        (2, 1),
        (1, 1),
    ]
    assert len(PdfReader(out).pages) == 4


def test_inspect_and_debug(paths, tmp_path):
    src, out = paths
    document(src, ["scan"])
    subprocess.run(
        ["cam-scanner", "inspect", src, "-o", tmp_path / "report.json"], check=True
    )
    assert (
        json.loads((tmp_path / "report.json").read_text())["inputs"][0]["pages"][0][
            "kind"
        ]
        == "scan"
    )
    subprocess.run(
        ["cam-scanner", "export", src, "--preset", "auto", "--debug", "-o", out],
        check=True,
    )
    assert (out / "s1p1-final.png").exists()
    assert (out / "page-0001.pdf").exists()


def test_oversized_before_render(paths, monkeypatch):
    import pypdfium2
    from pypdf import PdfWriter

    src, out = paths
    writer = PdfWriter()
    writer.add_blank_page(12000, 100)
    writer.write(src)
    monkeypatch.setattr(
        pypdfium2.PdfPage, "render", lambda *a, **k: pytest.fail("allocation")
    )
    with pytest.raises(ValueError, match="dimension"):
        export([src], out, Export(format="png"))


def test_metadata_and_crop_annotation(paths):
    src, out = paths
    document(src, ["digital"], extras=True)
    export([src], out, Export(strip_metadata=False, edit=Edit(trim=True)))
    reader = PdfReader(out)
    assert reader.metadata.author == "Synthetic Author"
    assert reader.pages[0].cropbox.top >= 270


def test_page_id_safety():
    from cam_scanner.pdf.pages import Page

    with pytest.raises(ValueError):
        Page("../unsafe", 0, 0)


@pytest.mark.parametrize("angle", [0, 90, 180, 270])
def test_visible_native_crop_and_placement(paths, angle):
    from contextlib import closing

    import numpy as np
    import pypdfium2

    src, out = paths
    document(src, ["scaled"])
    export(
        [src],
        out,
        Export(
            paper="letter",
            margins=(12, 12, 12, 12),
            edit=Edit(rotation=angle, trim=True),
        ),
    )
    with (
        closing(pypdfium2.PdfDocument(out)) as doc,
        closing(doc[0]) as page,
        closing(page.render(scale=2)) as bitmap,
    ):
        pixels = np.asarray(bitmap.to_pil().convert("RGB"))
        red = (pixels[:, :, 0] > 190) & (pixels[:, :, 1] < 100)
        y, x = np.where(red)
        assert (
            min(x.min(), y.min(), pixels.shape[1] - x.max(), pixels.shape[0] - y.max())
            >= 60
        )
        assert min(np.ptp(x), np.ptp(y)) > 100
        # All four sides of the synthetic vector border remain visible.
        assert (red.sum(axis=0) > 100).sum() >= 2
        assert (red.sum(axis=1) > 100).sum() >= 2
        assert np.count_nonzero(pixels.max(axis=2) < 90) > 100
