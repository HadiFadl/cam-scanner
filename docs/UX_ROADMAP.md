# Unified SmartScan UX roadmap

Supersedes the web-only UX plan, not historical engine phases. Existing web Phase 1 is retained. Each phase uses a development branch, small reviewable commits, feature-matrix review and applicable checks. Release web and desktop separately.

| Phase | Scope | Deliverable / gate |
|---|---|---|
| 0 | Both | Source and runtime audit, feature preservation matrix, design specification, screenshots, performance baselines and regression evidence |
| 1 | Both | Shared tokens, navigation, library/import, dialogs and themes; preserve camera and batch entry points |
| 2 | Both | Page rail, preview, grouped editing; preserve desktop comparison, sliders, margins, selected-page operations; web responsive layout |
| 3 | Both | OCR selection/progress/review and format-first export; preserve word boxes, profiles, resolution, native safeguards |
| 4A | Web | Capture review/retake, temporary mode, offline/storage, mobile and memory |
| 4B | Desktop | Refine existing batches, profiles, retry/cancel, diagnostics and backup |
| 5 | Both | Complete localization, RTL, keyboard, screen reader, contrast and motion; accessibility requirements apply from Phase 1 |
| 6 | Both | Synthetic guidance, edition comparison, docs, regression and release checks |

Dependencies: 0 runtime baseline -> 1 -> 2 -> 3 -> 4A/4B independently -> 5 -> 6. Fix critical accessibility/privacy regressions immediately, not only in Phase 5. No engine rewrite, new model downloads, cloud accounts, sync or feature parity mandate. Do not remove existing capabilities. See FEATURE_MATRIX.md and UX_ACCEPTANCE.md.

Phase 0 runtime evidence is recorded in the [audit](UX_AUDIT.md) and [acceptance results](ux-phase-0/RESULTS.md). Phase 0 measured the pinned application baseline. Both editions failed the export dialog focus-return check. The repository owner accepted this documented baseline exception for Phase 0. Phase 0 left the focus defect open.

Phase 1 applies the shared theme, navigation, library and dialog contracts. Keyboard export focus return now passes in both editions. See [Phase 1 verification](ux-phase-1/RESULTS.md) for feature checks and comparison with the Phase 0 baseline.

Phases 2 and 3 align the editor, recognition and export workflows across editions. Desktop retains side-by-side and divider comparison, selected-page tools and advanced PDF options. The web retains preview-first narrow layouts and its existing export choices. See [Phases 2 and 3 verification](ux-phases-2-3/RESULTS.md).

Phases 4A and 4B refine browser capture, temporary sessions and offline feedback, and desktop batches, profile selection, recovery and maintenance. See [Phase 4 verification](ux-phase-4/RESULTS.md).

Phases 5 and 6 add localized controls, right-to-left layouts, keyboard and motion refinements, synthetic guidance and separate release verification for both editions. See the [Phase 5 and 6 results](ux-phases-5-6/RESULTS.md).
