# Cam Scanner · SmartScan

Local, CPU-only scanning for JPEG, PNG and PDF. Use the browser editor or the standalone Python CLI. Processing stays on this computer.

## SmartScan desktop release candidate

The unsigned Full Offline build includes the desktop UI, processing engine and English, Arabic and French OCR. Clean offline Windows 11 verification is pending. See [installation](docs/OFFLINE_INSTALLATION.md), [build commands](docs/PACKAGING.md), [test evidence](docs/OFFLINE_TEST_REPORT.md) and [backup instructions](docs/BACKUP_RESTORE.md).

## Optical Scan and protected paper modes

Use Auto Scan to review camera geometry, then Optical Scan for uneven lighting. Official Document protects markings. Book Scan reduces gutter shading while keeping curves intact. Receipt Scan retains full margins. High Contrast Text keeps color. The existing Photo Enhance route protects portraits.

```sh
uv run --locked cam-scanner page.png enhanced --document-type scan --preset optical
uv run --locked cam-scanner scan page.png --preset optical --ocr --languages eng+ara+fra --output searchable.pdf
```

[Guide](docs/USER_GUIDE.md) · [Setup and tests](docs/DEVELOPMENT.md#phase-7-validation-on-linux) · [Vision](docs/COMPUTER_VISION.md) · [Screenshots](docs/QUALITY_ASSURANCE.md) · [Benchmarks](docs/BENCHMARKS.md) · [Limitations](docs/KNOWN_LIMITATIONS.md)

![Optical Scan comparison on a synthetic page](docs/screenshots/vision-shadow.png)

## Recognition and searchable output

SmartScan supports local English, Arabic and French OCR, multilingual text inspection, indexed search and reusable batch profiles. Install [Tesseract and the language packs](docs/OCR_LANGUAGES.md) before using recognition. The launcher does not fetch them. In the editor select **Text** to recognize and index a page, or **Export → Searchable PDF** to produce a searchable copy directly.

[Recognition and CLI](docs/OCR.md) · [Sample PDFs](docs/SEARCHABLE_PDF.md) · [Library search](docs/SEARCH.md) · [Batch processing](docs/BATCH_PROCESSING.md) · [Benchmarks](docs/OCR_BENCHMARKS.md)

The optional [ArabicOCR Python library](docs/OCR_LANGUAGES.md#optional-arabicocr-library) is available with `uv sync --locked --extra arabic-ocr`.

![Arabic OCR on synthetic text](docs/screenshots/ocr-arabic.png)

## Start the editor

Install [uv](https://docs.astral.sh/uv/getting-started/installation/) and Node.js 24 with npm. From the checkout root run the following.

```sh
./scripts/start-dev.sh
```

Windows users can run `scripts\start-dev.bat` or `./scripts/start-dev.ps1` in PowerShell. The launcher syncs locked dependencies, builds React and starts one Uvicorn process. Open **http://127.0.0.1:8000/** and stop with Ctrl+C. Use a dedicated, private storage directory (default `./data`). Projects include unencrypted documents and previews. Keep this single-user service on loopback.

[User guide](docs/USER_GUIDE.md) · [Development](docs/DEVELOPMENT.md) · [API](docs/API.md) · [Privacy and limits](docs/SECURITY.md) · [Screenshots](docs/UI_DESIGN.md) · [Results](docs/PROGRESS.md)

![SmartScan correcting a synthetic document](docs/screenshots/enhancement.png)

## CLI quick start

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

## Enhance a page

[View the synthetic comparison gallery and measurements](docs/COMPARISON.md). Existing commands keep their previous behavior. Any enhancement control enables scanning and selects Auto unless a preset is supplied. Use a new directory for every run.

```sh
uv run --locked cam-scanner camera.jpg enhanced --preset auto --deskew
uv run --locked cam-scanner page.png vivid --document-type scan --preset magic_color --debug
uv run --locked cam-scanner pages.pdf gray --document-type scan --preset grayscale
uv run --locked cam-scanner text.png mono --document-type scan --preset black_white --threshold sauvola --window 45
uv run --locked cam-scanner portrait.jpg natural --document-type portrait --preset photo
uv run --locked cam-scanner page.png trimmed --document-type scan --preset original --trim-whitespace --padding .03
uv run --locked cam-scanner flat.jpg tuned --document-type scan --remove-shadows --shadow-strength .65 --brightness .02 --contrast .15 --sharpness .1 --denoise .2
uv run --locked python -m benchmarks.enhancement
```

Use **--document-type scan** for an already rectangular image or rendered PDF page, especially with uneven light. Otherwise the scanner looks for a physical page and can skip enhancement pending review. Portrait and printed-photo overrides protect photographs. Check each page JSON for the effective preset, skipped operations, measurements and fallback. A safety reversal can return the full-color geometry result even when binary output was requested. Debug images can contain sensitive information.

| Preset | Purpose |
| --- | --- |
| original | Leave tones unchanged after geometry. Trimming remains independently opt-in. |
| auto | Adapt shadow reduction, paper lift, contrast, denoising and sharpening to page quality. |
| magic_color | Stronger controlled paper lift and contrast with local luminance adjustment. |
| grayscale | Continuous luminance replicated across RGB channels. |
| black_white | Explicit binary text rendering. May discard color, faint marks and tonal detail. |
| photo | Mild photographic adjustments without paper whitening or trimming. |

Use `--no-remove-shadows` to disable normalization. `--margins LEFT TOP RIGHT BOTTOM` supplies four fractional paddings with `--trim-whitespace`. `--manual-trim LEFT TOP RIGHT BOTTOM` requests a specific rectangle in corrected pixel coordinates with exclusive right and bottom edges. It still checks for protected marks. See [settings, ordering and limits](docs/ARCHITECTURE.md).

## Phase 4 · PDF and image export

Install with `uv sync --locked --python 3.12`. Original preview and scan commands remain available. Use a fresh destination under an existing writable directory.

### End-to-end example

```sh
uv run --locked cam-scanner inspect input.pdf -o inventory.json
uv run --locked cam-scanner export input.pdf -o enhanced.pdf --preset auto --trim-whitespace
uv run --locked cam-scanner export camera.jpg -o sheet.pdf --auto-crop --deskew --preset magic_color --paper-size A4 --margin 8
uv run --locked cam-scanner merge enhanced.pdf sheet.pdf extra.png -o combined.pdf
uv run --locked cam-scanner extract combined.pdf --pages 3,1-2,1 --rotate 90 -o selected.pdf
uv run --locked cam-scanner split selected.pdf -o single-pages
uv run --locked cam-scanner split selected.pdf --groups 1-2 3-4 -o chapters
uv run --locked cam-scanner export selected.pdf --format png --dpi 200 -o images
uv run --locked cam-scanner export extra.png --export-profile compact --paper-size custom --custom 6 9 --unit in --margin .2 -o compact.pdf
```

Inspect first. Reports contain IDs, structure and warnings without document text. Page ranges are one-based across concatenated inputs. Omit a page to delete it and repeat a number to duplicate it. Ranges must ascend. Use paths such as ./export if a local input is named like a command.

PDF export writes one file. Split, image export and --debug take a **new directory**, writing numbered pages or batches plus report.json. Debug also saves enabled scan intermediates. Protect these files like the source. Commands print JSON on stdout. Use --overwrite only to replace a non-input file. Validation runs before publication.

- Digital, mixed, blank, OCR and uncertain PDF pages stay native by default. --preserve forces native PDF handling. --preset auto processes images and likely scans. Add --auto-crop for camera geometry. Use --document-type portrait --preset photo for portraits.
- Use --crop LEFT BOTTOM RIGHT TOP in original unrotated PDF user coordinates for native cropping. Automatic --trim-whitespace is off by default. **CropBox hides content and does not redact it.**
- --rasterize explicitly replaces native pages with pixels. Text, links and vectors can be lost. Replacing detected hidden text in a PDF also requires --allow-ocr-loss. Image exports always produce pixels. No OCR is generated.
- Rewriting a signed file can invalidate its signature. This is blocked unless --allow-signed is supplied. --allow-feature-loss separately acknowledges possible losses when rebuilding interactive documents. Inspect warnings before using either flag.
- --ask-password uses an interactive prompt for authorized PDFs. Outputs are **unencrypted**. Do not supply passwords in arguments or logs.
- Image formats are jpeg, png and tiff. Raster PDF encodings are auto, jpeg and flate. Use --color auto|rgb|gray|binary and --jpeg-quality 1–100. Binary mode discards tones. --dpi source or 36–600 selects output resolution. --source-dpi specifies the fallback for missing image DPI.
- --paper-size accepts original, auto, fit, A3, A4, A5, letter, legal or custom. --unit accepts mm, in or pt. Use --margin or --margins LEFT TOP RIGHT BOTTOM, --orientation auto|portrait|landscape, --horizontal left|center|right, --vertical top|center|bottom and --actual-size.
- --title, --author, --subject, --keywords, --creator, --created and --modified set PDF Info fields. Use PDF dates like D:20260101000000Z. Original Info and document XMP are removed by default. --keep-metadata requests retention where supported. This is not sanitization.

[PDF architecture, profiles and safety](docs/ARCHITECTURE.md#pdf-export) · [Measured workloads](docs/PDF_BENCHMARK.md). Reproduce on Linux with `uv run --locked python -m benchmarks.pdf_export`.
