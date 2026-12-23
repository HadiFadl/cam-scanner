# Model release decisions

| Component | Code | Weights and redistribution |
|---|---|---|
| Tesseract 5 | Apache-2.0 | Existing system language data and official tessdata_fast Arabic and French used locally. Preserve upstream licenses and verify each exact pack before bundling |
| OpenCV CPU mask interface | OpenCV Apache-2.0, project adapter | Empty allowlist. No third-party network redistributed |
| DocUNet, DewarpNet, general saliency checkpoints | Research candidates only | No approved version, weight grant, hash or dataset provenance. Do not package |
| ArabicOcr 1.1.6 and EasyOCR | MIT-style wheel license and Apache-2.0 respectively | Optional Python extra only. Separate model downloads excluded from distribution |
| PaddleOCR | Apache-2.0 project | No selected model or approved weight distribution |

Before approval record the exact upstream source, notices, training data rights where known, commercial redistribution terms, hash, input contract and benchmark results. An architecture publication or source license alone is insufficient. [Tesseract data](https://github.com/tesseract-ocr/tessdata_fast) · [OpenCV](https://github.com/opencv/opencv) · [EasyOCR](https://github.com/JaidedAI/EasyOCR)

## Phase 8 desktop candidate

The [offline resources](OFFLINE_RESOURCES.md) include official Apache-2.0 tessdata_fast eng, ara, fra and osd files. Keep their notice and license. ArabicOCR remains an optional source dependency. Its model downloads and additional vision weights are excluded from desktop builds.
