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
real-world benchmark, reading orientation and real-device validation remain open.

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
