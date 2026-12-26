# Unified UX Phase 1 verification

Candidate application code `8f37d05`, compared with Phase 0 application baseline `9bd0ce5`. The scope is theme roles, navigation, library/import and dialogs. Both editions keep their own build, storage and processing paths.

| Area | Browser | Desktop |
|---|---|---|
| Navigation | Active-page styling and named navigation. Camera, edition comparison, guide, settings and the GitHub ribbon remain accessible. | Persistent Library, Batches and Settings navigation across library screens. The editor keeps its focused toolbar. |
| Library | The existing web-first import and camera workflow adopts the shared import surface. | Import files is primary. New document still opens the staged import and empty project flow. Sort, search, pagination, and batch entry remain available. |
| Dialogs | Escape restores the invoking control. The export-to-recognition action moves focus to text recognition. | Escape restores the invoking control. Library rename and delete use named dialogs with a focused field or safe Cancel action. |
| Themes | Shared semantic palette and visible focus. Existing browser theme and locale preferences are retained. | Shared semantic palette and focus. Existing theme preferences remain in the desktop library. Spinning status visuals respect reduced motion. |

## Checks

- Python Ruff lint and formatting passed. Pytest passed 238 tests, with the existing Starlette TestClient deprecation warning.
- Locked Node 24 installs, ESLint, TypeScript and production builds passed. Vitest passed 10 desktop and 15 web tests.
- Chromium passed 25 desktop and 30 web scenarios. Coverage includes native PDF, multilingual OCR, desktop batch recovery, web camera and offline behavior, and the library and export dialogs.
- Keyboard import, PDF download and Escape focus return passed in both editions using the Phase 0 harness. The export dialog now returns focus to the Export button in both editions. [Raw keyboard evidence](keyboard.json).
- Shared contrast samples meet AA for normal text: 14.87:1 light text on surface, 13.30:1 dark text on surface, 5.35:1 and 8.49:1 selected navigation text, and 6.07:1 primary action labels.

Synthetic captures: [desktop staged import](screenshots/desktop-1440x900-light-import.jpg), [desktop dark settings](screenshots/desktop-1440x900-dark-settings.jpg), [web mobile library](screenshots/web-390x844-light-library.jpg), and [web mobile dark export](screenshots/web-390x844-dark-export.jpg). Captured 44 states at desktop 1440 × 900 and web 390 × 844 across both themes. No recorded state had horizontal page overflow.

## Performance comparison

The same five-repetition protocol produced 40 successful Phase 1 imports, Optical Scan previews, OCR results and PDF downloads. Each downloaded PDF reopened with the expected page count. The table shows Phase 0 → Phase 1 medians in milliseconds and the maximum sampled process-tree RSS in MiB. Timing ranges, engine and worker intervals, per-run memory and action counts are in the [raw Phase 1 observations](measurements.json).

| Edition | Pages | Cache | Import | Enhance | OCR | Export | Peak RSS |
|---|---:|---|---:|---:|---:|---:|---:|
| Desktop | 1 | cold | 1679 → 1712 | 750 → 766 | 1051 → 1082 | 1430 → 1450 | 896 → 892 |
| Desktop | 1 | warm | 1017 → 1018 | 750 → 633 | 1009 → 1014 | 1424 → 1453 | 971 → 965 |
| Desktop | 3 | cold | 2152 → 1688 | 650 → 733 | 1040 → 1048 | 1404 → 1451 | 894 → 886 |
| Desktop | 3 | warm | 1100 → 1008 | 733 → 633 | 1003 → 982 | 1092 → 1447 | 970 → 976 |
| Web | 1 | cold | 154 → 178 | 259 → 262 | 1471 → 1448 | 288 → 254 | 726 → 722 |
| Web | 1 | warm | 107 → 120 | 249 → 247 | 934 → 998 | 235 → 243 | 779 → 805 |
| Web | 3 | cold | 131 → 131 | 232 → 248 | 1441 → 1474 | 385 → 382 | 745 → 736 |
| Web | 3 | warm | 127 → 146 | 249 → 264 | 1945 → 964 | 319 → 335 | 776 → 776 |

### Threshold recheck

The audit flagged five timing groups above the 10% investigation threshold. None exceeded the 15% peak-memory threshold. The recheck served the Phase 0 and Phase 1 bundles on the same loopback ports in separate passes, with the same fixtures, pack checksums and browser version. The baseline desktop bundle came from the Phase 0 staged Linux build. The baseline web bundle was rebuilt from `9bd0ce5` with the identical package lock and pinned local OCR resources.

| Edition | Pages | Cache | Stage | Initial medians | Recheck medians | Change on recheck |
|---|---:|---|---|---:|---:|---:|
| Desktop | 3 | cold | Enhance | 650 → 733 ms (+13%) | 633 → 633 ms | 0% |
| Desktop | 3 | warm | Export | 1092 → 1447 ms (+32%) | 1440 → 1433 ms | 0% |
| Web | 1 | cold | Import | 154 → 178 ms (+15%) | 158 → 150 ms | -5% |
| Web | 1 | warm | Import | 107 → 120 ms (+13%) | 124 → 109 ms | -12% |
| Web | 3 | warm | Import | 127 → 146 ms (+15%) | 128 → 146 ms | +14% |

See [recheck baseline observations](recheck-baseline.json) and [recheck candidate observations](recheck-candidate.json).

The warm three-page web import was the one difference still above 10% in the five-run recheck. A 15-run follow-up measured 129 → 132 ms (+2%), with ranges of 91–145 ms and 109–237 ms for baseline and candidate respectively. Median canvas visibility wait was 94 → 94 ms. The small samples had overlapping ranges, and the larger sample did not reproduce a threshold breach. This comparison covers the recorded synthetic workload. See the [15-run baseline](import-baseline.json) and [15-run candidate](import-candidate.json).
