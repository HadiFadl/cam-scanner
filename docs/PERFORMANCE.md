# Performance measurements

Linux cloud instance, AMD EPYC 9V74, four CPU equivalents, CPU OpenCV with one thread per benchmark process, Python 3.12, Node 24, Tesseract 5.5.0 and Chromium. Other test work overlapped. Treat timings as samples, not isolated speedups.

| Operation | Baseline ms | Phase 7 ms |
|---|---:|---:|
| Ordinary 800 px scan, median / p95 | 34.3 / 84.8 | 47.5 / 77.9 |
| Perspective, median / p95 | 35.7 / 69.0 | 29.8 / 61.4 |
| Pale, median / p95 | 16.9 / 25.0 | 25.6 / 32.2 |
| Shadow, median / p95 | 94.0 / 194.4 | 78.6 / 147.5 |
| Receipt, median / p95 | 49.9 / 63.1 | 56.5 / 97.5 |
| Book, median / p95 | 97.2 / 203.8 | 74.7 / 152.3 |
| 30 multiresolution scenes, mean detection | 118.8 | 103.5 |
| 100 PDF pages to editor | 7777 | 7550 |
| Cached page switch | 30.3 | 36.4 |
| Process request to preview headers, three samples | 818, 604, 1224 | 371, 335, 659 |

One final preview exceeded 500 ms even before the 320 ms debounce, decoding and drawing. Median latency increased in some categories. The pale path does additional work to produce a reviewable proposal. No GPU or model measurements.

Benchmark process peak RSS was 147.0 → 149.7 MiB. A separate 12 MP gradient run recorded baseline Auto 1125.5 ms and 361.7 MiB peak in the enhancement suite. Phase 7 Auto measured 1203 ms and Optical 764 ms, with a cumulative 348.6 MiB peak in a separate two-mode process. These workloads have different allocation histories. Recoloring and exact color restoration now use 256-row strips. Masks and some transforms still need full-page buffers. RSS excludes child processes.

The editor uses a revised preview key, existing revision guards, local disk cache and explicit unused-preview cleanup. Workers retain queue limits and per-page cancellation. Six-file cancellation testing and 100-page editor testing do not establish performance for 100 high-resolution OCR jobs.
