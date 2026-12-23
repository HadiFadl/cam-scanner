# Implementation plan

1. Establish the Python 3.12 package, locked development environment and CI. Verify a clean sync and installed console entry point.
2. Validate bounded inputs and normalize images. Check EXIF direction, alpha, grayscale, color and original bytes with generated fixtures.
3. Render PDFs sequentially. Test page order, dimensions, independent buffers, budget rejection and cleanup after sink errors.
4. Stage proportional previews and thumbnails. Exercise the CLI in subprocesses against good, malformed and conflicting inputs.
5. Gate Phase 2 on passing local checks. Begin with a pure boundary detector returning candidate corners and confidence. Measure corner error and false crops on synthetic scenes before introducing transforms. Ambiguous cases must retain the full image.

## Phase 2 verification and follow-up

Reuse the synchronous page sink for opt-in scanning. Validate candidate scoring and ordering against synthetic coordinates, then exercise manual and automatic transforms, clipping safeguards, metadata and CLI staging. Run the benchmark separately from CI timing checks. Results are in PROGRESS.md.

Before tuning automatic thresholds, evaluate a consented, diverse local dataset with labeled corners, portraits, receipts, difficult lighting and near-edge content. Track review rate alongside false crops. Prioritize reversible illumination normalization and color preservation in Phase 3. Gate any later whitespace trimming on explicit evidence and protected-content tests.
