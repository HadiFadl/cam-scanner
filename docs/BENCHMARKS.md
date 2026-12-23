# Phase 7 validation

[Paired measurements](measurements/vision.csv) · [Dataset](DATASETS.md) · [Timing](PERFORMANCE.md)

Baseline e05acaa ran before algorithm changes. Phase 7 reused the same input checksums. Synthetic templates measure controlled regressions, not generalization.

| Scene | Cases | Mean top-candidate IoU before → after | Automatic crops before → after | Final median corner error as % of diagonal |
|---|---:|---:|---:|---:|
| Ordinary | 100 | .9958 → .9958 | 100 → 100 | .073 |
| Strong perspective | 75 | .9949 → .9949 | 75 → 75 | .102 |
| Random textured backing | 50 | .9910 → .9910 | 0 → 0 | .165 |
| Pale backing | 20 | 0 → .9967 | 0 → 0 | .074 |

Missing proposals count as zero IoU. All four red markers remained on each output. All 70 difficult cases still require review, missing the low manual intervention goal. A separate 30-page multiresolution run retained 30 automatic crops and zero missing markers. Ten negatives gave zero false crops. Maximum residual skew across eight ruled examples was 0.121° after rounding up. No physical dimensions inferred.

## Aligned reference sheet

| Lighting | Background SD Auto → Optical | PSNR dB Auto → Optical | SSIM Auto → Optical |
|---|---:|---:|---:|
| Soft | 6.725 → 3.280 | 25.935 → 27.214 | .994 → .995 |
| Gradient | 6.636 → 3.084 | 26.201 → 28.036 | .996 → .996 |
| Hard | 14.092 → 5.245 | 22.937 → 27.325 | .982 → .992 |

All three pairs retained 100% of the reference ink by the fixture threshold. Edge recall stayed above 99.8%. Hard-shadow color MAE against the unshadowed reference stayed at 30.564. Captured hues are protected without reconstructing their original lighting. Clean-sheet contrast fell from 201.876 to 191.760. Colored paper triggered an unchanged fallback. Across 75 shadow variations two candidates triggered restoration. Across 40 official examples mean sampled color error against the input was zero. The 30 book examples retained dimensions but curves remained.

[Shadow input](samples/vision/shadow-input.png) · [Output](samples/vision/shadow-output.png) · [All sample pairs](samples/vision)

## Recognition

One synthetic printed sheet per language. Times include OCR processing on exported PDFs. Raw rates matched Phase 6.

| Language | Raw CER | Raw WER | Auto → Optical ms | Poppler ink coverage on repeated Phase 6 test |
|---|---:|---:|---:|---:|
| English | 0% | 0% | 507 → 428 | 98.5% |
| Arabic | 0% | 0% | 709 → 331 | 91.6% |
| French | 0% | 0% | 323 → 351 | 98.5% |
| Mixed | 4.23% | 30% | 501 → 689 | 96.6% |

The separate recognition benchmark returned zero normalized CER and WER on all four clean examples and no processing failures across twelve examples. Normalization masks punctuation, accents and direction differences. Two-column extraction still differs by 41.86% normalized CER from OCR. All 60 digital and mixed PDF pages reopened with equal extracted text. The Optical Scan multilingual browser scenario also checked all three scripts or languages and required over 85% coverage using independent Poppler word boxes.

## Physical comparison protocol

No physical scanner pairs were supplied. No equivalence claim is justified. Capture a non-sensitive page at 300 dpi RGB with scanner corrections disabled and photograph the same sheet. Record device, DPI, lighting direction, exposure, distance and tilt. Register by page corners, record residual landmark error and align to the same pixel grid without deforming text. Save RGB PNG pairs below four megapixels outside Git. Run the following from the checkout.

```sh
uv run --locked python -m benchmarks.scanner_pair reference.png registered-camera.png --language eng
```

Check the crop and read fine print manually. OCR disagreement compares normalized text to OCR of the reference, not human ground truth. A synthetic smoke test using the hard-shadow sample and clean fixture reduced background SD from 40.91 to 5.22 and OCR disagreement from 35.6% to 15.71%. Dark recall stayed at 1.0. These threshold masks differ from the aligned fixture metrics above.
