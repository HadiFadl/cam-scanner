# Browser preview limits

This is a development alpha. Auto scan checks for four supported edges, light paper and dark ink. Review the result before exporting. For full-frame text pages, small tilts below 10 degrees can be corrected. Sideways or upside-down pages may require Rotate. No calibrated confidence, photo classification, production AI inference or desktop-equivalent image quality is claimed. Processing uses bounded previews, up to a 4500 pixel long edge for raster exports and a 200 DPI scale for standalone image inputs. Edited PDF exports fit the source paper size. The browser can still run out of memory on complex PDFs or large batches. Avoid confidential or untrusted documents.

Native PDF copy supports ordinary pages. Signatures, accessibility structure, attachments, scripts, forms, annotations and encryption are outside the preservation guarantee. Some advanced PDFs are blocked. Searchable export rebuilds the visible page as an image and adds OCR words. Always inspect extraction and alignment. Crop is not redaction.

Navigation supports Arabic and French. Editor controls remain primarily English. Testing covers Playwright Chromium, Firefox and WebKit, including a simulated narrow viewport. Real Safari, Edge, mobile devices, OS installation, browser eviction, full accessibility and visual alignment across PDF viewers need independent verification.

When PDF.js fails to open or paint a page, the browser tries a local PDFium
WebAssembly worker. The wrapper is MIT licensed. The build includes PDFium
and dependency notices under ocr/PDFium-THIRD_PARTY_NOTICES.md. Both readers
need adequate memory. No physical Supermium installation was available.

For matching stationery, import the reference PDF first. Select a later page
and choose **Match page 1 letterhead**. This exports a single flattened copy,
leaving the stored pages unchanged. It expects parallel horizontal rules near
the top and bottom of portrait pages and similar layouts. It uses their
separation and lengths to estimate scale, rotation and placement. Ink and
header color estimates are approximate. Inspect the margins, marks and colors
before use. This cannot restore lost detail or preserve digital signatures.
