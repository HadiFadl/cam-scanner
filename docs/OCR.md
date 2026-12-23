# Local recognition

See [installation](OCR_LANGUAGES.md), [searchable PDFs](SEARCHABLE_PDF.md), [search](SEARCH.md), [batches](BATCH_PROCESSING.md) and [measurements](OCR_BENCHMARKS.md).

## Workflow

Import a document and finish its geometry and enhancement edits. Select **Text**, choose languages and layout, then recognize the current page, selected pages or the whole document. Switch pages to inspect other results. Compare the transcription with the source. Select a token to locate its region, or click a box to find the token. Zoom and scroll use a shared coordinate system. The dashed amber boxes and warning symbols mark scores below 65. Low confidence is a review cue. High scores do not guarantee accuracy.

The transcript supports native selection, clipboard copy and automatic paragraph direction. The UI uses Unicode bidirectional rendering and isolates individual tokens. It never reverses Arabic. Recognition can misread numbers, diacritics, punctuation and names. Confirm important values independently. Plain text loses layout. TXT uses UTF-8 and page breaks. JSON includes raw and normalized text and structured regions. TSV lists words and boxes or a page text row for native extraction. Spreadsheet-like prefixes are escaped in TSV only. The original transcription remains in JSON and TXT.

## Implementation

* `ocr/provider.py` defines a Python Protocol for availability, language discovery, version, orientation and recognition. Tesseract uses argument arrays, isolated temporary files, one OpenMP thread, validated settings and a configurable 1–180 second timeout per recognition call. The default is 60 seconds. OSD is a separate optional call. Cancellation occurs at safe page boundaries. No raw stderr or text enters application logs.
* The default OCR target is 300 DPI. The range is 70–600. Original, grayscale, autocontrast and median filtering operate on a separate recognition buffer. Raster input is capped at available image detail. The provider supports OEM 1 and 3. Layout numbers are 3 automatic, 4 column, 6 text block or receipt, 7 line, 11 sparse and 12 sparse with orientation. Choose explicit languages for mixed scripts. There is no automated English versus French classifier. Low evidence keeps the selected set. OSD may suggest a clockwise rotation, which the user applies in Orientation before recognizing again.
* `ocr/document.py` reads a validated final layout. Native text is extracted through PDFium. Imported digital text is indexed on import. Mixed and uncertain native pages retain their objects. Raster replacement requires the existing editor opt-in and applicable loss approvals. Uniform blank pages and protected photos are skipped unless photos are explicitly included. OCR cannot recover detail absent from the scan.
* TSV region paths identify block, paragraph, line and word numbers. Boxes are [left, top, right, bottom] pixel edges measured from the top left of the OCR input. The response includes input size, PDF dimensions, placement, scale, duration, settings, version, source reference, warnings and mean word score. Native extraction supplies page text without synthetic confidences or invented boxes. OSD fields are reported as returned by Tesseract.
* Each page has one current cached result and text-only layer. Recognition reuses matching source, settings, page, geometry, render fingerprint, model metadata and provider version. The worker verifies both page revision and latest request token before publishing. Repeating recognition still prepares and checks the PDF. Searchable export can reuse this cache. Export-only recognition does not update the editable library index.
* OCR limits include the existing decoded-pixel budgets, 20,000 words per page, 500,000 native characters and 8 MiB per provider artifact. Dense pages can exceed them. Page recognition requires a valid Phase 4 layout. Unsupported permissions, interactive features and signatures may block this route.

## Examples

From a synced checkout with the language packs installed, substitute your file names. Output paths must be new.

```sh
uv run --locked cam-scanner ocr input.pdf --languages eng+ara+fra
uv run --locked cam-scanner ocr input.jpg --languages ara --output text.txt
uv run --locked cam-scanner ocr input.jpg --languages fra --output regions.json
uv run --locked cam-scanner scan input.jpg --preset magic_color --ocr --languages eng --psm 6 --output searchable.pdf
uv run --locked cam-scanner batch input-folder --output-dir processed --profile searchable_office
uv run --locked cam-scanner batch first.pdf second.png --combine --ocr --output combined.pdf
uv run --locked cam-scanner search "invoice"
```

The search command reads an initialized SmartScan store. File-oriented CLI operations do not import into that library. The CLI stages outputs beside the destination and uses a hard link to publish without overwriting existing files. Use a filesystem that supports hard links.
