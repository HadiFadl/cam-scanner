# Development instructions

Use the existing checkout on a development branch. Cloud tasks are isolated. Do not create a worktree unless requested. Keep Python 3.12 compatibility. Follow README setup and run all three checks before reporting results. Update uv.lock with intentional dependency changes and record verified milestones in docs/PROGRESS.md.

Keep engine code independent of presentation, persistence and networking. Use typed interfaces and validated immutable settings. Treat sources as read-only. Bound input bytes, pages and pixels before expensive work. Never log document content or commit private examples. Use synthetic fixtures and test failure paths.

Keep inference local and CPU-compatible. Never synthesize missing content. Preserve color, text and vector originals. Future crop decisions require confidence, a safe unchanged fallback and manual review. Separate portrait and document policies. Implement only the requested phase and document tradeoffs and license review needs.

For web changes, use Node 24 in frontend, run npm ci, npm run lint, npm test, npm run build and npm run e2e. Install Playwright Chromium or set CHROME_PATH. Build before browser tests so the backend serves current assets. Use isolated SMARTSCAN_DATA for experiments. Never bind a real library to a public interface.

For recognition work, verify Tesseract availability and eng, ara, fra and osd before claiming coverage. Do not download models without explicit authorization. Keep raw, normalized and rendered text separate. Never reverse Arabic manually. Use real recognition and synthetic fixtures for acceptance tests. Check word alignment, digital preservation, deletion, cache invalidation and recovery after interruptions. Keep OCR artifacts and search terms out of logs.

For Phase 7 changes run tests/test_vision.py alongside the existing suite. Keep uncertain boundaries review-only. Compare retained color and ink on aligned fixtures. Do not enable vision weights without provenance, redistribution review, pinned checksums and representative evidence. See docs/QUALITY_ASSURANCE.md and docs/DEVELOPMENT.md.

## Phase 8 desktop candidate

Use docs/PACKAGING.md with a clean packaging environment. Run node --test desktop/backup.test.cjs and exercise extracted artifacts with synthetic data. Follow docs/INSTALLER_TESTING.md before any offline certification. Never commit binaries, signing keys or user data.
