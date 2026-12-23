# Roadmap

1. Foundation and input ingestion — implemented.
2. Document boundaries, perspective correction, orientation and deskew — implemented with manual reading orientation.
3. Illumination, color-safe enhancement, portrait handling and conservative whitespace trimming — implemented with heuristic validation.
4. PDF preservation and configurable export — implemented with pypdf, PDFium and Pillow.
5. FastAPI, SQLite and React/TypeScript editor — implemented with SVG, CSS and bounded local workers. See PROGRESS.md for verification and limitations.
6. Local Tesseract OCR, searchable PDFs, FTS5 and persistent batch jobs — implemented. See OCR_BENCHMARKS.md for evidence and limitations.
7. Quality benchmarks, security hardening and optimization.
8. Packaging, dependency license review and Docker deployment.
