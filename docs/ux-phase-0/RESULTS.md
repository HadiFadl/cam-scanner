# Phase 0 recorded validation

Application baseline `9bd0ce5dcb12211401f7f709b3bfe525f843f375`. All evidence uses synthetic documents. The [protocol](../UX_ACCEPTANCE.md) specifies reproduction, fixture hashes, environment and measurement boundaries.

## Local regression checks

| Check | Result |
|---|---|
| Python 3.12 locked environment | Ruff lint and formatting passed, 238 pytest cases passed. One existing Starlette TestClient deprecation warning. |
| Desktop frontend | Node 24 locked install, ESLint, production TypeScript/Vite build and unit tests passed. |
| Desktop Chromium end-to-end | 25 scenarios passed with the complete Tesseract kit, including geometry, 100-page export, multilingual OCR, vision and batch recovery. |
| Web frontend | Node 24 locked install, ESLint, TypeScript, full OCR-resource and service-worker build and 15 unit tests passed. |
| Web Chromium end-to-end | 30 scenarios passed, including offline cache, all OCR language configurations, native PDF, camera denial and simulation, quota recovery and mobile export. |
| Packaged Debian desktop | Checksum-verified Linux Electron runtime, frozen Python backend and 463 staged resources. The bundled backend smoke passed English, Arabic, French and mixed recognition, searchable PDF verification, batch ZIP and restart persistence. The app rendered at 700 × 731 with Chromium sandboxing active. |
| Desktop backup | Node backup/restore integrity and rollback test passed. |
| Visual states | 154 nonblank screenshots in light and dark themes. All recorded document widths fit their viewports. See the [index](SCREENSHOTS.md) and [viewport data](visual.json). |

The first local OCR runs exposed a setup problem. The repository kit had model files but lacked Tesseract's standard output configs, so Tesseract could start without producing the expected OCR artifacts. The kit was completed with the already-installed system configs and PDF font. A direct pytest invocation also omitted the project CLI from PATH. The recorded Python result uses the locked `uv run` environment with the complete kit. These corrections affected only ignored test inputs and command setup.

## Accessibility acceptance

Keyboard import, named Export dialog entry, Escape dismissal and keyboard PDF download worked in both editions. The harness explicitly focused Export before opening the dialog and checked the active element immediately after dismissal. Both editions returned focus to the document body instead of Export. The harness returns a failing exit status for this case. See [keyboard observations](keyboard.json).

**Accepted baseline exception.** Dialog focus return failed in both editions at the pinned application revision. The repository owner approved accepting this known failure for the Phase 0 merge, subject to CI passing. The defect remains open for separate application work.

## Timings

The recorded runs are a baseline for subsequent phases. This change does not introduce a new application candidate to compare with that baseline.

Five observations per row. Latencies are in milliseconds and RSS is in MiB. Values are median (minimum–maximum), rounded to whole units. The memory column summarizes each repetition’s sampled process-tree peak.

| Edition | Pages | Cache | Import → preview | Enhance → preview | OCR → transcript | Export → file | Peak RSS | Actions | Failures |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| Desktop | 1 | cold | 1679 (1120–2192) | 750 (737–933) | 1051 (979–1059) | 1430 (1034–1463) | 889 (887–896) | 10 | 0 |
| Desktop | 1 | warm | 1017 (1008–1240) | 750 (633–838) | 1009 (996–1088) | 1424 (974–1446) | 941 (919–971) | 10 | 0 |
| Desktop | 3 | cold | 2152 (1796–2273) | 650 (630–682) | 1040 (1011–1134) | 1404 (974–1556) | 886 (877–894) | 10 | 0 |
| Desktop | 3 | warm | 1100 (993–1158) | 733 (633–750) | 1003 (978–1132) | 1092 (997–1518) | 943 (919–970) | 10 | 0 |
| Web | 1 | cold | 154 (144–293) | 259 (246–280) | 1471 (1451–1521) | 288 (252–404) | 711 (708–726) | 8 | 0 |
| Web | 1 | warm | 107 (79–134) | 249 (232–283) | 934 (905–1942) | 235 (223–270) | 776 (766–779) | 8 | 0 |
| Web | 3 | cold | 131 (128–163) | 232 (165–297) | 1441 (1416–2543) | 385 (328–472) | 720 (712–745) | 8 | 0 |
| Web | 3 | warm | 127 (110–143) | 249 (166–290) | 1945 (922–1984) | 319 (277–390) | 756 (733–776) | 8 | 0 |

### Processing intervals within the UI timings

Desktop uses the saved processing report and recognition duration. Web uses message dispatch to result for the Optical Scan worker and the Tesseract recognize worker. The intervals have different boundaries and do not compare engine speed directly.

| Edition | Pages | Cache | Optical Scan (ms) | Recognition (ms) |
|---|---:|---|---:|---:|
| Desktop | 1 | cold | 60 (39–65) | 301 (231–361) |
| Desktop | 1 | warm | 43 (33–60) | 241 (232–315) |
| Desktop | 3 | cold | 38 (36–51) | 293 (234–362) |
| Desktop | 3 | warm | 46 (34–53) | 325 (214–377) |
| Web | 1 | cold | 90 (80–108) | 435 (348–546) |
| Web | 1 | warm | 75 (68–86) | 403 (368–548) |
| Web | 3 | cold | 81 (62–85) | 372 (331–383) |
| Web | 3 | warm | 71 (68–101) | 350 (349–377) |

All 40 PDFs reopened with the expected page count, and all 40 English transcripts contained the expected fixture word. The machine and fixture sizes make these reference timings, not throughput promises. See [all observations](measurements.json).

The one-page cold import median was 1.68 s on desktop and 0.15 s on the web. Desktop’s Optical Scan report accounts for 60 ms of its 750 ms median UI response in that group. The gaps include different staging, render, job and UI paths. Web three-page warm OCR had a wider range than its cold result, even though only page one was recognized. Warm runs therefore should not be assumed faster. The warmed browser and desktop library retained earlier imports, which can raise process-tree RSS.
