# Phase 7 processing

The CLI, editor preview, individual exports and batches share the frozen Enhancement settings and scan pipeline. Native PDF edits continue through the PDF page plan. Choosing a raster preset does not authorize replacing a digital page or a hidden OCR layer.

## Geometry

Auto Scan ranks Canny and adaptive-threshold contours using edge support, area, angles, text evidence and aspect. A new fallback examines the border median and 90th percentile on the bounded detection image when both paths return no candidates. With a bright interior and a gap above seven gray levels, a midpoint threshold and morphological close recover pale boundaries. Only convex four-corner proposals with document evidence qualify. A risk flag always blocks automatic acceptance on this path.

Crop shows up to four plausible boundaries during review. A single suggestion initializes the handles. Multiple candidates require selection. The proposal includes 1.5% padding per side and is clipped to the source. Check all corners, especially on cluttered surfaces or multiple documents. Scores rank candidates and are not probabilities. A manually accepted crop and the original full image remain distinct.

## Enhancement

Optical Scan is a post-geometry preset. Use Auto Scan for a camera page and enable Auto deskew as needed. The original geometry remains the default for flat scans. Analysis uses a sample up to 800 pixels. Paper coverage, background, cast, graphics and ink gate enhancement. Low-confidence paper or a blank page keeps the input tones and records a review warning. No page is discarded.

A closed luminance field estimates smooth paper illumination. At abrupt transitions the second, smaller closing replaces the blurred estimate when they differ by at least four levels. This reduces halos at shadow edges. A variation above 0.035 enables bounded gain with default strength 0.86. Whitening is feathered outside the protection mask. Sharpening is modest and disabled for severe blur. Chroma of 12 or more restores the original RGB triplet before validation. This preserves the captured shade of a pen even under a shadow.

| Selection | Policy |
|---|---|
| Official Document | Moderate gain, no default whitening or sharpening, restore original content mask, full margins |
| Book Scan | Keep full margins and page proportions. Estimate curvature from the median center deviation of at least three horizontal ink runs. Warn above 0.5% of page height. No nonlinear warp |
| Receipt Scan | No default denoising or margin trimming. Preserve narrow proportions and footer |
| High Contrast Text | Increase contrast in color. Binary conversion remains separate |
| Photo Enhance | Existing Natural Photo route. No automatic crop, deskew, paper whitening or margin trimming |

The five new paper modes force color protection and validation. The local ink test separates one-sided illumination transitions from narrow strokes. Independent Canny retention still checks edges. Below 98.5% detected ink retention or 96% edge retention, or on existing quality risks, the engine restores the aligned enhancement input and skips trimming. These sample metrics cannot prove that every mark survived. Compare with the source at high zoom before export. A fallback's preservation metrics describe the rejected candidate.

See [results](BENCHMARKS.md), [test protocol](QUALITY_ASSURANCE.md) and [optional models](AI_MODELS.md).
