# SmartScan Full Offline inventory before packaging

Audited main 15f8b71, schema 2 and HTTP /api/v1. The scanner uses static React resources, a FastAPI application, spawned process pool, local SQLite with FTS5, UUID project trees and subprocess OCR. The current launcher installs dependencies, starts a fixed port server and uses the checkout for frontend paths. It is unsuitable for offline users. No production vision weights are registered. The [Phase 7 limitations](KNOWN_LIMITATIONS.md) still apply.

## Python runtime from uv.lock
- annotated-doc==0.0.7
- annotated-types==0.8.0
- anyio==4.16.0
- cffi==2.1.1
- click==8.5.1
- cryptography==51.0.1
- fastapi==0.168.4
- h11==0.16.0
- idna==3.22
- numpy==2.5.5
- opencv-python-headless==4.14.0.94
- opentelemetry-api==1.46.2
- pillow==12.3.0
- pycparser==3.12
- pydantic==2.14.4
- pydantic-core==2.50.5
- pypdf==7.4.2
- pypdfium2==5.16.0
- python-multipart==0.0.37
- starlette==1.11.2
- typing-extensions==4.16.0
- typing-inspection==0.4.5
- uvicorn==0.58.0

## Other resources

- Web runtime consists of React, React DOM, scheduler, Lucide React and Inter. See [web inventory](measurements/frontend.json) and frontend/package-lock.json for the complete development dependency tree. No runtime CDN or remote script found. Vite and Playwright are build or test tools.
- Native requirements include CPython 3.12, SQLite FTS5, OpenCV and image codecs, NumPy and numerical libraries, Pillow, PDFium, pydantic-core, cryptography and platform C runtimes. See [SBOM](measurements/python.cdx.json). Determine native file closure for each target using the packaging manifest.
- Tesseract 5.5, Leptonica, their shared libraries, PDF font, pdf/txt/tsv configurations and pinned eng, ara, fra, osd data are mandatory. Portable OCR must replace PATH discovery. Poppler is test-only.
- ArabicOcr, EasyOCR, torch, torchvision, GPU libraries, ONNX models and their potential weight downloads are excluded. No existing scanner feature invokes them. No cloud provider, hosted fonts, automatic updater or activation service is required.
- Planned additions are Electron with its own Chromium and Node runtime, PyInstaller one-directory output, native Tesseract distribution, offline user documentation and notices. NSIS is a Windows build input only. Development downloads must be separated from installation.
- Release review must cover the [third-party terms](DEPENDENCY_LICENSES.md), project distribution rights, native DLL notices, codecs and Electron Chromium notices. No bundled model rights inferred from code licenses.
