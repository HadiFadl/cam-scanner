# Feature preservation matrix

Baseline 9bd0ce5dcb12211401f7f709b3bfe525f843f375. S = source/documentation-supported, not independently exercised in this audit. — = not exposed in reviewed edition, not a promise about engine internals. C = conditional or different semantics. Before each phase, reconcile affected rows with current code and run corresponding acceptance scenarios.

| Capability | Web | Desktop | Evidence / preservation gate |
|---|---|---|---|
| JPEG/PNG/PDF import | S | S | Workspace / main; reject malformed and oversized inputs |
| WebP import | S | — | Workspace; do not advertise desktop support without verification |
| Camera capture | S | — | Capture; denied permission fallback, stop tracks |
| Empty project and encrypted PDF password flow | — | S | desktop main; authorized decrypted working copy only |
| Library search and rename/delete | S | S | Workspace / Library; deletion confirmation |
| Sort and pagination | — | S | Library; preserve both sort options |
| Automatic crop and manual corners | S | S | Crop / Editor / Viewer; uncertain boundary review |
| Fine rotation and deskew | S | S | Workspace / Controls; retain original |
| Page reorder, duplicate, delete | S | S | Workspace / Editor; preserve order on export |
| Drag reorder and selected-page processing | — | S | Editor; keyboard alternative |
| Original/enhanced toggle | S | S | Workspace / Viewer |
| Side-by-side, divider, zoom/pan | — | S | Viewer; aligned comparison |
| Optical Scan and presets | S | S | Workspace / Controls; distinct engine behavior |
| Adjustable sliders, photo policy, margin trim | — | S | Controls; retain advanced options |
| OCR English/Arabic/French | S | S | Workspace / Recognition; pinned local packs |
| OCR language combinations | C | S | web individual languages or all three; desktop options |
| OCR transcript and downloads | S | S | Workspace / Recognition |
| Word overlays and document finder | — | S | Recognition; preserve word alignment |
| Library OCR search | S | S | Workspace / Library; incomplete indexing caveat |
| PDF, searchable PDF, split/extract, images | S | S | both ExportDialog; verify format and order |
| Native PDF preservation | C | C | ordinary native pages, explicit rasterization/flatten warnings; no signature guarantee |
| Letterhead matching | C | — | web ExportDialog/match; conditional reference page |
| Export profiles, resolution, selected pages | — | S | desktop ExportDialog |
| Batch ZIP | S | S | Batch / Batches; retain distinct scope |
| Folder import, profiles, history, retry | — | S | Batches; partial failure recovery |
| Backup and restore | S | S | storage docs; different formats, no cross-edition compatibility promise |
| Temporary session | S | — | web main; discard confirmation |
| Offline | C | C | web preparation/cache; desktop bundled installer; actual offline verification required |
| Light/dark theme | S | S | both styles |
| Arabic/French UI | C | — | web navigation only; not full localization |
| Keyboard shortcuts | C | S | desktop guide; web critical workflow audit pending |
| Diagnostics, preview resolution, workers | — | S | desktop preferences/guide |

Sources: [edition comparison](../web/src/Editions.tsx), [user guide](USER_GUIDE.md), [browser limitations](WEB_LIMITATIONS.md), [README](../README.md), frontend and web source paths in UX_AUDIT.md. No feature removal without explicit approval. A dash is not an implementation requirement.
