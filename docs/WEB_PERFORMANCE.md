# Web preview measurements

Local Debian x64, Node 24.22.3, system headless Chromium, Vite production output on loopback. One observation per scenario with synthetic fixtures. Build size was about 36.5 MB before compression, including all four language packs. Vite reported 121.22 kB gzip for the main JS chunk. Fontkit is lazy loaded and measured 329.76 kB gzip. Vite warns about its uncompressed chunk size. No throughput or mobile latency guarantee.

The 12-case Chromium run after clean npm ci completed in 37 seconds. English, French, Arabic and mixed-language scenarios took 4.4, 3.6, 3.7 and 3.9 seconds respectively. Each scenario includes startup, import, OCR, persistence check, PDF export, independent text extraction and invalidation after rotation. These times include browser automation. Offline preparation, network disconnection, reload, Arabic OCR and searchable download took 6.0 seconds on loopback. This does not measure GitHub Pages latency.

Reproduce with [web development](WEB_DEVELOPMENT.md). Keep the test reporter output and record device, engine, cache state and document sizes before comparing runs.
