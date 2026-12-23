# Release checks

The audit began on e05acaa with 214 Python, 10 frontend and 16 Chromium tests passing. The production build started locally against an isolated library. Before changes the CLI duplicated preset lists, the boundary detector missed pale paper, and hard shadows remained uneven. The new modes share a single preset type. The previous quality gate mistook a removed hard shadow for lost ink, so the paper routes now measure strokes separately from edges.

Final Linux checks passed 226 Python tests, 10 frontend tests and 25 real Chromium scenarios. Ruff checks, ESLint and the TypeScript production build passed. Pytest reported one Starlette TestClient deprecation warning. The CLI regression suite caught an empty preset list during development. Both command parsers now read the Literal values from the Python 3.12 type alias.

## Visual and workflow review

Playwright exercised first launch, upload, Auto Scan, manual corners, undo and edits, page comparison, export, recognition, search, error recovery and reopening after restart. The complex-background crop initially offered only the full image when multiple candidates existed. Review now offers individually selectable padded proposals. The final capture showed the four corner marks inside the chosen boundary. The official preset now measures preservation even when its tone adjustments were unnecessary.

| Screenshot | Check |
|---|---|
| [Optical Scan and comparison](screenshots/vision-shadow.png) | Reduced shadow, visible remaining diagonal, adjustments and quality readings |
| [Clutter](screenshots/vision-desk.png) and [pale paper](screenshots/vision-boundary.png) | Check each proposed boundary before export |
| [Official](screenshots/vision-official.png) | Watermark, stamp, signature and bottom line |
| [Receipt](screenshots/vision-receipt.png) | Tall page and bottom total |
| [Book](screenshots/vision-book.png) | Gutter lightening, curved text still visible, model fallback |
| [Photo](screenshots/vision-portrait.png) | Paper operations disabled |
| [Batch progress](screenshots/batch-progress.png) and [resume](screenshots/vision-batch.png) | Cancellation and retry completed six files |

[Input and output images](samples/vision) were also visually reviewed. Searchable export was independently reopened and checked with Poppler. Batch tests additionally verified missing-source recovery and ZIP contents. No critical content loss was observed in these samples. This is a developer review with generated inputs. Independent user acceptance, Windows, macOS and GitHub-hosted CI remain unverified.
