# Browser development

Use Node 24. In web run npm ci, npm run dev and visit /cam-scanner/. Run npm run lint, npm test, npm run build and npm run e2e before pushing. CHROME_PATH may point to a system Chromium. Use disposable profiles and synthetic inputs. Run the existing Python and frontend suites independently. Build outputs and browser profiles are local only.

Before running the app, prepare local files as described in [OCR setup](WEB_OCR.md). Use npm run resources:prepare with TESSDATA_PREFIX set. The build will fail if OCR files are missing. To test offline use the built site with npx vite preview --host 127.0.0.1. Select Settings → Prepare for offline use and wait for verification before disconnecting.
