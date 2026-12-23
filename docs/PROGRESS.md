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
