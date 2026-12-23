# Build SmartScan Full Offline

Use a fresh checkout with no build/SmartScan or dist output. Use the native platform, Node 24.22.3, npm, uv 0.13.9, Python 3.12.14 and PyInstaller 6.22.3 from the lock. The packaging environment excludes dev and optional ArabicOCR dependencies. Avoid freezing a workstation environment. The [inventory](PACKAGING_INVENTORY.md) lists the runtime requirements.

## Windows x64, PowerShell

Install 7-Zip and NSIS 3.11 on the builder, with 7z and makensis on PATH. The workflow uses a Windows Server 2025 runner. Run from the repository root. Stop on any failed command.

```powershell
uv sync --locked --python 3.12.14
node --test desktop/backup.test.cjs
npm --prefix frontend ci
npm --prefix frontend run build
$env:UV_PROJECT_ENVIRONMENT = "build/venv"
uv sync --locked --python 3.12.14 --no-dev --group packaging
build/venv/Scripts/python.exe desktop/freeze.py
build/venv/Scripts/python.exe desktop/stage.py --fetch
build/venv/Scripts/python.exe desktop/archive.py
Remove-Item Env:UV_PROJECT_ENVIRONMENT
uv run --locked python desktop/smoke.py build/SmartScan
```

desktop/test-windows.ps1 uses RUNNER_TEMP on a disposable runner. It installs and uninstalls the candidate and should never run in a real user profile. NSIS compresses the complete staged tree. The portable ZIP contains that same tree. NSIS does not invoke the upstream Tesseract installer. Only its extracted runtime files, configurations and notices are used.

## Debian 13 x64, Bash

Install build dependencies including unzip, the Debian tesseract-ocr 5.5.0 package, dpkg-query and a compatible graphical desktop. Use a normal non-root account. Do not disable Chromium sandboxing.

```sh
uv sync --locked --python 3.12.14
npm --prefix frontend ci
npm --prefix frontend run build
UV_PROJECT_ENVIRONMENT=build/venv uv sync --locked --python 3.12.14 --no-dev --group packaging
build/venv/bin/python desktop/freeze.py
build/venv/bin/python desktop/stage.py --fetch
uv run --locked python desktop/smoke.py build/SmartScan
build/venv/bin/python desktop/archive.py
(cd dist && sha256sum -c SHA256SUMS.txt)
```

Linux uses a relocatable tar.gz to avoid package-manager downloads and FUSE. The builder copies the native OCR shared library closure except glibc system libraries. GTK, graphics, desktop services, sandbox support and compatible glibc remain OS requirements. There is no tested DEB, RPM or AppImage.

## macOS preparation

stage.py selects the native x64 or arm64 Electron archive. It requires a separately approved relocatable OCR tree in the kit under ocr-macos including its dylibs. archive.py uses hdiutil. These are scaffolding only. Mach-O dependency relocation, identity, hardened runtime, signing, notarization and stapling still need native Mac builds and checks.
