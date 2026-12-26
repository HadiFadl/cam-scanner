# Searchable PDF strategy

In the desktop Export dialog, choose **Searchable PDF** as the format. Choose languages and segmentation. Use saved page languages and layouts to reuse per-page settings when available. Include TXT in ZIP packages the validated PDF with UTF-8 text. Ordinary PDF export does not call OCR.

The engine first assembles and validates the requested visible PDF. For generated raster pages the OCR input comes directly from the encoded final image. This avoids interpolation from rendering a sheet with extra margins. Phase 4 records the placement in points. For a word rectangle [l,t,r,b] in an input W by H and a PDF placement [x,y,w,h], its expected lower-left point is (x+l·w/W, y+h−b·h/H). The top-right point is (x+r·w/W, y+h−t·h/H). The inspection overlay uses a reduced copy of that same input.

The provider asks Tesseract for a text-only PDF and structured OCR in a single call. This retains its embedded font, Unicode maps, invisible rendering and line positioning. A pypdf transformation scales its MediaBox to the recorded image rectangle and translates to the placement origin. This avoids implementing a second script shaping engine or replacing the visible image with the OCR buffer.

Digital, mixed and previously recognized native pages stay native. Existing text suppresses another layer. Region-specific OCR on mixed native objects is deferred. For replacement choose Rasterize page in the editor and approve existing OCR loss in export. Review signature, annotation, bookmark and feature warnings. CropBox is never a redaction tool. Text outside a visible crop can remain extractable.

Validation reopens the staged output with pypdf and PDFium, checks count and order against page fingerprints, compares dimensions, rotation and a render up to 800 pixels, and compares normalized extracted text with the native or generated layer. Failure blocks publication. Tests also extract with Poppler and inspect word geometry and placement. This cannot prove pixel identity at every scale or guarantee identical copy behavior across PDF viewers. In particular, pypdf and PDFium can reorder Arabic glyphs differently from Poppler. Columns can change reading order even when all words are aligned.

Synthetic examples — [English](samples/searchable/eng.pdf), [Arabic](samples/searchable/ara.pdf), [French](samples/searchable/fra.pdf), [mixed](samples/searchable/eng+ara+fra.pdf).
