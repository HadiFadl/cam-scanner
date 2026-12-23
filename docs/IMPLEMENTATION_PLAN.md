# Implementation plan

1. Establish the Python 3.12 package, locked development environment and CI. Verify a clean sync and installed console entry point.
2. Validate bounded inputs and normalize images. Check EXIF direction, alpha, grayscale, color and original bytes with generated fixtures.
3. Render PDFs sequentially. Test page order, dimensions, independent buffers, budget rejection and cleanup after sink errors.
4. Stage proportional previews and thumbnails. Exercise the CLI in subprocesses against good, malformed and conflicting inputs.
5. Gate Phase 2 on passing local checks. Begin with a pure boundary detector returning candidate corners and confidence. Measure corner error and false crops on synthetic scenes before introducing transforms. Ambiguous cases must retain the full image.
