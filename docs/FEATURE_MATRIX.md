# Feature preservation matrix

Application baseline `9bd0ce5dcb12211401f7f709b3bfe525f843f375`. **R** indicates a runtime path covered by the audit, frozen smoke check or named regression. **S** indicates source or documentation evidence only. **C** identifies a condition or edition-specific behavior. **—** indicates no corresponding control in the reviewed edition. The [audit](UX_AUDIT.md) records the test scope and remaining platform limits.

| Capability | Web | Desktop | Evidence and preservation gate |
|---|---|---|---|
| JPEG, PNG and PDF import | R | R | Import and automatic-scan scenarios. Keep malformed-input recovery and size limits. |
| WebP import | S | — | Web file picker and decoder accept WebP. Desktop ingestion allows JPEG, PNG and PDF. |
| Camera capture | R, simulated | — | Web camera denial and generated-stream tests cover file fallback, review, retake and track cleanup. Physical camera behavior is outside this evidence. |
| Empty project and encrypted PDF password | — | R/C | Desktop New document supports Create empty and authorized password entry. Backend handling is covered by Python. The working copy is unencrypted. |
| Library search, rename and delete | R | R | Web first-run and deletion dialogs. Desktop library/editor and persistence paths. Keep separate document deletion and page deletion. |
| Sort and pagination | Updated order only | S | Web lists the newest updates first, without a sort selector or pager. Desktop has interactive sorting and pagination. |
| Automatic crop, manual corners and undo | R/C | R/C | Both retain manual adjustment and recovery. Web Detect & crop opens review. Desktop Auto Scan can request corner review. Native PDF bounds have distinct rules. |
| Fine rotation and deskew | R | R/C | Web offers an explicit numeric field and auto-scan fixtures. Desktop provides automated deskew and quarter-turn controls. Preserve each workflow. |
| Page reorder, duplicate and delete | R | R | Existing regression and editor walkthrough. Desktop contextual actions include Duplicate page. Web uses Move earlier/later. Keep output order and reload persistence. |
| Drag reorder and selected-page edits | — | R/C | Desktop page rail, drag and move buttons, and Apply to selected. Web bulk selection applies to documents for ZIP, not selected-page editing. |
| Original and edited comparison | R | R | Web switches views and explains that export uses edits. Desktop adds side by side, divider, zoom and pan. |
| Optical Scan and other presets | R | R | The editor and benchmark exercise Optical Scan. Preset names do not guarantee equal pixel output. |
| Sliders, photo policy and margin trim | — | R | Desktop photo and vision tests, quality report, adjustment sliders and margin controls. |
| OCR English, Arabic, French and mixed | R/C | R/C | Web offers one language or all three. Desktop allows combinations, layout and recognition settings. Pinned-pack regressions are documented in the audit. |
| OCR transcript, files and word overlays | R/C | R | Web transcript, TXT and JSON are available. Desktop adds TSV, word boxes, confidence and document finder. |
| Library OCR search | R/C | R/C | Web only searches saved recognition per page. Desktop also indexes eligible native text. Neither result implies every page has been indexed. |
| PDF, searchable PDF and image export | R | R | Web format-first modal with PNG and JPEG. Desktop also offers TIFF, profiles, resolution and validation. Image export loses digital text and links. |
| Page extraction and split | R | R/C | Web has explicit Extract page and Split ZIP, with restrictions for edited native pages. Desktop exports the selected page set and offers PDF split/extract in its CLI. |
| Native text and vectors | R/C | R/C | Ordinary PDF export preserves eligible unedited pages. Web searchable export flattens and requests acknowledgement. Desktop preserves native content by default unless rasterization is opted into. PDF crop hides content and cannot redact it. |
| Letterhead matching | S/C | — | Web requires an eligible reference page and a different edited page. Separate from ordinary PDF export. |
| Export profiles, DPI and selected pages | — | R | Desktop export controls and regression coverage. Web can extract the current page without a desktop-style profile or selection UI. |
| Batch ZIP | R/C | R/C | Web bundles selected library documents. Desktop runs processing jobs before download. |
| Batch folders, profiles, history and recovery | — | R/C | Desktop batch regressions cover partial failure, retry and cancellation. Folder import is also exposed. Web progress and stop apply to a ZIP operation. |
| Backup and restore | R/C | R/C | Web restores a per-document backup as a new copy. Packaged desktop has whole-library backup and restore with integrity and rollback checks. Formats differ. |
| Temporary session | R | — | Web tests verify the explicit end-session action, discard on reload and preservation of the saved library. Temporary storage is not encryption. |
| Offline operation | R/C | R/C | Web verifies its prepared cache in offline Chromium. Packaged Linux smoke verifies local OCR and export with no PATH dependencies. Clean offline Windows installation has separate release gates. |
| Light and dark theme | R | R | Paired screenshot walkthrough. |
| Arabic and French UI | R/C | — | Web partially localizes navigation and applies RTL to Arabic. Both editions offer OCR languages independently of UI locale. |
| Keyboard and accessibility | R/C | R/C | Keyboard import, crop handles and PDF export were exercised. Escape from export leaves focus on the document body in both editions. Desktop adds app keyboard shortcuts. |
| Diagnostics, preview resolution and workers | — | R/S | Packaged desktop exposes diagnostics. Source and settings capture show preview resolution and concurrency controls. |

Sources: [public edition comparison](../web/src/Editions.tsx), [user guide](USER_GUIDE.md), [browser limitations](WEB_LIMITATIONS.md), [web export](../web/src/ExportDialog.tsx), [desktop export](../frontend/src/ExportDialog.tsx), [web regressions](../web/e2e/web.spec.ts), [desktop regressions](../frontend/e2e/app.spec.ts). Preserve each edition’s controls, output and recovery behavior during later phases.

### Phase 1 preservation review

The [Phase 1 verification](ux-phase-1/RESULTS.md) covers the shared theme, navigation, import, and dialog changes against this baseline. Browser Camera and desktop Batches remain separate entry points. Desktop staged import, empty projects, sort and pagination remain available. The approved Phase 0 export focus-return exception is resolved in both editions.

### Phases 2 and 3 preservation review

[Editor, recognition and export verification](ux-phases-2-3/RESULTS.md) covers page navigation, desktop comparisons and selected-page tools, web narrow-screen presentation, OCR language/scope/review, and both editions' export safeguards. Web output scope is announced after the format choice. Desktop resolution, profile, advanced layout and page selection remain available in the format-first dialog.

[Phase 5 and 6 verification](ux-phases-5-6/RESULTS.md) covers the English, French and Arabic interfaces, including independent OCR language selection, keyboard access and the shared synthetic example. The guide fits the offline desktop packaging workflow.
