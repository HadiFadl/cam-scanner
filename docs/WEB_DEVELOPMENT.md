# Browser development

Use Node 24.22.3 with npm from the repository checkout. No Python server runs in the browser edition. Set TESSDATA_PREFIX to the directory with the four approved original packs. See [OCR resources](WEB_OCR.md).

```sh
cd web
npm ci
npm run resources:prepare
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e
npx vite preview --host 127.0.0.1
```

With system Chromium set CHROME_PATH instead of installing the Playwright binary. Visit /cam-scanner/ on the printed loopback address. Use npm run dev for UI work. Test offline functionality on the production build. In Settings select Prepare for offline use. Wait for verification before disconnecting. Updated resources can require closing every open tab on the same site.

Use synthetic test inputs and a disposable browser profile. Run desktop regression tests from the repository root and frontend separately. Build outputs, browser profiles and OCR packs are ignored by Git. Do not deploy arbitrary forks under a shared origin. See [deployment](WEB_DEPLOYMENT.md).
