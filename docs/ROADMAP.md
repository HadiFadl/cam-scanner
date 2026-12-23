# Roadmap

1. Foundation and input ingestion — implemented.
2. Document boundaries, perspective correction, orientation and deskew — implemented with manual reading orientation.
3. Illumination, color-safe enhancement, portrait handling and conservative whitespace trimming — implemented with heuristic validation.
4. PDF preservation and configurable export — implemented with pypdf, PDFium and Pillow.
5. FastAPI, SQLite and React/TypeScript editor — implemented with SVG, CSS and bounded local workers. See PROGRESS.md for verification and limitations.
6. Local Tesseract OCR, searchable PDFs, FTS5 and persistent batch jobs — implemented. See OCR_BENCHMARKS.md for evidence and limitations.
7. Quality benchmarks, security hardening and optimization.
8. Packaging, dependency license review and Docker deployment.

## Phase 8 readiness

The Phase 7 branch is ready for review. Before installer distribution validate real scanner pairs and physical books, address multilingual reading order, isolate native parsers, bound disk and worker memory, resolve binary license notices and run clean Windows and macOS installs with signed packages and rollback checks.

## Phase 8 desktop candidate

Complete clean Windows 11 testing and upgrade recovery first. Review native licenses, signing and platform support before offering additional operating systems.
