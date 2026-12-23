import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60000,
  use: {
    actionTimeout: 12000,
    baseURL: "http://127.0.0.1:4189/cam-scanner/",
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 4189 --strictPort",
    url: "http://127.0.0.1:4189/cam-scanner/",
  },
});
