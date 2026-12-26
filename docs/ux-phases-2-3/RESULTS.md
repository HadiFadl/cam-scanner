# Unified UX Phases 2 and 3 verification

The comparison starts from the merged Phase 1 application at `43d5260`. The candidate changes only the editor, recognition and export frontends. The existing browser and desktop processing engines, storage formats and pinned OCR packs supply the same underlying features.

| Area | Web | Desktop |
|---|---|---|
| Preview and page rail | The preview includes Previous and Next and an announced page position. The thumbnail rail still exposes reorder, duplicate and remove. The preview remains first on narrow displays. | The page rail announces the current and selected pages separately. Scan and geometry controls are grouped, as are appearance and comparison. Drag and keyboard-operable reorder, sliders, margins and selected-page processing remain available. |
| Comparison | Edited and original views share the preview. A page change resets comparison to the edited view. | Original, Enhanced, Side by side and Divider retain their existing controls and geometry. |
| OCR selection and progress | The expandable section groups language and current/all-page actions. The live activity identifies the page in progress. Review shows the recorded recognition language, confidence, transcript, and TXT/JSON downloads. | The dialog groups recognition setup and labels job progress. It retains model availability, language combinations, layout, current/selected/all-page scope, word overlays, finder, confidence filters and downloads. |
| Export | Format selection announces current/all-page output scope. Missing OCR guidance, native flatten acknowledgement, page extraction, split ZIP, images and conditional letterhead matching remain available. | The first choice is PDF, searchable PDF or an image format. Page scope, filename, profile and DPI follow, with additional layout options under an expandable control. The footer stays visible as settings scroll. Signature, interactive content and existing OCR safeguards remain available and their approvals reset when format or scope changes. |

The PDF choices differ where the processing paths differ. Desktop searchable export preserves eligible native text. The web warns when a selected export will flatten pages. Cropping is not redaction in either edition.

## Verification

- Locked Python 3.12 checks passed Ruff lint and formatting and 238 pytest tests. Pytest emitted its existing Starlette TestClient deprecation warning.
- Both Node 24 frontends passed lint, TypeScript, and production builds. The desktop’s 10 unit tests and the web’s 15 unit tests passed. The build used the four existing checksum-matching OCR packs.
- The local Chromium regression sweeps passed 25 desktop and 30 web scenarios. Focused runs on the final builds rechecked compact desktop export, failed-export recovery, keyboard navigation, multilingual recognition, native flatten acknowledgement, page extraction, split ZIP and JPEG.
- The [keyboard audit](keyboard.json) confirmed named dialogs, keyboard import and PDF export, and focus return to Export after Escape in both editions.
- Captured 44 synthetic states across light and dark themes at desktop 1024 × 768 and web 390 × 844. No recorded state had horizontal page overflow. The compact desktop regression checks that both the safeguard notice and final export action are visible.

| Edition | Editor | Recognition | Export |
|---|---|---|---|
| Desktop | [Page rail and controls](screenshots/desktop-1024x768-light-editor.jpg) | [Word overlay and review](screenshots/desktop-1024x768-dark-ocr.jpg) | [Format choice, safeguards and visible actions](screenshots/desktop-1024x768-light-export.jpg) |
| Web | [Preview-first mobile workspace](screenshots/web-390x844-light-editor.jpg) | [Recognition setup and transcript](screenshots/web-390x844-dark-ocr.jpg) | [Format choice and page scope](screenshots/web-390x844-dark-export.jpg) |

## Performance

The Phase 0 protocol ran five cold or warm repetitions per edition and document size, for 40 successful trials. Outputs reopened with the expected page count and OCR recognized the expected synthetic word. The table shows Phase 1 → Phases 2–3 medians in milliseconds and maximum sampled process-tree RSS in MiB. See the [raw observations](measurements.json) for ranges, engine and worker timings, action counts, and per-run memory.

| Edition | Pages | Cache | Import | Enhance | OCR | Export | Peak RSS |
|---|---:|---|---:|---:|---:|---:|---:|
| Desktop | 1 | cold | 1712 → 1897 | 766 → 717 | 1082 → 1084 | 1450 → 1147 | 892 → 889 |
| Desktop | 1 | warm | 1018 → 1020 | 633 → 749 | 1014 → 1106 | 1453 → 1130 | 965 → 967 |
| Desktop | 3 | cold | 1688 → 1707 | 733 → 767 | 1048 → 1076 | 1451 → 1073 | 886 → 887 |
| Desktop | 3 | warm | 1008 → 1129 | 633 → 733 | 982 → 1043 | 1447 → 1161 | 976 → 979 |
| Web | 1 | cold | 178 → 197 | 262 → 264 | 1448 → 2042 | 254 → 366 | 722 → 733 |
| Web | 1 | warm | 120 → 134 | 247 → 265 | 998 → 1014 | 243 → 284 | 805 → 792 |
| Web | 3 | cold | 131 → 261 | 248 → 279 | 1474 → 1976 | 382 → 488 | 736 → 731 |
| Web | 3 | warm | 146 → 153 | 264 → 316 | 964 → 1112 | 335 → 411 | 776 → 803 |

### Threshold rechecks

The groups below exceeded the initial investigation threshold. Both revisions were then served from their built bundles on the same loopback services using fresh profile groups and the same pinned dependencies and fixtures.

| Edition | Pages | Cache | Stage | Initial comparison | Matched recheck |
|---|---:|---|---|---:|---:|
| Desktop | 1 | cold | Import | 1712 → 1897 ms (+11%) | 1838 → 2479 ms (+35%) |
| Desktop | 1 | warm | Enhance | 633 → 749 ms (+18%) | 802 → 750 ms (-6%) |
| Desktop | 3 | warm | Import | 1008 → 1129 ms (+12%) | 1113 → 1161 ms (+4%) |
| Desktop | 3 | warm | Enhance | 633 → 733 ms (+16%) | 816 → 783 ms (-4%) |
| Web | 1 | cold | Import | 178 → 197 ms (+11%) | 180 → 187 ms (+4%) |
| Web | 1 | cold | OCR | 1448 → 2042 ms (+41%) | 1982 → 1592 ms (-20%) |
| Web | 1 | cold | Export | 254 → 366 ms (+44%) | 314 → 325 ms (+3%) |
| Web | 1 | warm | Import | 120 → 134 ms (+11%) | 124 → 139 ms (+13%) |
| Web | 1 | warm | Export | 243 → 284 ms (+17%) | 259 → 268 ms (+3%) |
| Web | 3 | cold | Import | 131 → 261 ms (+99%) | 260 → 286 ms (+10%) |
| Web | 3 | cold | Enhance | 248 → 279 ms (+13%) | 280 → 265 ms (-5%) |
| Web | 3 | cold | OCR | 1474 → 1976 ms (+34%) | 1475 → 1511 ms (+2%) |
| Web | 3 | cold | Export | 382 → 488 ms (+28%) | 440 → 420 ms (-5%) |
| Web | 3 | warm | Enhance | 264 → 316 ms (+19%) | 295 → 248 ms (-16%) |
| Web | 3 | warm | OCR | 964 → 1112 ms (+15%) | 1018 → 942 ms (-8%) |
| Web | 3 | warm | Export | 335 → 411 ms (+23%) | 444 → 386 ms (-13%) |

See the [Phase 1 recheck](recheck-baseline.json) and [candidate recheck](recheck-candidate.json).

In an additional cold desktop import diagnostic, ten pairs alternated run order and used a fresh source-service process and Chromium profile per run. Median import to a settled preview was 1694 → 1745 ms (+3%). Median time to start upload was 240 → 243 ms, upload to observed import-job completion was 1013 → 1033 ms, and job completion to settled preview was 455 → 457 ms. The larger difference from the five-run block did not repeat when order was alternated. See the [paired desktop observations](import-probe.json).

Warm one-page web import remained above the investigation threshold in both samples. The matched browser measurements put the 15 ms median increase after file input. Median time from input to visible preview was 90 → 97 ms, and preview settling was 11 → 20 ms. Total observed ranges overlapped (111–164 ms on Phase 1 and 123–171 ms on the candidate). The data establish a small difference in the measured interaction and cannot isolate a cause. Three-page cold web import rose 26 ms in the matched recheck, near the threshold. Peak sampled RSS stayed within the 15% threshold in the full sweep.
