# UX acceptance and baseline protocol

## Before Phase 1

Use the pinned baseline commit in UX_AUDIT.md, isolated SMARTSCAN_DATA and a fresh browser profile. Use synthetic fixtures only; no private documents or new model downloads. Record commit, OS, browser/version, CPU/RAM, viewport, device scale, theme, language packs, cache state and fixture hashes. Build both frontends before testing. Capture paired library, import, editor, crop, comparison, OCR, export, batch, settings, error and empty states at 1440x900 and 1024x768; web additionally 360x800 and 390x844; desktop installed window at 700x731. Capture light/dark. Store screenshots with baseline identifier and no document content from real users.

## Tasks and regression gates

| Scenario | Expected |
|---|---|
| First import, enhance, export | discoverable primary action; correct file and page count |
| Uncertain crop, manual correction, undo | original recoverable; no missing marks synthesized |
| Multipage reorder/duplicate/delete | correct output order, confirmation, reload persistence |
| Native PDF and mixed pages | retain text/vectors where supported; explicit flatten warning; crop not redaction |
| OCR English/Arabic/French/mixed | correct language selection, transcript, alignment and searchable export; no fabricated text |
| Desktop advanced controls | sliders, margins, photo policy, comparison, selected-page processing remain usable |
| Desktop batch | profiles, folder import, partial failure, retry/cancel, history |
| Web camera and temporary session | denied permission fallback, track cleanup, discard, no saved-library overwrite |
| Storage/offline | quota failure recovery, backup/restore, verified offline preparation; desktop offline install separately |
| Accessibility | keyboard-only critical paths, visible focus, dialog return, labels, screen-reader review, RTL, reduced motion |
| Responsive | no horizontal page overflow at supported sizes; usable preview and controls |

## Measurements (not yet collected)

For each edition run identical synthetic single-page and multipage tasks, five repetitions per cold/warm condition. Record median and range for import-to-preview, enhancement-to-preview, OCR, export, peak process memory where measurable, task actions and failures. Separate engine time from UI response; do not compare unlike processing settings. Record baseline and candidate in a table with fixture, environment, median, range, memory, action count and notes. Proposed investigation threshold: >10% median regression or >15% peak memory increase on same environment; rerun and explain before acceptance. No fabricated results. First-time usability target 90% completion is a future participant study, not an automated test result.

## Automated checks

Follow AGENTS.md and DEVELOPMENT.md: Python 3.12 Ruff check, Ruff format --check, pytest; Node 24 npm ci, lint, test, build and e2e in frontend and web as applicable. Existing desktop e2e covers native PDF, geometry, persistence, rapid edits, OCR, batches and vision; web e2e covers import, native PDF, crop, OCR, offline, quota, camera simulation, mobile and export. Verify pinned OCR packs before language/offline claims. No new model downloads without authorization. Use packaging/installer instructions for desktop release. Physical Windows, camera, Supermium and screen reader tests are separate from Playwright.

## Evidence status

Source review complete for identified components; current paired screenshots, runtime measurements, full feature walkthrough and fresh test execution not performed in Phase 0 documentation commit. Record actual results before marking Phase 0 fully accepted. Documentation-only changes do not certify runtime behavior.
