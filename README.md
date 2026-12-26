# SmartScan

Turn photos and scanned documents into searchable PDFs on your computer. SmartScan processes JPEG, PNG and PDF files locally on the CPU. You can use the desktop app, run the browser editor on localhost or automate scans from the command line.

[User guide](docs/USER_GUIDE.md) · [Desktop installation](docs/OFFLINE_INSTALLATION.md) · [CLI reference](docs/CLI.md) · [MIT license](LICENSE)

![SmartScan desktop document library](docs/screenshots/desktop-linux.png)

## From photo to searchable PDF

1. Import a photo or PDF. Review the detected corners and adjust the crop before applying perspective correction.
2. Choose **Optical Scan** for uneven lighting or **Official Document** for pages with stamps and signatures. Check faint marks against the original.
3. Open **Text** and select English, Arabic, French or a combination. Review the recognized text and search the library.
4. Choose **Export → Searchable PDF**. Open the result and verify the page order, text selection and appearance.

SmartScan also supports [batch processing](docs/BATCH_PROCESSING.md), PDF merging, splitting and page extraction. Digital pages keep their text and vectors by default. Cropping a PDF does not redact its contents. Keep the original, especially for signed documents.

![Optical Scan comparison on a synthetic page](docs/screenshots/vision-shadow.png)

## How the scanner works

The desktop app, localhost editor and CLI use the same Python scanning engine. The engine keeps the source intact and produces edited images or PDF derivatives. It handles page geometry, image cleanup and text recognition as separate steps, so you can check a crop or compare an enhancement before exporting.

| Stage | What it does | Techniques used |
| --- | --- | --- |
| Import | Opens JPEG and PNG files and renders PDF pages when pixel processing is needed. | Pillow applies camera EXIF orientation and converts images to RGB. PDFium renders PDF pages. The engine checks byte, page and pixel limits to bound processing. |
| Find the page | Looks for the four corners of the sheet in a smaller preview. | OpenCV uses grayscale conversion and Gaussian blur, then looks for boundaries with Canny edge detection and adaptive Gaussian thresholding. Morphological closing bridges small gaps. Contours are simplified into convex quadrilaterals and scored on area, edge support, geometry, content and aspect ratio. |
| Flatten and straighten | Turns the four corners into a rectangular view and corrects small residual tilt. | A four-point homography maps the selected corners onto a rectangle at source resolution. Probabilistic Hough lines estimate the angle of near-horizontal features. Deskew applies a rotation only when enough lines agree and expands the canvas to retain the page edges. |
| Clean up lighting | Evens out shadows and improves legibility while retaining colored marks where possible. | Morphological closing and Gaussian smoothing estimate the paper's illumination field. Bounded luminance correction compensates for uneven lighting. Depending on the preset, the engine can also use bilateral denoising, local contrast enhancement (CLAHE), unsharp masking or adaptive black-and-white thresholding. |
| Recognize and export | Makes a scan searchable and keeps existing digital text where possible. | Local Tesseract recognition returns text and word locations for the selected languages. Searchable PDF export aligns an invisible text layer with the final page image. The exporter keeps native text and vector content by default and reopens the result to check page order, appearance and text extraction. |

Automatic cropping uses heuristic scores and additional checks for edge continuity, background separation and competing boundaries. Ambiguous crops go to review, where you can place the corners manually. Enhancement checks for lost ink or edges, clipping and color shifts. If a candidate fails those checks, the engine returns the geometrically corrected image before enhancement.

For example, a photo of a stamped letter taken at an angle can first be flattened with a perspective warp, then corrected for uneven lighting using **Official Document**. Review the stamp and faint marks against the original before running OCR and exporting. Glare, missing corners, curved paper and faint text can still require manual correction. OCR accuracy depends on image detail, language selection and page layout.

[Engine architecture](docs/ARCHITECTURE.md) · [Recognition details](docs/OCR.md) · [Searchable PDF export](docs/SEARCHABLE_PDF.md) · [Known limitations](docs/KNOWN_LIMITATIONS.md)

## Browser edition preview

[Open SmartScan Web](https://hadifadl.github.io/cam-scanner/). Auto Enhance checks new images and image-only PDF pages on import. Use View original to compare, Fine rotation to adjust the angle and Restore original to clear edits. Use Camera for optional guided capture or import files directly. Select OCR before exporting a searchable PDF. See [Phase 10 behavior and test limits](docs/PHASE10.md). Select several documents in the library for ZIP export. Settings includes offline preparation and a temporary session for documents you do not want to save.

The browser edition has its own processing pipeline. It checks contrast along proposed page edges before applying an automatic crop. For small-angle deskew, it tests how tightly dark pixels align into text rows at different angles and uses the strongest supported angle. Optical Scan normalizes lighting while retaining saturated colors. OCR runs locally in a Tesseract.js worker using WebAssembly.

This development alpha has been tested in Playwright Chromium, Firefox and WebKit. Use synthetic inputs while evaluating it. See [build instructions](docs/WEB_DEVELOPMENT.md), [browser privacy](docs/WEB_PRIVACY.md), [storage and backups](docs/WEB_STORAGE.md) and [limitations](docs/WEB_LIMITATIONS.md). The localhost editor described below remains the separate Python-powered application.

Both editions offer English, French and Arabic interfaces independently of recognition language. Use **How it works** on the web or **Help** on desktop to download a synthetic invoice and practice the scan workflow. See the [user guide](docs/USER_GUIDE.md).

## Desktop builds

The [unsigned Windows RC9 prerelease](https://github.com/HadiFadl/cam-scanner/releases/tag/v1.0.0-rc.9) bundles the editor, processing engine, Tesseract and all three OCR languages plus orientation detection. [Compare the web and desktop editions](https://hadifadl.github.io/cam-scanner/#/editions). The Windows package requires no runtime model downloads and passed installer checks on GitHub Actions. Clean offline Windows 11 installation and upgrades remain unverified.

See [test results and checksums](docs/OFFLINE_TEST_REPORT.md), [build instructions](docs/PACKAGING.md), [backup and restore](docs/BACKUP_RESTORE.md) and [troubleshooting](docs/TROUBLESHOOTING.md).

## Run the editor from source

Install [uv](https://docs.astral.sh/uv/getting-started/installation/), Node.js 24 and npm. For OCR, install [Tesseract and its language data](docs/OCR_LANGUAGES.md). Use Python 3.12, which uv can provision.

```sh
git clone https://github.com/HadiFadl/cam-scanner.git
cd cam-scanner
./scripts/start-dev.sh
```

On Windows, run `scripts\start-dev.bat` or `.\scripts\start-dev.ps1` from the repository root instead of the shell script. Open [the editor](http://127.0.0.1:8000/) and stop the server with Ctrl+C.

The launcher installs locked dependencies and builds the interface on first use. Keep the service on loopback. The default development library in `./data` contains unencrypted documents, previews and OCR text. Protect the library and its backups. See [security](docs/SECURITY.md).

## Command line

From the repository root, replace the example paths with your own files. Choose a fresh output directory for each scan.

```sh
uv sync --locked --python 3.12
uv run --locked cam-scanner --help
uv run --locked cam-scanner photo.jpg corrected --auto-crop --deskew
uv run --locked cam-scanner scan page.png --preset optical --ocr --languages eng+ara+fra --output searchable.pdf
uv run --locked cam-scanner merge first.pdf second.pdf -o combined.pdf
```

The optional [ArabicOCR library](docs/OCR_LANGUAGES.md#optional-arabicocr-library) is available from source with `uv sync --locked --extra arabic-ocr`. The desktop builds use Tesseract for Arabic recognition.

## Development

Follow the [development guide](docs/DEVELOPMENT.md) for test dependencies, frontend checks and browser tests. Run the Python checks from the repository root.

```sh
uv run --locked ruff check
uv run --locked ruff format --check
uv run --locked pytest -q
```

[Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [OCR](docs/OCR.md) · [Search](docs/SEARCH.md) · [Benchmarks](docs/BENCHMARKS.md) · [Known limitations](docs/KNOWN_LIMITATIONS.md)

## License

SmartScan is distributed under the [MIT License](LICENSE). Third-party software, fonts and OCR data retain their own [dependency licenses](docs/DEPENDENCY_LICENSES.md) and [model licenses](docs/MODEL_LICENSES.md).
