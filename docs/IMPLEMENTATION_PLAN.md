# Implementation plan

1. Establish the Python 3.12 package, locked development environment and CI. Verify a clean sync and installed console entry point.
2. Validate bounded inputs and normalize images. Check EXIF direction, alpha, grayscale, color and original bytes with generated fixtures.
3. Render PDFs sequentially. Test page order, dimensions, independent buffers, budget rejection and cleanup after sink errors.
4. Stage proportional previews and thumbnails. Exercise the CLI in subprocesses against good, malformed and conflicting inputs.
5. Gate Phase 2 on passing local checks. Begin with a pure boundary detector returning candidate corners and confidence. Measure corner error and false crops on synthetic scenes before introducing transforms. Ambiguous cases must retain the full image.

## Phase 2 verification and follow-up

Reuse the synchronous page sink for opt-in scanning. Validate candidate scoring and ordering against synthetic coordinates, then exercise manual and automatic transforms, clipping safeguards, metadata and CLI staging. Run the benchmark separately from CI timing checks. Results are in PROGRESS.md.

Before tuning automatic thresholds, evaluate a consented, diverse local dataset with labeled corners, portraits, receipts, difficult lighting and near-edge content. Track review rate alongside false crops. Prioritize reversible illumination normalization and color preservation in Phase 3. Gate any later whitespace trimming on explicit evidence and protected-content tests.

## Phase 3 and handoff

The enhancement stage reuses the page report and debug callback. Validate both aligned synthetic pairs and projected pages with known geometry using benchmarks.enhancement. Inspect trim overlays, fallback, colored marks and faint annotations before adjusting safeguards. Extend future evaluation with consented photographs, mixed graphics, security paper and varied lighting.

Phase 4 should inventory PDF page types and preserve native digital pages first. Map crop and rotation metadata into PDF coordinates, handle mixed raster and vector pages, then add explicit export choices and round-trip checks for text, graphics, page order, DPI and size.

## Phase 4 verification and Phase 5 handoff

The PDF engine uses pypdf for native objects and assembly, PDFium for inspection and rendering, and Pillow for encoding. The page planner precedes raster work. Test synthetic text, vectors, invisible OCR, mixed page sizes, annotations, rotated crops and encrypted inputs through independent readers. Reproduce the [profile and throughput measurements](PDF_BENCHMARK.md) before tuning compression or budgets.

Phase 5 should expose inventory, ordered stable page IDs, edit policies, previews and validation reports to a local review UI. Require informed choices for signatures, OCR, interactivity and lossy settings. Keep job workspaces isolated, omit credentials and document content from telemetry, and implement cancellation and resource monitoring before processing untrusted uploads.

## Phase 5

Review the baseline on the Phase 4 branch, introduce versioned local storage and jobs, expose the existing engine over HTTP, then connect the library, editor and export controls. Test the contracts against temporary databases, test coordinate and history behavior separately and run Chromium against real workers and downloaded files. Record timings and review screenshots from synthetic inputs. Results are in [Progress](PROGRESS.md).

Before Phase 6, extend fixtures to cover larger mixed-content books and low-contrast scans. Preserve immutable sources and page coordinates when integrating optional local OCR. Keep detection and recognition jobs independently cancellable.

## Phase 6 verification and Phase 7 handoff

Gate recognition on model discovery and real multilingual fixtures. Verify invisible layer positioning independently of visible rendering. Migrate project stores in place, test indexing and deletion atomically, then exercise mixed-document jobs, retry and restart. See [results](PROGRESS.md). Phase 7 should add a licensed real-world evaluation corpus, improve complex reading order and Arabic viewer compatibility, enforce per-worker resource ceilings and exercise crash recovery under disk pressure.

## Phase 7 checkpoint

Measured the Phase 6 baseline, prioritized weak boundaries and uneven lighting, added conservative presets, validated PDF and OCR workflows, then profiled and visually reviewed [results](BENCHMARKS.md). Real reference pairs, calibrated curvature correction and model qualification remain open.

## Phase 8 desktop candidate

Phase 8 packages the existing application. Validate the Windows installer, portable archive and preserved libraries using [installer testing](INSTALLER_TESTING.md) before advancing to publication.
