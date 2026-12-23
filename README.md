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
