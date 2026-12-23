# Synthetic recognition and batch measurements

Run from the repository root using the [language setup](OCR_LANGUAGES.md). Use a new, empty directory if passing a destination to retain the PDFs.

```sh
uv run --locked python -m benchmarks.recognition
uv run --locked python -m benchmarks.recognition --batch
```

Linux x86-64, AMD EPYC 9V74 with a four-CPU quota, Python 3.12, Tesseract 5.5.0, one OpenMP thread, two backend workers. SHA-256 prefixes of the installed traineddata were 7d4322bd2a77 (eng), e3206d3dc87f (ara), ced037562e8c (fra) and 9cf5d576fcc4 (osd). Local browser and Python checks overlapped some runs. Timings vary with contention. Each row is one synthetic document of one page, with known ground truth. These are smoke measurements of a small sample, not estimates of population accuracy.

## Accuracy and alignment

Generate RGB text with DejaVu Sans at 54 px on 1220×350 pages, except 19 px small print and a larger rotated page. Use PSM 6, or 3 for columns and rotation. Normalize using NFD, case folding, removal of nonspacing marks and formatting controls, and collapsed whitespace. Error rates are Levenshtein distance divided by reference length. WER splits on whitespace. Raw metrics retain original punctuation, diacritics and bidi controls. Time spans recognition through layer assembly and validation after the visible PDF is available.

| Sample | Raw CER / WER % | Normalized CER / WER % | ms | PDF bytes | OCR / PDF ink coverage % |
|---|---:|---:|---:|---:|---:|
| English | 0 / 0 | 0 / 0 | 584 | 16454 | 100 / 98.5 |
| Arabic | 0 / 0 | 0 / 0 | 342 | 15166 | 100 / 91.6 |
| French | 0 / 0 | 0 / 0 | 495 | 15631 | 100 / 98.5 |
| English + Arabic + French | 4.23 / 30 | 0 / 0 | 712 | 15884 | 100 / 96.6 |
| Small print | 0 / 0 | 0 / 0 | 333 | 7660 | 100 / 99.6 |
| Receipt | 4.88 / 0 | 0 / 0 | 615 | 11921 | 100 / 98.7 |
| Official document | 0 / 0 | 0 / 0 | 433 | 15555 | 100 / 98.1 |
| Two columns | 44.16 / 0 | 0 / 0 | 340 | 11254 | 100 / 97.1 |
| Faint | 0 / 0 | 0 / 0 | 441 | 14687 | unavailable |
| Shadow | 0 / 0 | 0 / 0 | 440 | 17549 | 100 / 98.4 |
| Moderate blur | 0 / 0 | 0 / 0 | 580 | 43704 | 100 / 99.7 |
| Rotated 90° | 0 / 0 | 0 / 0 | 1720 | 24161 | 100 / 95.4 |

Coverage is the percentage of source pixels darker than 128 inside the union of the word boxes. PDF boxes come independently from Poppler pdftotext -bbox. Large boxes can inflate coverage and this measure is not a ground-truth IoU score. No pixels in the faint sample crossed that threshold. OSD correctly suggested 270° clockwise in the single rotation trial. Script confidence was only 1.33. No rotation was forced.

The three clean individual samples met the 5% English/French and 10% Arabic CER targets. All times were below 10 seconds. The mixed sample lost a cedilla and included direction marks. Normalization hides those differences. Column spacing contributed heavily to raw CER. Poppler reading order for columns differed from normalized OCR by **41.86% CER**, despite close spatial coverage. The other normalized extractions matched the OCR. The validation renders showed no visible changes or page loss. Other viewers can differ, especially with Arabic. [Sample PDFs](SEARCHABLE_PDF.md)

## Batch results

Separate projects each contained one copy of the synthetic English page. The local API harness excludes upload time. Each item generates a fresh searchable PDF with English PSM 6. Startup includes batch creation and queueing. Total includes polling, recognition and output validation. No warm recognition cache was primed.

| Documents | Startup s | Total s | Documents and pages per minute |
|---:|---:|---:|---:|
| 5 | 0.055 | 3.56 | 84.3 |
| 10 | 0.212 | 6.29 | 95.4 |
| 25 | 0.115 | 20.53 | 73.1 |
| 50 | 0.051 | 30.67 | 97.8 |

All four runs completed. Maximum reported child RSS was 113968 KiB, not aggregate process-tree memory. One separate index request took 371 ms with zero cache hits, then 135 ms with one hit. Rebuilding the single indexed page took 8 ms. No isolated validation-only time or CPU utilization was measured. A separate browser test temporarily removed one synthetic source, verified partial failure, restored it and retried to produce three validated PDF entries in the archive.
