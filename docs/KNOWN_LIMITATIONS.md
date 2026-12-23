# Phase 7 limits

- Physical scan pairs, real portraits, worn paper, handwriting, large photo batches and actual bound books still need independently licensed validation. No optical scanner equivalence claim.
- Textured and pale boundaries often need manual confirmation. One page per crop. No automatic extraction of multiple sheets.
- Book Scan cannot flatten curled lines. The curvature heuristic needs several long ink runs. No approved neural weights, GPU execution, model management or successful inference benchmark.
- The diagonal hard-shadow edge can remain visible. Exact source color retention also preserves some shade. Two of 75 synthetic shadow variants reverted. Preview and full resolution can make different decisions. Verify faint marks against the original.
- Mixed-language diacritics and column extraction order remain imperfect. Tesseract is the only scanner OCR provider. No generative repair or alternate provider benchmark.
- Some previews exceed 500 ms. Local processing has cooperative cancellation and no full process sandbox. Review [security](SECURITY.md) and [licenses](DEPENDENCY_LICENSES.md) before packaging.

## Phase 8 desktop candidate

The unsigned desktop candidate lacks clean Windows 11 validation, tested offline upgrades and macOS certification. No separate model importer is shipped. Browser-only preferences may reset. See [test scope](OFFLINE_TEST_REPORT.md).
