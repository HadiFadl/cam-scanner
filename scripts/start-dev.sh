#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
uv sync --locked --python 3.12
(
  cd frontend
  npm ci --no-audit --no-fund
  npm run build
)
exec uv run --locked uvicorn cam_scanner.web.app:app --host 127.0.0.1 --port 8000 --no-access-log
