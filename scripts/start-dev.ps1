$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    uv sync --locked --python 3.12
    if ($LASTEXITCODE) { throw 'Python setup failed' }
    npm.cmd --prefix frontend ci --no-audit --no-fund
    if ($LASTEXITCODE) { throw 'Frontend setup failed' }
    npm.cmd --prefix frontend run build
    if ($LASTEXITCODE) { throw 'Frontend build failed' }
    uv run --locked uvicorn cam_scanner.web.app:app --host 127.0.0.1 --port 8000 --no-access-log
    if ($LASTEXITCODE) { throw 'Server stopped with an error' }
} finally {
    Pop-Location
}
