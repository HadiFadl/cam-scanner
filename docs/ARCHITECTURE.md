# Ingestion architecture

The CLI owns argument handling, JSON diagnostics and storage. The engine accepts a regular file path, a synchronous PageSink and frozen Pydantic Settings. It reads at most the byte budget plus one sentinel byte into a snapshot, so both validation and decoding see the same bytes. Content selects the decoder independently of the extension.

Pillow checks dimensions before loading, verifies PNG integrity, applies EXIF orientation, composites transparency onto white and normalizes to eight-bit RGB. PDFium renders in page order at DPI / 72 scale. A process lock serializes PDF work including sink calls because PDFium is not thread-safe. Bitmap data is copied before native resources close. Sinks receive owned images one at a time and should avoid retaining a whole document or waiting for other PDF workers.

| Setting | Default |
| --- | --- |
| Source bytes | 50 MiB |
| Pages | 100 |
| Pixels per page | 25 million |
| Pixels per input | 250 million |
| PDF resolution | 144 DPI, configurable from 36 to 600 |
| Preview and thumbnail longest edges | 1600 and 256 pixels, no enlargement |

The engine rejects over-budget pages before rasterization. Earlier sink calls can succeed before a later failure. The CLI stages PNGs in a temporary directory until decoding succeeds and creates the destination exclusively. A filesystem failure during final moves can leave partial output. Use a trusted local output parent with adequate disk space.

## Limitations

- Static JPEG and PNG only. No animation, RAW, TIFF, password entry or PDF headers with leading junk. Decoders may recover damaged files. This is not strict format conformance validation.
- Limits constrain source and raster sizes, not native parser memory, execution time or disk use. Use trusted local inputs until process isolation and timeouts are available.
- RGB conversion does not perform ICC color management. Derivatives can lose precision, may retain metadata and are unsuitable for redaction. Raster PDF previews omit selectable text and vector structure. The original PDF remains intact.
- No geometry changes beyond EXIF, enhancement, portrait analysis, export pipeline, OCR, database, web service or external AI. Pillow and PDFium cover current needs without adding the later processing or UI stack. Review dependency and bundled native component licenses before distribution.
