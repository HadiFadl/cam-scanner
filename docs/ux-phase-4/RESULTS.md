# Unified SmartScan UX Phases 4A and 4B

The changes build on Phase 3 at `fb94692`. The existing processing engines, dependency locks, saved document formats and OCR pack versions are used in both editions.

## Phase 4A · Web

- Live camera capture pauses after taking a photo. Review shows one preview and offers Retake or Keep page. Next page rearms automatic capture after a page is kept. The camera and device-file fallback remain available.
- Capture frees the encoding canvas after each shot and revokes the preview URL when review closes. Kept files are subject to a 90 MiB capture ceiling for the current run and the remaining capacity of the document. The original 50-page and 100 MiB document limits apply. The app keeps the track cleanup on camera close.
- The temporary-session banner provides an explicit exit and discard confirmation. Ending the session returns to the saved library. Long operations stop between pages when their session changes.
- Offline preparation waits for activation or identifies a pending worker update, and bounds the installation and verification waits. If the browser cannot estimate storage, the saved library and restore controls remain available. Offline setup reuses the existing pinned resources.

## Phase 4B · Desktop

- The batch setup preserves file and folder import, selection order and per-document overrides. Only compatible effective PDF profiles expose the combine action. Saved profile management identifies the selected default.
- A cancellation confirmation explains that completed outputs are kept. The history view distinguishes a pending stop, reconnects after transient progress failures and offers retry for unfinished documents. A saved draft can be started again after a failed launch.
- Desktop settings point to the installed app’s backup, restore and diagnostics menus. The native confirmations describe shutdown, the retained previous library on restore and where the resulting backup is saved. Exported diagnostics reports contain system details, verification status and error codes. The report excludes the user’s library location, and an existing report is preserved if its filename is reused.

## Verification scope

The browser camera scenarios use a generated stream and permission denial. They cover mobile review, retake, preview disposal and stream cleanup. Physical camera testing remains separate. Desktop backup fixtures are synthetic. The Linux package staged from the existing checksum-pinned kit and passed the frozen backend smoke. The packaged Electron window could not start under this Cloud instance’s sandbox configuration, so the native dialogs were not exercised interactively here. The source-backed desktop UI and backup/restore integrity tests ran separately.

Both Node 24 frontends passed lint, unit tests (10 desktop and 15 web), and production builds. Python passed Ruff lint and format and 238 tests. The focused Chromium runs passed three desktop batch scenarios and seven web camera, offline or storage scenarios. The desktop backup test verified integrity, restore and rollback protection. The frozen smoke reopened its synthetic library and exercised English, Arabic, French and mixed searchable exports with the existing local packs.

## Three-page performance and memory check

The [acceptance protocol](../UX_ACCEPTANCE.md) was applied to five warm three-page runs per edition and revision after one priming run. The two revisions used the same Chromium binary, loopback services and repository synthetic fixtures. The baseline was Phase 3 (`fb94692`), and the candidate application was `55622ac`. Both runs completed import, Optical Scan, English OCR and PDF export. Every output reopened with the expected page count.

| Edition | Import median | Enhance median | OCR median | Export median | Peak sampled RSS |
|---|---:|---:|---:|---:|---:|
| Desktop | 1089 → 1050 ms | 650 → 667 ms | 1057 → 1017 ms | 1420 → 1413 ms | 963 → 963 MiB |
| Web | 136 → 135 ms | 232 → 248 ms | 929 → 986 ms | 377 → 328 ms | 796 → 823 MiB |

No median increased by more than 10%. Peak sampled web process-tree RSS increased by 3.4%, within the 15% investigation threshold. These trials cover document processing. The separate camera review test verified that retaking releases the previous preview URL. See the [Phase 3 samples](phase-3-measurements.json) and [Phase 4 samples](phase-4-measurements.json).

## Visual checks

The 360 × 640 web capture review and 700 × 703 source-backed desktop batch history fit their viewports without horizontal document overflow. The desktop view includes both completed synthetic documents and their export links.

- [Web camera review](screenshots/web-360x640-review.png)
- [Compact desktop batch history](screenshots/desktop-700x703-history.png)
