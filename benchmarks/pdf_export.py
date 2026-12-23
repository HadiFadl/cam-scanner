"""Run from the checkout with python -m benchmarks.pdf_export."""

import platform
import resource
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import numpy as np
from pypdf import PdfReader, PdfWriter

from cam_scanner.models import Options
from cam_scanner.pdf.encoding import embed
from cam_scanner.pdf.export import export
from cam_scanner.pdf.settings import PROFILES, Edit, Export
from cam_scanner.presets import Enhancement

from .pdf_samples import document, sheet


def benchmark(folder: Path) -> list[str]:
    lines = [
        "# PDF export measurements",
        "",
        f"{platform.system()} {platform.machine()}, Python {platform.python_version()}, pypdf {version('pypdf')}, pypdfium2 {version('pypdfium2')}, OpenCV {cv2.__version__} (one thread).",
        "",
        "Single runs with balanced output and Auto enhancement for image-only pages. Times are milliseconds. RSS is process high-water MiB including fixture creation and prior runs. Input and output sizes are bytes.",
        "",
        "| Type | Pages | Input | Output | Analyze | Classify | Render | Enhance | Encode | Write | Total | RSS | Text checked | Max error pt |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    src = folder / "in.pdf"
    dst = folder / "out.pdf"
    cfg = Export(
        overwrite=True,
        edit=Edit(processing=Options(document_type="scan", enhancement=Enhancement())),
    )
    for count in (1, 10, 20, 50, 100):
        for kind in ("digital", "scan", "mixed"):
            kinds = [
                kind if kind != "mixed" else ("mixed", "scan", "digital")[i % 3]
                for i in range(count)
            ]
            document(src, kinds)
            report = export([src], dst, cfg)
            inputs = report["inputs"][0]["pages"]
            product = report["outputs"][0]
            logs = product["pages"]
            assert product["validated"] and len(logs) == count
            error = 0.0
            text = 0
            with PdfReader(dst) as reader:
                for i, (cat, source, row, page) in enumerate(
                    zip(kinds, inputs, logs, reader.pages, strict=True)
                ):
                    assert row["page"] == i + 1 and source["kind"] == cat
                    assert (row["route"] == "raster") == (cat == "scan")
                    if cat != "scan":
                        assert page.extract_text().strip() == f"Sample {i + 1}"
                        text += 1
                    else:
                        assert row["effective_dpi"] == [300, 300]
                    error = max(
                        error,
                        abs(float(page.cropbox.width) - source["points"][0]),
                        abs(float(page.cropbox.height) - source["points"][1]),
                    )
            assert error <= 0.01
            times = [
                report["analysis_ms"],
                sum(p["classification_ms"] for p in inputs),
                sum(p.get("render_ms", 0) for p in logs),
                sum(
                    p["processing"]["enhancement"]["timings_ms"]["total"]
                    for p in logs
                    if "processing" in p
                ),
                sum(p.get("encoding_ms", 0) for p in logs),
                product["assembly_ms"],
                report["duration_ms"],
                resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024,
            ]
            lines.append(
                f"| {kind} | {count} | {src.stat().st_size} | {dst.stat().st_size} | "
                + " | ".join(f"{v:.2f}" for v in times)
                + f" | {text} | {error:.4f} |"
            )
    lines += [
        "",
        "## Profile comparison",
        "",
        "Single 600×800 RGB sheet at 300 DPI, 144×192 points. Compare the decoded image stream to an area-resized reference at the embedded resolution. PSNR excludes the cost of lost resolution. The custom example selects JPEG quality 88 at 240 DPI.",
        "",
        "| Profile | Codec | DPI | Bytes | PSNR dB | ms |",
        "|---|---|---|---|---|---|",
    ]
    path = folder / "sheet.png"
    ref = sheet()
    ref.save(path)
    for key in PROFILES:
        extra = (
            {"dpi": 240, "jpeg_quality": 88, "encoding": "jpeg"}
            if key == "custom"
            else {}
        )
        result = export([path], dst, Export(profile=key, overwrite=True, **extra))
        log = result["outputs"][0]["pages"][0]
        with PdfReader(dst) as reader:
            im = reader.pages[0].images[0].image.convert("RGB")
            original = cv2.resize(
                np.asarray(ref), im.size, interpolation=cv2.INTER_AREA
            )
            psnr = (
                "exact"
                if np.array_equal(original, im)
                else f"{cv2.PSNR(original, np.asarray(im)):.2f}"
            )
            lines.append(
                f"| {key} | {log['encoding']} | {log['effective_dpi'][0]:.1f} | {dst.stat().st_size} | {psnr} | {result['duration_ms']:.1f} |"
            )
    lines += [
        "",
        "## Full-page raster workload",
        "",
        "Synthetic sheets resized to 2480×3508 pixels at 300 DPI (approximately A4). Balanced Auto, sequential export. Fixture generation excluded from times.",
        "",
    ]
    with PdfWriter() as writer:
        for i in range(20):
            embed(
                writer,
                sheet(i).resize((2480, 3508)),
                (595.2, 841.92),
                Export(),
                {},
                None,
            )
        writer.write(src)
    for n in (10, 20):
        results = export([src], dst, cfg, pages=f"1-{n}")
        output = results["outputs"][0]
        assert output["validated"] and len(output["pages"]) == n
        assert all(
            row["route"] == "raster"
            and row["page"] == i + 1
            and not row["processing"]["review_required"]
            for i, row in enumerate(output["pages"])
        )
        lines.append(
            f"- {n} of 20 pages in {results['duration_ms'] / 1000:.2f} seconds. Source {src.stat().st_size} bytes, output {dst.stat().st_size} bytes, peak process RSS {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024:.1f} MiB."
        )
    return lines


if __name__ == "__main__":
    cv2.setNumThreads(1)
    with TemporaryDirectory() as temp:
        Path("docs/PDF_BENCHMARK.md").write_text(
            "\n".join(benchmark(Path(temp))) + "\n"
        )
