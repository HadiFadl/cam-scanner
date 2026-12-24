# Browser edition

Audit of main 51be7f8. The React library, editor, export dialog, recognition and batch screens depend on frontend/src/api.ts and FastAPI jobs under /api/v1. SQLite paths, Python workers and Electron control pipes cannot run on a static host. Keep those clients unchanged. Reuse the desktop Inter typography, Lucide icon vocabulary, teal palette and visual hierarchy. Do not share components that assume server IDs, network access or desktop preferences.

The independent web package targets /cam-scanner/ with hash navigation. IndexedDB transactions replace server writes. Immutable source blobs are separate from editable page references. Use PDF.js for previews and pdf-lib for native copying. Bound raster allocations before decoding. Run heavy pixel processing in workers. Keep uncertain crops manual and original pages available. Test using synthetic fixtures and Chromium with no backend.

| Desktop | Browser | Constraint |
|---|---|---|
| FastAPI and SQLite | React and Dexie | Browser eviction and per-origin isolation |
| OpenCV Python | Canvas and WASM | Explicit memory and worker lifetime |
| Tesseract subprocess | Local Tesseract.js worker | Verify approved packs and avoid CDN defaults |
| PDFium and pypdf | PDF.js and pdf-lib | Check signatures and interactive features before export |
| Electron | Static site | No filesystem service or implicit trust in other projects on the origin |

Review licenses for every distributed runtime including fonts, workers and model data. No parity claim. GitHub Pages shares origin storage across projects under the same account. Use an isolated origin for sensitive data.

Auto Enhance is enabled on import. Disable it for photos. Each new image
is analyzed separately at up to 1100 pixels on its long edge. The editor stores
normalized corners, tilt and tone settings alongside the unchanged original.
Use Detect & crop to adjust boundaries or Restore original to remove edits.
Image-only PDF pages are eligible for automatic enhancement. Other pages retain native content. Auto Enhance page explicitly reruns
detection on the source and replaces prior crop and tone settings. Exporting
an enhanced PDF page rasterizes it.
