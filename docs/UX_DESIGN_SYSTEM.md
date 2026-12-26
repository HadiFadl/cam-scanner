# Shared UX design specification

Keep the existing SmartScan teal identity and independent engines. Phase 1 implements these roles independently in both frontend stylesheets. Existing desktop surface and highlight rules use `--panel` and `--light` aliases. Web uses `--paper` and `--tint` aliases.

| Role | Light | Dark |
|---|---|---|
| Background | #f4f7f9 | #101c24 |
| Surface | #ffffff | #192b37 |
| Text | #172939 | #edf6fb |
| Secondary text | #52677a | #b3c8d3 |
| Border | #d7e2e7 | #374e5c |
| Accent | #006f64 | #7eead7 |
| Accent soft | #e1f5ef | #163b3c |

Both editions use their existing bundled Inter font with a sans-serif fallback. Phase 1 introduces an 8/12/16/24px spacing scale for the shared surfaces, 12px import and dialog radii, visible focus rings, and retains the web touch targets. The shared primary action uses white on #006f64 in both themes (6.07:1 contrast). Accent on the soft selection surface is 5.35:1 in light mode and 8.49:1 in dark mode. Status must include text/icon, not color alone. Keep existing icon library; label icon-only controls. No decorative animations during processing; respect reduced motion.

## Interaction contracts

- Library: primary import; web camera, desktop batches as secondary entry points. Keep search and document actions discoverable.
- Editor: page rail, preview, contextual tools. Desktop retains multi-selection, zoom/pan, margins and advanced controls. Web preview first on narrow screens.
- Vocabulary: Import files, Auto Scan (geometry + processing where supported), Auto enhance (enhancement only where supported), Crop, Rotate, Enhance, Compare, Text recognition, Export. Do not relabel different operations as identical.
- Dialog: accessible title, focus entry/return, Escape for safe cancellation, explicit destructive action, busy state and error recovery. No silent flattening.
- Progress: stage and page/document counts when known; indeterminate otherwise. Do not invent percentages or confidence. Distinguish cancellation requested from completed.
- Status: original, edited, needs review, text recognized, saved, failed; only show states backed by actual data.
- Export: format first, scope/options second, warnings and validation, then action. Keep desktop profiles and web conditional letterhead matching.
- RTL: mirror navigation where appropriate, preserve document geometry and page order; do not reverse Arabic manually. UI locale and OCR languages independent.
- Privacy: explain local processing and storage limits accurately, no account/cloud requirement or cross-edition sync promise.

Implement tokens independently first; extract common components only where behavior and build boundaries match.

Phase 0 observed layouts and differences are recorded in the [runtime audit](UX_AUDIT.md). Phase 0 captures retain the historical palette for comparison.
