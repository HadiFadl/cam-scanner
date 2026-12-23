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

## Page scanning

The CLI feeds each Phase 1 RGB page to `scanner.scan(image, Options(...), corners=..., normalized=False)`. This returns a Pillow image and a Pydantic Report with settings, candidates, risks, applied transforms, duration in milliseconds and diagnostics. Use `report.model_dump_json()`. Check errors before using output. Errors return the input and may include intermediate diagnostics. The CLI discards staged output on processing errors. Debug callbacks are opt-in and receive RGB or grayscale arrays only during processing.

### Detection and routing

1. Downsample without enlarging to detection_edge 1600 (128–2400). Map between pixel-center endpoints using (target length − 1) / (source length − 1). Apply grayscale, 5×5 Gaussian blur, Canny (40/120) and adaptive Gaussian threshold (31, offset 5). Close both with a 5×5 kernel. Evaluate both paths including soft gradients for the adaptive path.
2. Inspect up to 64 largest contours per path. Approximate at 1.8% perimeter. Keep convex quads covering min_area 0.06 through max_area 0.98. Collapse duplicates above 0.90 IoU in descending score order.
3. Score with a normalized weighted mean. Defaults are area 25% (square root of area fraction divided by 0.45, capped at one), edge 25% (120 samples per side within a three-pixel neighborhood), geometry 20% (one minus mean absolute adjacent unit-vector dot product), content 20% (sparse dark components on light paper, saturating at four long lines or 24 glyph-like shapes), aspect 10% (full credit through 8:1 in either direction). Set Options.weights with Factors and adjust canny_low and canny_high in Python. These are provisional heuristics without probability calibration.
4. Below review 0.60 or absent boundary, retain the page and flag failure for requested automatic crops. From review to accept 0.85 request review. Higher scores still require document evidence, completed edges, background separation, a safe margin and no competing plausible candidate. A second outer band guards against printed interior frames. The selected boundary expands radially by twice margin (default 0.005), about half a percent of page width on each side.
5. Auto infers document or flat scan from ink and bright paper evidence, otherwise unknown. A bright, uniform perimeter with text and no candidate can indicate a flat scan. Portrait and print are explicit routes because semantics are unreliable. Portrait and explicit unknown block geometry even with corners. Print allows conservative or manual perspective correction and skips deskew. Flat scans bypass automatic cropping. Use manual corners for ambiguous documents. Uncertain automatic crops skip subsequent transforms.

### Geometry and orientation

Coordinates are (x,y) in the EXIF-corrected or rendered input, origin top left, increasing right and down. Sizes are (width,height). Normalized 0 and 1 map to the first and last pixel centers. Supply four points around the perimeter in either winding starting anywhere. Crossings, duplicates, nonfinite or out-of-range values, edges below five pixels, areas below 64 square pixels and near-collinear angles are invalid. Normalize clockwise and start at the rightward edge closest to horizontal for geometric TL, TR, BR, BL. Near diamonds may have ambiguous tops. Geometry cannot establish reading direction.

OpenCV computes a homography to the maximum opposing edge lengths plus one pixel, optionally expanding one dimension for an explicit aspect. Check reprojection, conditioning, dimensions below 32767 and max_output_pixels (default 25 million) before warping. Original-resolution interpolation defaults to linear with cubic and nearest options. The CLI also caps cumulative final output at 250 million pixels. Debug derivatives require extra disk.

Forward 3×3 matrices map column vectors from each stage to the next. Compose deskew × orientation × perspective and divide by the homogeneous coordinate. Omitted stages are identity. Each inverse maps back one stage. Explicit orientation is clockwise. Automatic reading orientation warns and skips pending OCR. Deskew estimates near-horizontal screen slope using probabilistic Hough lines, median and inliers within 0.8°. Confidence combines inlier fraction and distinct row coverage up to five rows. Apply the estimated angle counterclockwise only at confidence ≥ skew_confidence 0.65 and magnitude 0.12° through max_skew 8°. Expand the canvas with white fill to avoid clipping.

### Limitations and licensing

Light rectangular objects can fool the detector. Dim paper, glare, clutter, cut-off corners, tightly spaced pages and photo-heavy sheets may require manual review. Weak text baselines can prevent deskew and parallel graphics can mislead it. Keep source files and review margins. Phase 2 performs no semantic OCR or PDF rewriting. Optional postprocessing follows below.

Reviewed installed wheel notices for NumPy 2.5.5 (BSD-3-Clause plus bundled library notices) and opencv-python-headless 4.14.0.94 (MIT packaging, Apache-2.0 OpenCV, bundled third-party components including FFmpeg). Retain notices and verify platform-specific binary redistribution obligations including copyleft components before packaging.

## Phase 3 enhancement

The scanner invokes enhancement after deskew and before PNG storage. Pass `Options(enhancement=Enhancement(preset="auto"))` using Enhancement from cam_scanner.presets. None bypasses the stage. The report retains requested options, effective options, timings in milliseconds, attempted and skipped operations, pre/post metrics, validation indicators and reversals. No new dependencies or network services are required.

### Policy and controls

Preset defaults apply first, explicit values next, then safety gates. Strengths range from 0 to 1. Zero disables that operation. Original disables photometry even if a tone control is supplied. Phase 2 review blocks enhancement. Explicit portrait and print routes select photographic processing or Original. Photo with automatic type bypasses automatic geometry. A manual quadrilateral is still available for printed photographs. Dark, highly colored, graphic-heavy or tiny pages bypass paper-specific operations. Portrait and print disable all internal trimming.

- Shadow strength defaults to 0.65 when estimated shadow exceeds 0.035. Whitening defaults to 0.16 or 0.38 for Magic Color. White balance uses 0.35 for detected casts. CLI --no-remove-shadows wins over shadow strength.
- Brightness adds a fraction of 255 from −1 to 1. Contrast ranges from −0.9 to 1, typically 0.08 or 0.20 for documents. Gamma ranges from 0.2 to 5 with neutral 1. Percentile stretch and CLAHE are blended strengths. Magic Color defaults to 0.12 CLAHE. Photo uses 0.05 contrast and lifts dark exposures mildly.
- Denoise defaults to 0.10 for detected noise. Sharpening defaults to 0.15 unless detail is very weak. Sharpening cannot restore missing information. Preserve colors defaults on. Use --no-preserve-colors to let colored regions follow document luminance adjustments.
- Threshold choices are mean (default), gaussian, otsu and sauvola. Windows are odd 3–255, default around 4.5% of the short edge bounded to 15–151. Offset ranges from −64 to 64, default 7 for adaptive mean/Gaussian and neutral at 7 for Otsu/Sauvola. Sauvola k is 0–1 and R is 1–255, defaults 0.2 and 128.

### Algorithms and safeguards

Quality analysis samples up to 800 pixels on the long edge. Brightness and contrast are luminance mean and SD. The smoothed closing field supplies background level, uniformity (1 − SD/255) and relative 95th to 5th percentile spread for shadow severity. Other indicators use channel spread on neutral paper, Laplacian variance and median absolute response, extreme pixel fractions, local ink deficit and chroma coverage. Ink and graphics fractions approximate content density. They do not classify semantic objects.

Closing suppresses small ink strokes. Gaussian smoothing reduces discontinuities before bounded multiplicative correction with a denominator floor of 64. Capped gains and feathered paper lift limit brightening. White balance uses bounded shifts from unmasked neutral pixels instead of assuming the whole frame is gray. Bilateral smoothing trades speed for edge preservation. A luminance lookup applies optional percentile stretch, gamma, contrast and brightness, followed by optional CLAHE and thresholded unsharp detail limited to 20 levels before scaling. Color output adds the luminance difference back to RGB. Document pixels with channel spread above 20 retain source color by default, so a shadow on a stamp can remain. Monochrome modes explicitly discard chroma.

The aligned quality check precedes trimming. It measures local foreground retention, edge matches within one sampled pixel, clipping on content, contrast and noise changes, detail amplification, field variation and color drift. Binary checks use separate limits, exclude pale highlight color fill from dark-ink scoring and check excessive black coverage. Validation failure restores the geometry result, requests review and skips trimming. Attempted operations and preservation scores describe the rejected candidate. Final metrics describe returned pixels. Backend quality_validation defaults true. No heuristic guarantees preservation of every mark.

### Internal margins

Trimming uses the unenhanced corrected RGB page. Full-resolution morphological differences, local gradients, chroma and Canny edges form a dilated protection mask. Its outer bounds include disconnected regions. Padding defaults to 3% per side and automatic cuts stop at 25% per side. Padding and maximum trim accept 0–0.45. Manual bounds supersede padding and automatic caps. Both paths require sufficient mask density and pixel count, confidence ≥0.8 by default, no discarded mask pixels and retained sides of at least 64 pixels by default. Empty and uncertain pages remain whole. Coordinates use half-open corrected pixels. Cumulative matrices left-multiply the Phase 2 chain by translation (−left, −top). No internal gaps move.

The 25 MP limit still applies. Sauvola uses additional full-resolution float buffers. Noise, borders and abrupt shadows can prevent trimming. Broad low-contrast graphics can resemble paper or lighting. Very faint marks may evade detection. Keep originals, inspect outputs and avoid automatic trimming for sensitive forms.
