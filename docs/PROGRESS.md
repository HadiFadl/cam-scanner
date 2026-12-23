# Progress

Phase 1 implemented on phase-1-ingestion. JPEG, PNG and PDF ingestion, EXIF normalization, input budgets, previews, thumbnails and the CLI are available.

Verified in a clean Python 3.12.14 environment using the locked dependencies. All 21 synthetic tests passed. Ruff lint and formatting checks passed. The GitHub Actions workflow has not run remotely.

## Phase 2

Implemented on phase-2-scanning. Local verification passed 59 tests (21 original and 38 additional cases), Ruff lint and format checks. The original page sink had no per-page report, so the scanner returns separate JSON-ready metadata. The existing CLI staging and native decoder limitations still apply. Remote Phase 2 CI has not been verified.

### Synthetic benchmark

Run `uv run --locked python -m benchmarks.run`. Linux x86-64, AMD EPYC 9V74, four CPU quota, OpenCV 4.14.0 with one thread, NumPy 2.5.5. Single run, Python 3.12. Clean set uses seeds 0–29, ten pages each at 800×640, 1600×1280 and 2400×1920. Each projects the same text template onto a dark flat background with jittered corners and four red near-corner markers.

| Measure | Observed |
| --- | --- |
| Automatic corrections | 30/30 |
| Detected polygon IoU before padding | Mean 0.99571, minimum 0.99416 |
| Mean corner distance per page as percentage of diagonal | Mean 0.0875%, worst page 0.1186% |
| Visible corner markers after processing | 120/120 |
| False crops on three solids, five seeded noise images and two ruled pages | 0/10 |
| Absolute residual skew on eight 800×640 ruled pages at ±1, 2, 4 and 7 degrees | Maximum 0.1201° by independent contour line fits |
| Mean detection / perspective / skew estimation on clean set | 75.08 / 13.73 / 129.99 ms |
| Mean full scan with deskew enabled, excluding ingestion and file I/O | 229.66 ms |
| Mean flat-page deskew including rotation on ruled set | 40.90 ms |

Stage measurements use separate calls on the detected polygon. Full scans include default safety padding. No missing markers were observed. Marker presence cannot rule out partial clipping or loss of other content. These small controlled sets meet the initial synthetic targets and do not establish real-world accuracy. Difficult backgrounds, low contrast, photos and ambiguous text orientation remain review cases. Next prioritize illumination correction with color and edge-content regression tests.

## Phase 3

GitHub main was created at 08cb70f containing both previous phases. Phase 3 development is separate on phase-3-enhancement. The six opt-in presets, optional margin trimming, photographic safeguards, quality checks, fallback, debug stages and cumulative transformations are implemented. No new dependencies were introduced.

### Enhancement measurements

[Visual report, all preset results and operation timings](COMPARISON.md). Reproduce with `uv run --locked python -m benchmarks.enhancement`. Linux x86-64 AMD EPYC 9V74, Python 3.12 and OpenCV 4.14, one OpenCV thread. Single local measurements excluding file I/O. Tests use synthetic imagery only.

The 640×800 reference contains text, lines, colored marks, a highlight, signature and stamp shapes. We applied a directional gradient, Gaussian-shaped shadow, abrupt diagonal shadow or colored paper. Background SD uses the known paper mask. Contrast subtracts mean reference-ink-region luminance from mean paper luminance. Retention counts reference pixels below luminance 170 that remain below 190 at the same location. Edge recall permits a one-pixel neighborhood. Color MAE compares channels against the clean reference where reference channel spread exceeds 30. Highlight percentage counts values ≥254. Luminance PSNR uses a numerical MSE floor of 1e-8. SSIM uses an 11×11 Gaussian window. Binary and monochrome modes intentionally change color.

| Auto Enhance case | Paper SD before → after | Reduction | Ink retained | Edge recall | PSNR dB | SSIM |
| --- | --- | --- | --- | --- | --- | --- |
| Gradient | 25.305 → 6.636 | 73.8% | 100% | 99.987% | 26.201 | 0.996 |
| Soft | 26.897 → 6.725 | 75.0% | 100% | 99.926% | 25.935 | 0.994 |
| Hard | 44.718 → 14.092 | 68.5% | 100% | 99.980% | 22.937 | 0.982 |

Trim IoU against the true content rectangle plus 3% padding reached 0.985 for clean, gradient and soft cases. The hard shadow left extra whitespace (0.669 IoU). No labeled foreground pixels were removed across these four cases. Auto clipped 1.115% of luminance samples at the high end on the hard case. Protected colors can remain shaded. No observed inappropriate whitening or trimming in synthetic portrait checks.

The 3000×4000 upscaled gradient reference took 725.5 ms for enhancement and 956.1 ms including scan conversions. Peak process RSS through this run was 370.2 MiB. Bilateral filtering reduced mean error compared with the faster median filter at much lower cost than nonlocal means. Smoothed closing gave a smaller field error than Gaussian alone and ran faster than the more accurate large median. Adaptive mean retained more ink than Gaussian on the projected sample. Initial targets were met for the measured cases. Real-world performance and preservation of barely visible or unusual content remain unverified.

Final local verification passed all 124 tests (59 regression and 65 enhancement cases), Ruff lint and formatting. GitHub Actions results were not verified.

## Phase 4

Implemented on phase-4-pdf-export from main c21c7d6. The legacy scanner and preview paths remain available. Added structure-aware page inspection, editing and routing, native cropping and layout, image encoding, assembly, staged validation and document CLI commands. See the [usage guide](../README.md#phase-4--pdf-and-image-export) and [architecture](ARCHITECTURE.md#pdf-export).

### Local measurements

[Full benchmark and profile comparison](PDF_BENCHMARK.md) generated by `uv run --locked python -m benchmarks.pdf_export` on Linux x86-64 AMD EPYC 9V74 with a four-CPU quota and OpenCV limited to one thread. Python 3.12.14, pypdf 7.4.2, PDFium bindings 5.16.0 and OpenCV 4.14.0. Timings include validation. Classification is part of analysis. Peak RSS includes fixture generation.

- The 15 baseline jobs covered 543 pages across digital, image-only and mixed documents at 1, 10, 20, 50 and 100 pages. Mixed sets cycle through mixed-content, scanned and digital pages. All reopened, counts and order matched, all 302 expected text pages retained their labels and no native text page was unexpectedly rasterized. Maximum measured size error was 0.0000 pt at the reported precision.
- The small scan fixtures are 600×800 pixels at 300 DPI. At 100 pages digital, scanned and mixed exports took 0.11, 11.28 and 3.67 seconds respectively. Peak RSS through these runs reached 162.45 MiB.
- Approximately A4 synthetic sheets at 2480×3508 and 300 DPI took 12.32 s for 10 pages and 26.83 s for 20 pages. These meet the provisional 30 and 60 s targets. Peak process RSS reached 497.8 MiB. The full 20-page enhanced output grew from 31,375,954 to 34,306,949 bytes.
- On one small sheet, balanced Flate preserved exact pixels at 62,105 bytes. Compact JPEG used 33,125 bytes at 200 DPI and minimum used 18,068 bytes at 150 DPI. Lower resolution and loss are visible tradeoffs.
- Rendered synthetic text and all four sides of a vector border survived native trimming and placement at each right-angle rotation. No clipping was observed in these checks. These fixtures do not establish real-world layout fidelity, OCR detection reliability or an absolute peak-memory bound.

Remaining limitations include strict parsing, incomplete signature and hidden text detection, reconstruction risks for interactive PDFs, retention of hidden content, no output encryption and no parser sandbox. Remote CI results are unverified. Prioritize explicit review and isolated processing jobs in Phase 5.

Final verification passed 183 tests (124 regressions and 59 PDF cases), Ruff lint and formatting. An independent pdfinfo smoke check confirmed two pages and A4 first-page geometry after merging a camera scan with PNG input. CLI split and JPEG export each produced two files.
