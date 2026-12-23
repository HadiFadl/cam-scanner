# Browser preview limits

This is a development alpha. Automatic boundary suggestions require review. No calibrated confidence, automatic deskew, photo classification, production AI inference or desktop-equivalent image quality is claimed. Processing uses bounded previews, up to a 4500 pixel long edge for raster exports and a fixed 200 DPI image scale. The browser can still run out of memory on complex PDFs or large batches. Avoid confidential or untrusted documents.

Native PDF copy supports ordinary pages. Signatures, accessibility structure, attachments, scripts, forms, annotations and encryption are outside the preservation guarantee. Some advanced PDFs are blocked. Searchable export rebuilds the visible page as an image and adds OCR words. Always inspect extraction and alignment. Crop is not redaction.

Navigation supports Arabic and French. Editor controls remain primarily English. Testing covers Playwright Chromium, Firefox and WebKit, including a simulated narrow viewport. Real Safari, Edge, mobile devices, OS installation, browser eviction, full accessibility and visual alignment across PDF viewers need independent verification. No public deployment or desktop release change has been made.
