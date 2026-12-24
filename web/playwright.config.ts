import { defineConfig } from "@playwright/test";
const live = process.env.SMARTSCAN_LIVE === "1";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  expect: { timeout: 15000 },
  timeout: 60000,
  use: {
    actionTimeout: 12000,
    baseURL: live
      ? "https://hadifadl.github.io/cam-scanner/"
      : "http://127.0.0.1:4189/cam-scanner/",
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
  webServer: live
    ? undefined
    : {
        command: "npx vite preview --host 127.0.0.1 --port 4189 --strictPort",
        url: "http://127.0.0.1:4189/cam-scanner/",
      },
});
