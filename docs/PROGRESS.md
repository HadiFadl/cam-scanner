# Progress

Phase 1 implemented on phase-1-ingestion. JPEG, PNG and PDF ingestion, EXIF normalization, input budgets, previews, thumbnails and the CLI are available.

Verified in a clean Python 3.12.14 environment using the locked dependencies. All 21 synthetic tests passed. Ruff lint and formatting checks passed. The GitHub Actions workflow has not run remotely.

Phase 2 has not started. Next implement boundary detection with confidence and unchanged fallback. See ARCHITECTURE.md for current limits.
