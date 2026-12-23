# Cam Scanner

Local, CPU-only JPEG, PNG and PDF ingestion. Phase 1 produces previews for review. Keep your source files for full-resolution work and searchable PDF content.

## Quick start

Install [uv](https://docs.astral.sh/uv/getting-started/installation/) and run from the checkout root. uv can provision Python 3.12. On Cloud machines with a read-only home cache, first run `export UV_CACHE_DIR=/workspace/.uv-cache`.

```sh
uv sync --locked --python 3.12
uv run --locked cam-scanner --help
uv run --locked cam-scanner photo.jpg previews
uv run --locked cam-scanner --dpi 120 document.pdf pdf-previews
```

Substitute a real local file. Each invocation needs a fresh output directory name under an existing writable parent. Page numbering starts at 1. Expect `page-0001-preview.png` and `page-0001-thumbnail.png` per page. The command prints a JSON page count on success. Processing failures return 1 with a JSON diagnostic on stderr. Argument parsing errors return 2.

## Checks

```sh
uv run --locked pytest -q
uv run --locked ruff check
uv run --locked ruff format --check
```

See [architecture and limits](docs/ARCHITECTURE.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md), [progress](docs/PROGRESS.md) and [roadmap](docs/ROADMAP.md).

## Scan documents

Use a fresh output directory per invocation. Any scan option enables full-resolution processing. Without scan options the original preview workflow is unchanged.

```sh
uv run --locked cam-scanner photo.jpg corrected --auto-crop
uv run --locked cam-scanner pages.pdf corrected-pages --auto-crop --deskew --dpi 144
uv run --locked cam-scanner photo.jpg investigation --scan --debug --accept .90 --review .65
uv run --locked cam-scanner portrait.jpg protected --document-type portrait
uv run --locked cam-scanner flat.png rotated --document-type scan --rotation 90 --deskew
uv run --locked cam-scanner photo.jpg manual --normalized --corners .1 .1 .9 .12 .95 .92 .08 .9
uv run --locked cam-scanner photo.jpg pixels --corners 50 20 400 35 420 560 35 540
uv run --locked python -m benchmarks.run
```

Scan mode writes `page-0001.png` and `page-0001.json` for each page. Check the stdout `review` list and each report before accepting crops. A failed detection or review saves the original normalized raster. A processing error aborts the job. Keep the original PDF for text and vectors. Debug mode also writes sensitive intermediate PNGs for executed stages into the same directory. Leave it off unless needed.

- `--scan` enables default automatic cropping. Use `--no-auto-crop` to disable it, or specify four perimeter corners to bypass detection. Coordinates apply after EXIF handling or PDF rendering, to every page. Use separate runs for different manual crops.
- `--document-type` accepts auto, document, scan (already flat), print (printed photo), portrait or unknown. Use portrait to force protection. Auto uses visual evidence only. For a known flat page choose scan to request rotation independently of boundary detection.
- `--rotation` accepts clockwise 0, 90, 180, 270 or auto (warn and skip). `--deskew` requests small corrections on documents and scans.
- Tune area fractions with `--min-area` and `--max-area`, automatic padding with `--margin` and target width divided by height with `--aspect`. Manual crops are exact. See [architecture](docs/ARCHITECTURE.md) for thresholds and backend settings.
