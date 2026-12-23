# PDF export measurements

Linux x86_64, Python 3.12.14, pypdf 7.4.2, pypdfium2 5.16.0, OpenCV 4.14.0 (one thread).

Single runs with balanced output and Auto enhancement for image-only pages. Times are milliseconds. RSS is process high-water MiB including fixture creation and prior runs. Input and output sizes are bytes.

| Type | Pages | Input | Output | Analyze | Classify | Render | Enhance | Encode | Write | Total | RSS | Text checked | Max error pt |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| digital | 1 | 727 | 678 | 17.69 | 0.00 | 0.00 | 0.00 | 0.00 | 1.06 | 24.19 | 83.10 | 1 | 0.0000 |
| scan | 1 | 62244 | 77682 | 4.60 | 0.00 | 13.58 | 161.37 | 27.19 | 0.98 | 214.28 | 114.52 | 0 | 0.0000 |
| mixed | 1 | 62474 | 62289 | 3.28 | 0.00 | 0.00 | 0.00 | 0.00 | 1.89 | 12.83 | 114.52 | 1 | 0.0000 |
| digital | 10 | 3453 | 3663 | 2.83 | 0.01 | 0.00 | 0.00 | 0.00 | 1.20 | 13.07 | 114.52 | 10 | 0.0000 |
| scan | 10 | 632427 | 790479 | 5.28 | 0.02 | 60.77 | 827.68 | 256.15 | 4.70 | 1211.60 | 118.55 | 0 | 0.0000 |
| mixed | 10 | 444464 | 492022 | 5.19 | 0.01 | 7.86 | 216.70 | 64.78 | 2.69 | 334.21 | 119.65 | 7 | 0.0000 |
| digital | 20 | 6493 | 6993 | 8.03 | 0.02 | 0.00 | 0.00 | 0.00 | 2.22 | 52.42 | 119.65 | 20 | 0.0000 |
| scan | 20 | 1268665 | 1589079 | 9.11 | 0.02 | 75.73 | 1596.13 | 428.97 | 9.46 | 2230.80 | 121.24 | 0 | 0.0000 |
| mixed | 20 | 891653 | 1004872 | 9.38 | 0.02 | 35.13 | 683.03 | 166.14 | 8.24 | 979.61 | 123.01 | 13 | 0.0000 |
| digital | 50 | 15626 | 16994 | 7.42 | 0.02 | 0.00 | 0.00 | 0.00 | 4.69 | 44.33 | 123.01 | 50 | 0.0000 |
| scan | 50 | 3184192 | 3994013 | 30.98 | 0.05 | 258.82 | 4736.92 | 1276.96 | 31.93 | 6634.13 | 129.48 | 0 | 0.0000 |
| mixed | 50 | 2174025 | 2451047 | 18.34 | 0.05 | 75.63 | 1455.53 | 406.36 | 18.43 | 2201.53 | 131.95 | 33 | 0.0000 |
| digital | 100 | 31028 | 33846 | 27.27 | 0.06 | 0.00 | 0.00 | 0.00 | 11.26 | 113.36 | 132.70 | 100 | 0.0000 |
| scan | 100 | 6447856 | 8079100 | 63.52 | 0.11 | 399.98 | 8012.46 | 2112.43 | 36.55 | 11275.41 | 162.45 | 0 | 0.0000 |
| mixed | 100 | 4338119 | 4878264 | 36.81 | 0.09 | 115.54 | 2471.88 | 661.91 | 25.83 | 3672.31 | 162.45 | 67 | 0.0000 |

## Profile comparison

Single 600×800 RGB sheet at 300 DPI, 144×192 points. Compare the decoded image stream to an area-resized reference at the embedded resolution. PSNR excludes the cost of lost resolution. The custom example selects JPEG quality 88 at 240 DPI.

| Profile | Codec | DPI | Bytes | PSNR dB | ms |
|---|---|---|---|---|---|
| maximum | /FlateDecode | 300.0 | 62105 | exact | 34.2 |
| high | /FlateDecode | 300.0 | 62105 | exact | 34.5 |
| balanced | /FlateDecode | 300.0 | 62105 | exact | 30.6 |
| compact | /DCTDecode | 200.0 | 33125 | 31.09 | 27.9 |
| minimum | /DCTDecode | 150.0 | 18068 | 28.38 | 24.0 |
| lossless | /FlateDecode | 300.0 | 62105 | exact | 29.9 |
| custom | /DCTDecode | 240.0 | 57445 | 33.23 | 38.2 |

## Full-page raster workload

Synthetic sheets resized to 2480×3508 pixels at 300 DPI (approximately A4). Balanced Auto, sequential export. Fixture generation excluded from times.

- 10 of 20 pages in 12.32 seconds. Source 31375954 bytes, output 17041656 bytes, peak process RSS 443.0 MiB.
- 20 of 20 pages in 26.83 seconds. Source 31375954 bytes, output 34306949 bytes, peak process RSS 497.8 MiB.
