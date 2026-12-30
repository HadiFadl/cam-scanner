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

## Phase 5 · Local graphical application

Implemented on phase-5-smartscan based on Phase 4 commit e6e62dd. The HTTP service, versioned SQLite library, process workers and React editor are integrated. The CLI remains available. See [architecture](ARCHITECTURE.md), [API](API.md), [guide](USER_GUIDE.md), [security](SECURITY.md), [development](DEVELOPMENT.md) and [twelve screenshots](UI_DESIGN.md).

### Local verification

* Baseline 183 Python tests passed. Final locked pytest run 190 passed in 36.82 seconds, including seven web integration tests. Ruff lint and format passed. Starlette warns that TestClient's httpx adapter is deprecated.
* Clean npm ci, ESLint, TypeScript and Vite production build passed. Vitest and Testing Library passed seven tests in 4.59 seconds. The installer warns about ESLint 9 support and esbuild's optional install script approval on this npm version.
* Nine real Chromium tests passed in 1.1 minutes. Covered synthetic photo correction and PDF validation, scanned PDF order and deletion, native text extraction, four-corner editing, portrait protection, process restart, invalid upload and failed export retry, rapid edits with export revision check and 100-page import/export. The API tests additionally check PNG dimensions, JPEG ZIP integrity, password handling, source bytes, cancellation, interrupted jobs, invalid requests and cleanup. Browser testing found a SQLite dependency thread-affinity fault, fixed by allowing request-owned connections to move between FastAPI threads. A duplicate geometry pass was removed from comparison preview creation.
* Reviewed browser captures at 1280×800, 1920×1080 and 720×680. Adjusted narrow-screen panels and verified the saved dark theme. Verified the Linux single-command launcher on port 8000 and the Vite proxy on 5173, including a write. Windows scripts and remote CI remain unverified.

### Measurements

One instrumented local Chromium suite on Linux x86-64, AMD EPYC 9V74, four-CPU quota, Python 3.12, Node 24, two workers. Some Python tests ran concurrently. These are sample timings with polling overhead, not percentiles or guarantees.

| Operation | Observed |
|---|---:|
| Spawn to successful readiness poll, then restart | 2058 ms, 2215 ms |
| Original preview, synthetic Field Notes | 340 ms |
| Auto Scan including detection | 293 ms |
| Magic Color and contrast | 434 ms |
| Cached thumbnail reuse through browser decode | 0.7 ms |
| Cached page switch through decode and next animation frame | 25.3 ms |
| Open library, import 100 digital pages and reach ready editor | 9518 ms |
| Whole 100-page scenario including validated download and count check | 13.3 s |

Preview intervals run from process POST to preview image response headers. Add 320 ms of edit debounce, settings writes and browser decoding for perceived latency. The enhancement sample met the 500 ms processing target but end-to-end slider latency exceeds 500 ms. A cached thumbnail measurement is a memory-cache hit. A book of digital text pages does not establish performance for 100 high-resolution photographs.

### Remaining work

Use a single local user and backend process. No worker sandbox, hard per-page deadline, persistent undo, secure deletion or guaranteed exact preview-to-export match. The HTTP schema is at /openapi.json. File and database commits can leave orphaned data after abrupt shutdown. Existing engine limitations, including heuristic classification and PDF feature preservation, still apply. Native, photo and uncertain pages require inspection. Browser automation currently assumes a POSIX checkout. No new OCR, multi-document automation, packaging or public hosting in this phase.

Phase 6 priorities are opt-in local OCR, text alignment through page transforms, preserving existing digital and hidden text, then resumable batch queues with per-document failures and bounded resources.

## Phase 6 — OCR, search and batch processing

Implemented on `phase-6-ocr` after Phase 5 reached main at 9934863. Pending review.

- Local Tesseract recognizes English, Arabic, French and mixed pages. The editor supports confidence review, RTL text, word overlays and text export. Searchable PDF export uses the final raster placement and preserves existing text by default.
- SQLite schema 2 adds OCR state, FTS5 indexing, profiles and batch records. The API, CLI and React client support local workflows with progress, cancellation, per-item errors and retry.
- Linux validation passed 214 Python tests, 10 frontend tests and 16 Chromium scenarios. Ruff, frontend lint and the production build passed. Verified startup and CLI exports with Tesseract 5.5.0. See [benchmarks](OCR_BENCHMARKS.md), [screenshots](UI_DESIGN.md#phase-6-captures) and [sample PDFs](samples/searchable/).
- Mixed-language transcription, column reading order and Arabic extraction across PDF readers remain imperfect. Synthetic tests do not establish accuracy on real scans. Windows, macOS and hosted CI remain unverified. Prioritize layout and multilingual regression tests, worker isolation, resource limits and crash recovery in Phase 7.

### Optional ArabicOCR package

Verified locked installation of ArabicOcr 1.1.6, callable import and dependency compatibility on Linux. Ruff checks and 214 Python tests passed. No EasyOCR models were downloaded or tested. See [installation](OCR_LANGUAGES.md#optional-arabicocr-library).

## Phase 7 — vision and preservation

Phase 6 including ArabicOCR reached main at e05acaa. The phase-7-vision branch adds Optical Scan, Official Document, Receipt Scan, Book Scan, High Contrast Text, reviewable boundaries, quality reports, bounded recoloring, symlink checks and a disabled-by-default segmentation interface.

Linux passed 226 Python tests, 10 frontend tests, 25 Chromium scenarios, lint and production build. [520 synthetic measurements](BENCHMARKS.md) and [visual review](QUALITY_ASSURANCE.md) are recorded. Physical scanner comparison and trained dewarping remain unverified. Packaging is pending [release checks](KNOWN_LIMITATIONS.md).

## Phase 8 desktop candidate

Phase 8 is in validation on phase-8-desktop. The installer and portable builds are experimental. See the [offline report](OFFLINE_TEST_REPORT.md) for tested scope and outstanding release gates.

Windows Server 2025 [installed smoke tests](https://github.com/HadiFadl/cam-scanner/actions/runs/51413037766) passed at 7867ec7 after switching Windows frozen jobs to isolated one-shot workers. Debian 13 extracted package tests passed with loopback only. Clean disconnected Windows 11 installation, full preservation and upgrade testing, and redistribution review remain open. No stable release or merge.

## Phase 9 web edition

9.1 audited the desktop boundary at 51be7f8. See [browser architecture](WEB_ARCHITECTURE.md). Production deployment and merge are pending approval.

9.2–9.3 static shell, IndexedDB document editing and per-document backup passed three Chromium checks under the project subpath and one limit test. Desktop baseline passed 229 Python, 10 frontend, 25 browser tests and one backup test. Temporary storage mode, lazy thumbnails and quota recovery tests remain open.

9.4–9.13 development alpha on phase-9-web-edition. Implemented reviewed OpenCV perspective correction, enhancement presets, PDF and ZIP exports, verified local OCR, invisible text export, search, cached offline operation, responsive layout, privacy checks and gated workflow files. GitHub [browser workflow](https://github.com/HadiFadl/cam-scanner/actions/runs/51453225410) passed using approved downloads. Subsequent local tests cover temporary sessions, real browser process restart and simulated quota failure. See [testing](WEB_TESTING.md), [performance](WEB_PERFORMANCE.md) and [open limitations](WEB_LIMITATIONS.md).

Open work includes calibrated detection and deskew, expanded enhancement and PDF controls, OCR cancellation and corrections, batch resume, full translations, cross-engine, physical-device and PDF viewer testing, completed license review and the remaining planned regression matrix. This is an alpha review point, not production acceptance. Public deployment requires separate approval. No merge or desktop version change.

Cross-browser follow-up at dac494f passed all 15 scenarios on each Playwright engine following the IndexedDB fallback. The additional forced-failure regression passed in local Chromium. Approval is still required before merging or publishing a preview.

### Browser automatic scan

The browser now scans new images by default, with reversible perspective
correction on supported page outlines, small-angle correction on full-frame
text and local paper normalization. PDF scanning is opt-in per page. Chromium
fixtures cover a trapezoid, a four-degree tilt under uneven light and an
unchanged blank image. Verified separately from the Windows RC3 installer.
Real-world phone camera quality remains uncalibrated.

### Browser PDF compatibility and matching letterhead

Added a local PDFium worker for PDF.js failures and a separate single-page
letterhead export. The Chromium regression test blocks the primary PDF module,
opens a two-page synthetic PDF, switches pages and verifies exported paper size.
Tests cover fallback behavior. They do not certify Supermium compatibility.
 
## Windows blank window investigation

RC2 at 9526f6d fixes static asset MIME handling independently of Windows file associations. A Chromium test at 698 × 673 with .js mapped to text/plain reproduced an empty window against the original StaticFiles handler and showed Document library with the fix. Windows now uses software rendering in normal and test launches. The [Windows installer check](https://github.com/HadiFadl/cam-scanner/actions/runs/51460406496) passed at 700 × 731, checking visible heading and nonuniform captured pixels. 232 local Python tests and [application CI](https://github.com/HadiFadl/cam-scanner/actions/runs/51460406241) passed. Verification on the affected PC and clean offline Windows 11 acceptance are pending.

### Windows import investigation (1.0.0-rc.3)

The installed RC2 editor displayed a synthetic 298,454-byte PDF and PNG on
Windows Actions run 51464157328. The reported machine-specific failure remains
unconfirmed. RC3 recreates missing upload staging directories and shows the
operation and sanitized error code for unexpected local failures. The desktop
diagnostics retain the latest such code for the session. Local Python checks
passed (234 tests), including staging recovery and permission denial.

### Phase 10 development branch

Merged RC3 and added automatic image-only PDF processing, sampled tilt
regression tests, native-page safeguards and paper-size-aware export. The
desktop editor now allows an explicit filter to operate on a full image when
edge detection requests review. The desktop browser suite passed 25 scenarios
after that fix. Python passed 238 tests. Web camera acceptance uses a generated
stream and a denied-permission scenario. It does not verify physical devices.
See PHASE10.md for acceptance limits and model licensing.

### Windows upload permissions

RC4 diagnostics reported Windows access denied while allocating upload
staging. RC5 uses a new disposable staging path on Windows and inherits
permissions from the per-user library. On other platforms the directory
keeps mode 0700. Diagnostics distinguish the staging directory from its
per-upload subdirectory. The installed-app regression test denies writes
to the legacy staging folder before importing PDF, PNG and JPEG files.

### Import worker diagnostics

The desktop now reports the stage and a sanitized error code for unexpected
import worker failures. Diagnostics includes these codes even when status
polling succeeds. Tests distinguish truncated JPEG data from images exceeding
the import pixel limit and verify that an unavailable optional orientation
check leaves rotation unchanged.

### RC6 camera JPEG import

Normalize EXIF resolution from Pillow's rational type before serializing
page metadata. A generated fractional-DPI JPEG covers the import path in
API and frozen Windows tests. Four privately supplied camera JPEGs that
reproduced the exception now import individually and together.

### RC7 camera crop and warm paper

Auto Scan ignores background quadrilaterals with insufficient document
evidence when checking for competing page boundaries. A bright silhouette
can provide a review-only crop when conventional detection finds no convincing
page. On a rectified sheet, Auto Enhance and Optical Scan can neutralize a
coherent warm cast while protecting colors outside the estimated cast.
Private acceptance checks found one automatic crop and three reviewable
crop suggestions. All four rendered with optical enhancement after crop
confirmation where required. Perspective correction leaves some distortion
on curled or clipped pages.

### RC8 optional automatic visible-page crop

Desktop Settings includes Auto Crop visible page edges. When enabled for Auto
Scan, a strong silhouette without a competing page or weak paper separation
can be cropped to the visible image. The original stays available. Uncertain
boundaries still request review. On the four private camera photos this
produced four automatic crops, and all twelve combinations of photo and
Auto Enhance, Optical Scan or Book Scan rendered without a tone fallback.
Book Scan accepts the warm paper correction after crop. Optical Scan can
lift a dim background even when the illumination is even.

### RC9 optical finish

After supported automatic crops, SmartScan can fit smooth, shallow paper
borders within the rectified image and remove visible exterior strips during
the edge warp. Optical Scan maps the local paper level closer to white and
increases ink contrast. If the stronger mapping fails existing aligned
detail checks, it tries gentler settings before restoring the input.
Manual crops retain their requested geometry. The edge warp addresses mild
distortion inferred from visible edges. Curled text near a binding and
content outside the capture remain separate limitations.

### Web photo scan finish

Automatic photo crops now refine shallow bends when the paper edge has a
consistent, measurable transition. Optical Scan neutralizes warm lighting
and strengthens ink contrast on cropped paper. Crop visible page edges is
an optional fallback for photos that reach the frame or lack a full outline.
It requires evidence of paper and ink. Manual crop coordinates remain editable,
and the original photo can be restored. Native PDF pages still retain text
and vectors on standard export.

The four private camera photos produced perspective-corrected Optical Scan
previews in local Chromium with the visible-edge option enabled. Three still
needed a manual rotation. The refinement cannot recover areas outside the frame
or fully flatten tightly curled pages.

### Edition comparison

The web library links to an edition comparison covering local storage,
scanning, OCR, PDF exports, and batch processing. The comparison also links to
the Windows RC9 prerelease.

### Browser UX improvements — Phase 1 (core usability)

Development branch `feature/web-ux-phase-1`. This is the first phase of
the browser UX improvement plan, distinct from the original ingestion phase.

The library prioritizes file import and the camera, with import settings behind
an expandable control and clear empty/search states. The desktop comparison
remains available below the library. The editor uses a thumbnail rail, a central
preview and grouped page tools; on narrow screens the preview comes first.
Manual crop review uses a larger modal with the existing keyboard-adjustable
handles. Export consolidates document PDF, searchable PDF, individual-page PDF,
split ZIP, PNG, JPEG and conditional letterhead matching. Missing OCR is
explained with a way to open recognition, and explicit acknowledgement is
required before potentially flattening native PDF content. Document rename,
removal, deletion, clearing, temporary-session discard and batch flattening
use in-app dialogs. Camera-capture discard behavior remains unchanged for the
later camera-focused phase. No processing, storage, OCR model, package, or
native-PDF export policy changes are required.

Local validation: Python 3.12.16, Node 24.24; Ruff check and format check passed,
pytest 234 passed and 4 skipped, web lint, TypeScript and 15 web unit tests passed.
Vite production bundling passed. The offline manifest step cannot run locally
without the checksum-pinned Arabic and French OCR packs; no new model was
downloaded. The browser suite uses the production bundle and locally available
checksum-matching English and OSD packs: 26 browser tests passed, including
English OCR, native PDF preservation, camera simulation, all export formats and
the new dialogs. Four browser tests (French, Arabic, mixed-language and offline)
were excluded locally. Desktop light/dark and 360px mobile
layouts were visually reviewed with synthetic fixtures; physical devices and
other browser engines still need verification. The existing CI workflow is
responsible for full language/offline and cross-browser checks before release.

### Unified UX Phase 0 — source audit and planning (2026-12-26)

Reviewed both frontend source structures, documented feature preservation, proposed shared design tokens and edition-specific workflows, and defined a reproducible acceptance protocol. See UX_AUDIT.md, FEATURE_MATRIX.md, UX_DESIGN_SYSTEM.md, UX_ROADMAP.md and UX_ACCEPTANCE.md. Documentation only; no application or engine changes. Current paired screenshots, runtime measurements, full feature walkthrough and fresh test execution remain pending. Phase 0 is not fully accepted until those gates are recorded.

### Unified UX Phase 0 — runtime evidence

Audited the production browser and desktop frontends at application baseline `9bd0ce5`, including the packaged Linux Electron window at 700 × 731. Recorded 154 synthetic screenshots across the required sizes, states and themes. Reconciled the feature matrix with source, walkthrough and regression evidence. No application, dependency, packaging or engine changes.

Completed 40 timed workflows across both editions, one and three pages, and five cold and five warm repetitions per group. Every export reopened with the expected page count. The one-page cold import medians were 1.68 s for desktop and 0.15 s for the web. Full timing, engine/worker intervals, ranges, memory, action counts and raw observations are in the [Phase 0 results](ux-phase-0/RESULTS.md).

Verified Ruff lint and formatting, 238 Python tests, both production frontend builds, frontend unit checks, 25 desktop and 30 web Chromium scenarios, the packaged Linux smoke and the backup/restore regression. The four existing OCR packs matched pinned checksums. Physical camera, clean Windows installation, Supermium and hardware screen readers remain separate platform checks. See the [audit](UX_AUDIT.md), [acceptance protocol](UX_ACCEPTANCE.md), and [screenshot index](ux-phase-0/SCREENSHOTS.md).

Accessibility follow-up verified keyboard import and PDF download in both editions. The export dialog focus-return gate failed in both editions because Escape leaves focus on the document body. The repository owner accepted the documented baseline exception for Phase 0, subject to CI passing. The defect remains open for separate application work. Phase 1 has not started.

### Unified UX Phase 1 — shared application surfaces

Applied the shared teal theme roles, action colors and focus styles in both production frontends. Library, Batches and Settings are reachable across desktop library screens. Import files is the primary desktop action and staged import and New document remain available. The web retains Camera, import options and the GitHub ribbon. Desktop library rename and delete now use accessible in-app dialogs. The Phase 0 Export focus exception is resolved in both editions.

Verified 238 Python tests, Ruff lint and format, both production builds, 10 desktop and 15 web unit tests, and 25 desktop and 30 web Chromium scenarios. GitHub checks for the implementation and keyboard test passed on Chromium, Firefox and WebKit, along with both Python and desktop application jobs. See the [Phase 1 verification](ux-phase-1/RESULTS.md) for the visual evidence, keyboard results and performance comparison.

Phase 1 reran all 40 baseline workflows. Five timing groups initially exceeded the 10% investigation threshold. Four cleared on the matched recheck and the remaining warm three-page web import cleared in a 15-run follow-up per revision. Peak RSS stayed within the investigation threshold. Phase 2 remains outside this change.

### Unified UX Phases 2 and 3 — editor, recognition and export

Aligned page navigation and editing groups across both editions. The web preview keeps its original/edited comparison and puts page navigation above the image. Desktop retains selection, drag reorder, crop/margin controls, presets and comparison modes. Recognition groups scope and language, identifies active page progress, and keeps transcripts and download actions together. Desktop retains word overlays and finder. Both export dialogs start with format selection and clarify scope. Desktop keeps profile, resolution and layout options, with native PDF safeguards above the advanced controls and the Export action visible in compact windows.

Verified 238 Python tests, Ruff, both production builds, 10 desktop and 15 web unit tests, 25 desktop and 30 web Chromium scenarios, and focused reruns on the final builds. All five CI checks passed on application commit `38ec95c`. The [verification report](ux-phases-2-3/RESULTS.md) records light and dark screenshots, keyboard import and export, focus return, and the timing comparison. The processing engines, storage formats and OCR packs stay on their existing workflow.

Completed 40 timed workflows and 70 matched rechecks. The one-page cold desktop import difference fell to +3% across ten alternating pairs. Warm one-page web import measured 124 → 139 ms in the matched recheck and remains a documented timing difference. Peak sampled RSS stayed within the investigation threshold.

### Unified UX Phases 4A and 4B — capture, storage and maintenance

Added web capture review and retake, bounded capture buffering, direct temporary-session exit and clearer offline and storage feedback. Desktop batch history reconnects after transient errors, confirms cancellation, preserves completed outputs and exposes unfinished retries. Profile selection checks whether the effective formats can be combined. Desktop Settings surfaces the existing backup, restore and diagnostics paths.

Verified 238 Python tests, Ruff, both production builds, 25 frontend unit tests, focused camera, storage and batch regressions, desktop backup/restore and the frozen Linux backend. The Cloud sandbox blocked verification of the packaged Electron window. In five warm three-page runs per edition and revision, no median timing increase exceeded 10%. Peak sampled RSS held at 963 MiB on desktop and rose from 796 to 823 MiB on web. See the [Phase 4 verification](ux-phase-4/RESULTS.md).

### Unified UX Phases 5 and 6 — localization, accessibility and guidance

Added English, French and Arabic interface settings for both editions, with RTL navigation and independent OCR languages. Both frontends include a keyboard skip link, clearer form boundaries, and reduced-motion and forced-color behavior. The guides share a bundled synthetic invoice and describe the distinct web and desktop workflows.

Verified lint, both production builds, 25 frontend unit tests, 239 Python tests, keyboard and browser regression checks, and eight automated accessibility states. The Linux freeze, portable archive checksum, backup/restore and frozen locale persistence passed. The Cloud sandbox prevented verification of the packaged Electron window. See the [Phase 5 and 6 results](ux-phases-5-6/RESULTS.md).

## Vision-assisted scanning · Desktop crop review experiment

The first implementation uses the RC10 desktop code so the crop, tone and
Windows import fixes are available for regression testing. The authenticated
desktop app can ask a configured local Ollama model to select up to four
existing outlines on one image page. Manual tools remain available. SmartScan
discards malformed, cancelled and stale proposals. Applying the proposal uses
the existing manual crop path.

A Traditional baseline sampled 25 synthetic inputs from `benchmarks.scenes.scene`
and used `benchmarks.capture_review` with one OpenCV thread. Each document
group used seeds 0–7 at 800 × 640. Clear used the default background, pale
used background 230, and textured used `complex_bg=True`. The negative control
was a white image. This is an engine-only sample on the RC10-derived checkout.

| Scene | Automatic crops at IoU ≥ 0.95 | Median engine time |
|---|---:|---:|
| Clear | 8 / 8 | 143.5 ms |
| Pale | 0 / 8 | 49.1 ms |
| Textured | 2 / 8 | 72.7 ms |
| Blank | 0 unintended crops / 1 | 32.7 ms |

The Playwright crop scenario passed with a simulated response. It verified
that opening Crop makes no model request, requesting a suggestion leaves saved
corners intact, and applying the proposal saves the shown boundary. A real
offline model run, paired usability study, native packaged verification and
cross-edition baseline remain pending. See [setup](AI_MODELS.md).

Ruff lint and format checks passed. The Python suite reported 250 passed and
four skipped. Desktop renderer lint, unit tests and production compilation
passed. The desktop backup regression passed.

### RC10 desktop crop feedback

Auto Scan can accept a high-scoring pale-paper outline when all four sides
show a sustained transition from the backing to the paper. Competing or
unsupported boundaries still go to manual review. Optical processing
recognizes a near-white transition sooner, then trims slightly into the
paper while straightening smooth edge curvature. The synthetic pale-paper
fixture checks that the output has bright edges and retains all four
colored corner marks.

A successfully applied crop exposes **Remove automatic crop** next to
**Crop**. Removal keeps deskew and enhancement available. Undo restores
the prior settings, and Crop allows manual adjustment.

Verification covered 56 scan and vision tests, 34 backend and model-adapter
tests with one skip, and three focused desktop browser scenarios. The final
pale-page scenario also checked keyboard focus after crop removal.

### Web word corrections

The web recognition panel can review and save a corrected word using its
original location. Corrections preserve the source image, original
transcript and word boxes. Library search, TXT and searchable PDF use the
reviewed text. Older recognition records can be regenerated to add word
positions. The production build, 18 unit tests and Chromium's English OCR
scenario passed. The browser scenario corrected a word, reloaded the
document and verified that selectable PDF text contained the correction.
