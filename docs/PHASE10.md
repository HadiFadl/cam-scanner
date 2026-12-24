# Phase 10 automatic scanning

## Import and export

Auto Enhance is enabled for new web imports. PDFium identifies pages consisting
of one image object. Text, vector, form and annotated pages stay native.
Complex catalogs are kept out of automatic editing. Embedded text over a scan
is left in place. The original source remains available through Restore
original. Rotation expands the canvas and PDF export fits it to the original
paper without stretching. A plain Fit destination is discarded on export.
Other open actions are blocked. Digitally signed files should be kept intact.

New desktop profiles enable Auto Scan, deskew and the auto preset on eligible
image and scanned PDF imports. Existing preferences are retained. Auto Scan in
the editor enables all three for the selected page. These changes do not update
installed RC3 binaries.

## Evidence and limits

Run npm test in web for 200 deterministic synthetic tilt patterns with varied
angles, pitches, contrast and gradients. Initial median absolute residual
was 0.01°, 95th percentile 0.03°, maximum 0.17°, with 0/40 straight inputs
rotated. These numbers measure the angle estimator on patterns, not document
detection or production accuracy. The browser integration test imports a scan
and a digital neighbor together, checks the corrected angle and paper dimensions,
and verifies retention of a native font. Private regression documents are
excluded from the repository and CI.

FairScan's model repository declares GPLv3. Its dataset declares CC BY-NC-SA
4.0. Neither is shipped, used for training or licensed here. A representative
real-world benchmark and physical-device validation remain open.

Auto Enhance uses optical normalization and keeps saturated color pixels.
Black & White has a separate local mean and variance threshold with bounded
rolling rows. Use View original for comparison. Fine rotation is adjustable in
0.1° steps. The camera requests video only on demand. Three stable boundary
observations and center detail are needed for automatic capture. Next page
rearms the shutter. Device camera and file import remain available on denial.

Dense scans can use the already approved local Tesseract orientation pack.
Low confidence retains the current turn. Browser quarter turns can also use
evidence from column gutters. Desktop orientation runs during eligible imports
only. Physical camera behavior, extremely curved pages, significant glare,
handwriting and cross-page color calibration require further validation.

## Isolated segmentation evaluation

The FairScan v1.2.0 TFLite asset was verified against the publisher's SHA-256
96e14d7e610dd0c27b768b228fbc553b4ec119ebe68f3a3594029a25400691d2.
It was evaluated separately with LiteRT 2.5.0 and two CPU threads. No FairScan
code, data or model is part of SmartScan. Use of the model in distribution is
outside the scope of this evaluation.

The input set was 200 synthetic images from benchmarks.scenes.scene with the
default width, seeds 0–199. Each group used 50 consecutive seeds. The model
received a 256 × 256 RGB bilinear resize and channel normalization. Pixel scores
above 0.5 were compared to the known page polygon on the same grid. For desktop,
a page counted as a successful automatic crop only if the engine accepted it
without review and the resulting polygon achieved at least 0.95 intersection
over union. These are separate metrics for masks and crop decisions.

| Background | Median model mask IoU | Masks ≥ 0.95 | Desktop automatic crops ≥ 0.95 | Desktop review |
| --- | ---: | ---: | ---: | ---: |
| Dark 52 | 0.992 | 50 | 50 | 0 |
| Gray 175 | 0.992 | 50 | 50 | 0 |
| Pale 230 | 0.990 | 50 | 0 | 50 |
| Random texture | 0.989 | 50 | 0 | 50 |

A pure white control produced a 4.85% foreground mask. Do not accept a mask
without validating its shape, content and boundaries. All 200 cases used a
single page template. Real capture evaluation and license review remain
necessary before selecting a model. No private images were used with the model.

## Evaluating local camera captures

Save a JSON manifest outside the repository. Each entry names an image relative
to the manifest and assigns a condition such as clear light or pale background.
Mark the four corners in top-left, top-right, bottom-right, bottom-left order
using coordinates from 0 to 1 after EXIF orientation. Use null for controls
where the app should leave the full image. For example:

```json
[
  {
    "image": "angled-page.jpg",
    "group": "angled paper",
    "corners": [[0.15, 0.1], [0.84, 0.12], [0.87, 0.91], [0.13, 0.88]]
  },
  {"image": "empty-desk.jpg", "group": "no document", "corners": null}
]
```

Run `uv run --locked python -m benchmarks.capture_review /path/to/cases.json`.
The report aggregates counts, overlap and timing by group. Inspect any
unexpected crops and compare the original and output at export resolution.
Keep capture photos and annotations local unless their owner authorizes
sharing. Reserve separate captures for acceptance after tuning the detector.
