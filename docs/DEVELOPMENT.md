# Development and local build

Use Python 3.12 via uv and Node.js 24 with npm. From the checkout root on Linux or macOS run these commands.

```sh
uv sync --locked --python 3.12
cd frontend
npm ci
npm run build
cd ..
uv run --locked uvicorn cam_scanner.web.app:app --host 127.0.0.1 --port 8000 --no-access-log
```

Open http://127.0.0.1:8000/. FastAPI mounts frontend/dist if present at startup. Rebuild after frontend changes. The [launch scripts](../scripts) combine these steps. For a development server use the same backend command with `--reload` and run the following in a second terminal from the checkout root.

```sh
cd frontend
npm run dev
```

Open http://127.0.0.1:5173/. Vite proxies /api to port 8000. Keep both servers on loopback. Avoid reloading Python while work is running. Use one backend per data directory.

| Environment variable | Default | Meaning |
|---|---|---|
| SMARTSCAN_DATA | data | Dedicated private directory relative to launch directory or absolute path |
| SMARTSCAN_STORAGE_MB | 4096 | Soft storage ceiling in MiB |
| SMARTSCAN_NAME | SmartScan | Browser title and library brand |
| CHROME_PATH | unset | Optional local Chromium executable for tests |
| CAPTURE | unset | Set to 1 to update synthetic screenshots during browser tests |

## Local checks

```sh
uv run --locked ruff check
uv run --locked ruff format --check
uv run --locked pytest -q
cd frontend
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e
```

The Linux browser suite launches the checkout's .venv/bin/python on 127.0.0.1 port 8127, creates temporary synthetic inputs, restarts the backend, downloads outputs and removes the test store. Leave this port free. If Chromium is already installed, skip the browser download and use `CHROME_PATH=/usr/bin/chromium CAPTURE=1 npm run e2e`. CI installs Chromium with OS dependencies. The final scenario measures a 100-page digital PDF. See [Progress](PROGRESS.md) for reference results.

## Dependency review

Installed metadata lists FastAPI and React/React DOM as MIT, Uvicorn and development httpx as BSD-3-Clause, python-multipart as Apache-2.0, Lucide React as ISC and Inter as OFL-1.1. Inter assets are bundled locally. Review license texts, attribution, transitive packages, binaries and existing PDFium codecs before commercial redistribution. Lockfiles cover Python and Node. Browser installation is separate.

## Recognition checks

Install [the native OCR and test dependencies](OCR_LANGUAGES.md) before the Python and browser suites. The tests use DejaVu Sans with Arabic shaping, Poppler pdftotext and actual model files. CI installs them explicitly. Missing packs invalidate the corresponding coverage. This Cloud checkout uses the following shell configuration.

```sh
export UV_CACHE_DIR=/workspace/.uv-cache
export TESSDATA_PREFIX=/workspace/tessdata
export CHROME_PATH=/usr/bin/chromium
uv run --locked cam-scanner ocr-languages
uv run --locked pytest -q
cd frontend
npm run build
CAPTURE=6 npm run e2e
```

CAPTURE=6 updates only the Phase 6 synthetic captures. See [benchmarks](OCR_BENCHMARKS.md) for the independent recognition and batch commands. The Windows and macOS dependency recipes have not been run here.

## Phase 7 validation on Linux

Use Python 3.12 via uv, Node 24 and npm. The following assumes Ubuntu and an installed Chromium at /usr/bin/chromium. Otherwise install the matching Playwright browser and omit CHROME_PATH.

```sh
sudo apt-get update
sudo apt-get install -y tesseract-ocr tesseract-ocr-eng tesseract-ocr-ara tesseract-ocr-fra tesseract-ocr-osd poppler-utils fonts-dejavu-core
uv sync --locked --python 3.12
uv run --locked ruff check
uv run --locked ruff format --check
uv run --locked pytest -q
(cd frontend && npm ci && npm run lint && npm test && npm run build && CHROME_PATH=/usr/bin/chromium npm run e2e)
uv run --locked python -m benchmarks.run
uv run --locked python -m benchmarks.vision auto
uv run --locked python -m benchmarks.vision optical
uv run --locked python -m benchmarks.recognition
./scripts/start-dev.sh
```

Use an empty output location for auto.json and optical.json. The benchmark refuses to replace them. Both commands use the current detector. To reproduce the historical detector use the same benchmarks/vision.py on e05acaa with auto. CAPTURE=7 on the browser test refreshes Phase 7 screenshots. See [measurements](BENCHMARKS.md).

## Phase 8 desktop candidate

Follow [packaging](PACKAGING.md) for native builds and [offline build inputs](OFFLINE_BUILD.md) for cached resources. The frozen smoke harness uses disposable profiles. Run installer tests only on disposable machines.
