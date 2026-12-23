# Reproducible validation inputs

[Manifest and paired values](measurements/vision.csv) covers 520 synthetic cases with 508 distinct hashes. The dataset comprises 100 ordinary projections, 75 stronger perspectives, 50 noisy backgrounds, 20 low-contrast sheets, 75 shadow variations, 40 official sheets, 40 receipts, 30 synthetic face illustrations, 30 curved pages and 30 digital plus 30 mixed PDF pages. A repeated layout with brightness variations is not independent real-world evidence.

benchmarks/vision.py defines seeds. Scene seeds add 1000 to the recorded index. SHA-256 hashes cover raw RGB bytes or decoded PDF page content streams. Timings and platform-dependent font rendering can vary. The CSV records elapsed milliseconds, automatic crop indicator, IoU, normalized mean corner distance, connected red marker count and preservation diagnostics where applicable. Empty cells are unmeasured.

Development, validation and test labels use index modulo three. The algorithm was developed with the existing Phase 3 sheet and small probes. Variants share templates and some repeated pixels, so no statistically independent held-out accuracy is claimed. Additional language fixtures use benchmarks.recognition. No private photos, dedicated real handwriting collection, actual portrait set or physical scanner pairs were available.

Keep private real inputs and registered scanner pairs outside the checkout. Split them by physical document and capture session before tuning, record rights and checksums, and keep the held-out set inaccessible until final validation. Store a reference and corresponding photograph together. See the [pair protocol](BENCHMARKS.md#physical-comparison-protocol).
