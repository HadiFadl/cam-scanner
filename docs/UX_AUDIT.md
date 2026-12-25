# Cross-edition UX audit — Phase 0

Baseline: 9bd0ce5dcb12211401f7f709b3bfe525f843f375 (main), 2026-12-26. Source and documentation audit; not a fresh runtime certification. The previous browser UX Phase 1 is retained. This roadmap is separate from historical engine phases.

## Findings and priorities

| Area | Desktop (frontend/src) | Web (web/src) | Decision |
|---|---|---|---|
| Library | Library.tsx: search, sort, pagination, rename/delete | Workspace.tsx: import-first, camera, search, selection, backup | P0 align entry points and cards; retain desktop sorting and web camera |
| Import | main.tsx: staged files, empty project, password flow | Workspace.tsx: import options, camera, bounded inputs | P0 consistent feedback; never weaken validation |
| Editor | Editor.tsx: page rail, selection, reorder, grouped operations | Workspace.tsx: thumbnails, preview, grouped tools | P0 preserve both layouts; align terminology |
| Geometry | Viewer.tsx/Controls.tsx: keyboard handles, pan/zoom, margin review | Crop.tsx/Workspace.tsx: manual corners, rotation, auto scan | P1 align review and recovery; retain desktop margin tools |
| Comparison | Viewer.tsx: source, enhanced, side-by-side, divider, zoom | Workspace.tsx: original/edited toggle | P1 extend web comparison only after measuring memory |
| Enhancement | Controls.tsx: presets, sliders, quality and processing details | Workspace.tsx: preset and auto enhance | P1 preserve desktop advanced controls and photo policy |
| OCR | Recognition.tsx: options, finder, word overlay, retry | Workspace.tsx: page/all, language, transcript, downloads | P1 align progress and language labels; preserve overlays |
| Export | ExportDialog.tsx: profiles, resolution, selection, validation | ExportDialog.tsx: unified formats, OCR guidance, flatten warning | P0 align format-first workflow; retain edition-specific options |
| Batch | Batches.tsx: folders, profiles, history, cancel/retry | Batch.tsx: ZIP export, progress and stop | P1 separate batch UX, no implied parity |
| Dialogs | ui.tsx native dialog, status/error components | Modal.tsx native dialog; Capture.tsx still uses confirm | P1 align focus, cancel and destructive confirmation |
| Themes | style.css light/dark tokens | style.css light/dark and reduced-motion rule | P0 map semantic tokens; test contrast and focus |
| Localization | English controls; OCR multilingual | Navigation partially translated; editor mostly English | P1 distinguish UI language from OCR language |
| Storage | local unencrypted library, backup, diagnostics | IndexedDB, quota, temporary session, offline preparation | P0 honest edition-specific privacy and recovery guidance |

## Visual baseline evidence

Existing desktop screenshot inventory: [library](screenshots/library.png), [editor](screenshots/editor.png), [comparison](screenshots/compare.png), [export](screenshots/export.png), [batch](screenshots/batch-screen.png), [dark](screenshots/dark.png), [small](screenshots/small.png). These are historical artifacts, not newly captured or visually inspected in this audit. Previous browser Phase 1 reports 1440px light/dark and 360px visual review in PROGRESS.md. Capture current paired screenshots using the protocol in UX_ACCEPTANCE.md before changing shared styles.

## Risks and constraints

- Web Workspace.tsx concentrates library, editor and OCR responsibilities; extract only when necessary, with regression coverage.
- Native PDF crop is not redaction. Flattening may lose text, vectors and signatures. Preserve existing policy and warnings.
- Browser and desktop engines differ; do not promise equal output quality or confidence.
- Browser storage may be evicted; temporary mode is not encryption. Desktop library is unencrypted; keep independent backups.
- No new frameworks, models, cloud processing or storage migration in UX phases without explicit scope approval.
- Physical camera, installed Windows, Supermium, screen reader and fresh runtime performance baselines remain open.

Phase 0 documentation is a source-audit baseline. Runtime baseline and full feature walkthrough are release gates, not completed measurements.
