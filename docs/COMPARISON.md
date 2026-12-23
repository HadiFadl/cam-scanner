# Phase 3 synthetic comparisons

The gallery uses a projected synthetic sheet and manual correction. Metrics below use aligned pairs without geometric resampling.

| Input | Corrected | Auto | Magic Color |
|---|---|---|---|
| ![Input](samples/input.png) | ![Geometry](samples/original.png) | ![Auto](samples/auto.png) | ![Magic](samples/magic_color.png) |

| Gray | Binary | Photo | Trim |
|---|---|---|---|
| ![Gray](samples/grayscale.png) | ![Binary](samples/black_white.png) | ![Photo](samples/photo.png) | ![Trim](samples/trim.png) |

- original took 55.8 ms including geometry. processed
- auto took 108.8 ms including geometry. processed
- magic_color took 99.8 ms including geometry. processed
- grayscale took 112.5 ms including geometry. processed
- black_white took 84.3 ms including geometry. processed
- photo took 83.5 ms including geometry. processed
- trim took 90.9 ms including geometry. processed

| Input | Preset | BG SD | Contrast | Ink % | Edges % | Color MAE | Highlight % | PSNR dB | SSIM | ms | Fallback |
|---|---|---|---|---|---|---|---|---|---|---|---|
| gradient | original | 25.305 | 157.309 | 100.000 | 99.940 | 28.295 | 0.000 | 14.370 | 0.968 | 21.2 | False |
| gradient | auto | 6.636 | 197.002 | 100.000 | 99.987 | 28.295 | 0.000 | 26.201 | 0.996 | 69.0 | False |
| gradient | magic_color | 5.553 | 200.388 | 100.000 | 99.993 | 28.295 | 0.000 | 27.962 | 0.995 | 70.8 | False |
| gradient | grayscale | 6.636 | 198.439 | 100.000 | 99.980 | 45.430 | 0.000 | 27.453 | 0.998 | 65.6 | False |
| gradient | black_white | 0.000 | 255.000 | 100.000 | 98.132 | 65.782 | 94.909 | 23.122 | 0.982 | 75.3 | False |
| gradient | photo | 25.164 | 163.736 | 100.000 | 99.819 | 29.212 | 0.000 | 14.674 | 0.971 | 59.9 | False |
| soft | original | 26.897 | 170.647 | 100.000 | 99.913 | 37.433 | 0.000 | 16.055 | 0.973 | 19.3 | False |
| soft | auto | 6.725 | 200.309 | 100.000 | 99.926 | 37.433 | 0.000 | 25.935 | 0.994 | 67.3 | False |
| soft | magic_color | 6.009 | 202.693 | 100.000 | 99.926 | 37.433 | 0.000 | 26.470 | 0.993 | 73.3 | False |
| soft | grayscale | 6.725 | 202.369 | 100.000 | 99.906 | 46.343 | 0.000 | 29.471 | 0.997 | 79.2 | False |
| soft | black_white | 0.000 | 255.000 | 100.000 | 98.132 | 65.253 | 94.921 | 23.208 | 0.983 | 64.6 | False |
| soft | photo | 26.626 | 176.822 | 100.000 | 99.839 | 38.789 | 0.000 | 16.349 | 0.976 | 63.0 | False |
| hard | original | 44.718 | 164.322 | 100.000 | 99.698 | 30.564 | 0.000 | 13.442 | 0.948 | 30.9 | False |
| hard | auto | 14.092 | 191.363 | 100.000 | 99.980 | 30.564 | 1.115 | 22.937 | 0.982 | 70.8 | False |
| hard | magic_color | 11.262 | 200.258 | 100.000 | 99.993 | 30.564 | 1.155 | 24.715 | 0.983 | 74.5 | False |
| hard | grayscale | 14.092 | 190.758 | 100.000 | 99.651 | 46.008 | 1.143 | 24.094 | 0.985 | 68.6 | False |
| hard | black_white | 26.679 | 252.177 | 100.000 | 98.192 | 66.935 | 93.850 | 18.359 | 0.959 | 81.7 | False |
| hard | photo | 44.747 | 169.892 | 100.000 | 99.651 | 32.510 | 0.000 | 13.536 | 0.949 | 60.8 | False |
| colored | original | 0.000 | 164.551 | 100.000 | 100.000 | 0.000 | 0.000 | 128.131 | 1.000 | 20.9 | False |
| colored | auto | 0.000 | 172.726 | 100.000 | 100.000 | 0.000 | 0.000 | 40.904 | 1.000 | 74.2 | False |
| colored | magic_color | 0.000 | 172.726 | 100.000 | 100.000 | 0.000 | 0.000 | 40.904 | 1.000 | 85.4 | False |
| colored | grayscale | 0.586 | 185.656 | 100.000 | 99.979 | 22.149 | 0.000 | 28.757 | 0.998 | 68.3 | False |
| colored | black_white | 0.000 | 255.000 | 100.000 | 100.000 | 45.942 | 94.996 | 16.919 | 0.971 | 87.9 | False |
| colored | photo | 0.590 | 171.144 | 100.000 | 99.807 | 2.167 | 0.000 | 40.563 | 1.000 | 86.8 | False |

## Trim against known content bounds

- clean IoU 0.985, 0 missing foreground pixels
- gradient IoU 0.985, 0 missing foreground pixels
- soft IoU 0.985, 0 missing foreground pixels
- hard IoU 0.669, 0 missing foreground pixels

## 12 MP Auto timing

Peak process RSS 370.2 MiB. Scan 956.1 ms including conversions.

- analysis 35.9 ms
- mask 227.6 ms
- illumination-corrected 14.1 ms
- whitened 18.4 ms
- contrast 4.3 ms
- sharpened 49.8 ms
- recolor 209.2 ms
- validation 163.8 ms
- trim 0.1 ms
- total 725.5 ms

## Operator comparison

Single calls on 640×800 luminance. Noise MAE uses all pixels against the clean page. Field MAE compares the estimated light to known hard-shadow paper levels, including positions under ink.

- Noise median MAE 2.46, 0.3 ms
- Noise bilateral MAE 1.72, 5.2 ms
- Noise nonlocal means MAE 1.09, 482.9 ms
- Field Gaussian MAE 9.15, 6.5 ms
- Field median MAE 0.46, 11.8 ms
- Field closing with smoothing MAE 0.89, 6.3 ms
- Field multiscale MAE 0.93, 8.4 ms
