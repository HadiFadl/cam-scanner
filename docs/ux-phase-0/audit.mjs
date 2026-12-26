import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(resolve("web/package.json"));
const { chromium, expect } = require("@playwright/test");
const mode = process.argv[2];
assert.ok(
  ["capture", "measure", "keyboard"].includes(mode),
  "Use capture, measure or keyboard",
);
const out = resolve(process.argv[3] ?? "build/ux-phase-0");
const shots = join(out, "screenshots");
mkdirSync(shots, { recursive: true });
const viewport = { width: 1440, height: 900 };
const env = { ...process.env, TESSDATA_PREFIX: resolve("build/kit") };
const desktopPort = process.env.UX_DESKTOP_PORT || "8181";
const webPort = process.env.UX_WEB_PORT || "8182";
let desktop = "http://127.0.0.1:" + desktopPort + "/";
const web = "http://127.0.0.1:" + webPort + "/cam-scanner/";
const files = ["eng", "fra", "ara"].map((lang) =>
  resolve("desktop/fixtures", lang + ".png"),
);
const bad = join(out, "invalid.pdf");
writeFileSync(bad, "Synthetic invalid PDF\n");
const button = (p, name) => p.getByRole("button", { name, exact: true });
const set = (p, name) => p.getByRole("link", { name, exact: true });
const pdfCheck = (path, pages) =>
  execFileSync(".venv/bin/python", [
    "-c",
    "import sys; from pypdf import PdfReader; assert len(PdfReader(sys.argv[1], strict=True).pages) == int(sys.argv[2])",
    path,
    String(pages),
  ]);
const profiles = new WeakMap();

function start(cmd, args, cwd = ".", more = {}) {
  return spawn(cmd, args, { cwd, env: { ...env, ...more }, stdio: "ignore" });
}

async function waitFor(url, child) {
  for (let i = 0; i < 180; i++) {
    assert.equal(child.exitCode, null, "Server exited");
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await delay(100);
  }
  throw Error("Server unavailable: " + url);
}

async function stop(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((done) => {
    child.once("exit", done);
    child.kill();
  });
}

async function startDesktop(theme) {
  const data = mkdtempSync(join(out, "desktop-"));
  const args = process.env.UX_DESKTOP_BUNDLE
    ? [
        "-c",
        `import sys
from pathlib import Path

import uvicorn
from cam_scanner.web.app import create_app

app = create_app(frontend=Path(sys.argv[2]))
uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]), access_log=False)`,
        desktopPort,
        resolve(process.env.UX_DESKTOP_BUNDLE),
      ]
    : [
        "-m",
        "uvicorn",
        "cam_scanner.web.app:app",
        "--port",
        desktopPort,
        "--host",
        "127.0.0.1",
        "--no-access-log",
      ];
  const child = start(".venv/bin/python", args, ".", { SMARTSCAN_DATA: data });
  await waitFor(desktop + "api/v1/ready", child);
  const url = desktop + "api/v1/settings";
  const { values } = await (await fetch(url)).json();
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-SmartScan": "1" },
    body: JSON.stringify({
      ...values,
      theme,
      automatic: false,
      preset: "original",
    }),
  });
  assert.ok(response.ok);
  return child;
}

async function startBrowser() {
  const profile = mkdtempSync(join(out, "browser-"));
  const browser = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    locale: "en-US",
  });
  profiles.set(browser, profile);
  return browser;
}

function sampleRss(browser, backend) {
  const profile = profiles.get(browser);
  const rows = execFileSync("ps", ["-eo", "pid=,ppid=,rss=,args="], {
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line))
    .filter(Boolean);
  const roots = new Set(
    rows
      .filter(
        (line) =>
          line[4].includes("--user-data-dir=" + profile) &&
          !line[4].includes("--type="),
      )
      .map((line) => line[1]),
  );
  if (backend) roots.add(String(backend.pid));
  let changed;
  do {
    changed = false;
    for (const line of rows)
      if (roots.has(line[2]) && !roots.has(line[1])) {
        roots.add(line[1]);
        changed = true;
      }
  } while (changed);
  return (
    rows
      .filter((line) => roots.has(line[1]))
      .reduce((sum, line) => sum + Number(line[3]), 0) / 1024
  );
}

async function observeWorkers(page) {
  await page.addInitScript(() => {
    const timings = (window.uxWorkerTimings = []);
    const postMessage = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (payload, ...rest) {
      const action =
        payload?.action === "recognize"
          ? "ocr"
          : payload?.image &&
              Math.max(payload.image.width, payload.image.height) > 96 &&
              payload.mode === "Optical Scan"
            ? "optical"
            : null;
      if (action) {
        const start = performance.now();
        const receive = ({ data }) => {
          if (
            action === "ocr" &&
            (data.action !== "recognize" || data.status !== "resolve")
          )
            return;
          timings.push({ action, ms: performance.now() - start });
          this.removeEventListener("message", receive);
        };
        this.addEventListener("message", receive);
      }
      return Reflect.apply(postMessage, this, [payload, ...rest]);
    };
  });
}

async function startPackaged(theme) {
  const config = mkdtempSync(join(out, "electron-"));
  for (const name of ["SmartScan", "smartscan"]) {
    const prefs = join(config, name);
    mkdirSync(prefs);
    writeFileSync(
      join(prefs, "window.json"),
      JSON.stringify({ width: 700, height: 731 }),
    );
  }
  const child = start(
    resolve("build/SmartScan/SmartScan"),
    ["--disable-setuid-sandbox", "--remote-debugging-port=9227"],
    ".",
    { XDG_CONFIG_HOME: config },
  );
  try {
    await waitFor("http://127.0.0.1:9227/json/version", child);
    const browser = await chromium.connectOverCDP("http://127.0.0.1:9227");
    const context = browser.contexts()[0];
    const page = context.pages()[0] ?? (await context.waitForEvent("page"));
    await page.waitForURL(/^http:\/\/127\.0\.0\.1:/);
    await page.getByRole("heading", { name: "Document library" }).waitFor();
    desktop = new URL("/", page.url()).href;
    await page.evaluate(async (theme) => {
      const url = "/api/v1/settings";
      const { values } = await (await fetch(url)).json();
      const result = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-SmartScan": "1" },
        body: JSON.stringify({
          ...values,
          theme,
          automatic: false,
          preset: "original",
        }),
      });
      if (!result.ok)
        throw Error("Could not set packaged workspace preferences");
    }, theme);
    return { child, page };
  } catch (error) {
    await stop(child);
    throw error;
  }
}

async function openLibrary(page, edition) {
  await page.goto(edition === "desktop" ? desktop : web);
  await page
    .getByRole("heading", {
      name: edition === "desktop" ? "Document library" : "Library",
      exact: true,
    })
    .waitFor();
}

async function paint(page, edition) {
  const beforeVisible = performance.now();
  if (edition === "web") await page.locator(".preview canvas").waitFor();
  else {
    await expect(button(page, "Export")).toBeEnabled({ timeout: 25000 });
    await page.locator(".surface img").first().waitFor();
  }
  const visibleMs = performance.now() - beforeVisible;
  await page.evaluate(async () => {
    const visible = [...document.images].filter(
      (image) => image.getClientRects().length,
    );
    await Promise.all(visible.map((image) => image.decode().catch(() => {})));
    await new Promise((finish) =>
      requestAnimationFrame(() => requestAnimationFrame(finish)),
    );
  });
  return { visibleMs, settleMs: performance.now() - beforeVisible - visibleMs };
}

async function readyToImport(page, edition) {
  if (edition === "web") {
    const options = page.getByText("Import options", { exact: true });
    const toggle = page.getByLabel("Auto Enhance", { exact: true });
    if (!(await toggle.isVisible())) await options.click();
    await toggle.uncheck();
  }
}

async function startImport(page, edition, input) {
  await page
    .locator(edition === "web" ? "input[multiple]" : "input[type=file]")
    .first()
    .setInputFiles(input);
}

async function submitImport(page, edition) {
  if (edition === "desktop") {
    await button(page.getByRole("dialog"), "Import files").click();
  }
}

async function enhance(page, edition) {
  if (edition === "web") {
    await page.locator(".preview canvas").evaluate((canvas) => {
      canvas.dataset.before = "yes";
    });
    await page.getByLabel("Enhancement").selectOption("Optical Scan");
    await page.locator(".preview canvas:not([data-before])").waitFor();
  } else {
    const preset = button(page, "Optical Scan");
    if (!(await preset.isVisible())) await button(page, "Enhance").click();
    await Promise.all([
      page.waitForResponse(
        (r) => /\/process\?/.test(r.url()) && r.request().method() === "POST",
      ),
      preset.click(),
    ]);
  }
  await paint(page, edition);
}

async function openOcr(page, edition) {
  if (edition === "web") {
    await button(page, "Text recognition").click();
    await page.getByLabel("OCR language").selectOption("eng");
  } else {
    await button(page, "Recognize text").click();
    await page.getByRole("dialog").getByLabel("Text layout").selectOption("6");
  }
}

async function recognize(page, edition) {
  if (edition === "web") {
    await button(page, "Recognize page").click();
    await expect(page.getByLabel("Recognized text")).toHaveValue(/Invoice/i, {
      timeout: 25000,
    });
  } else {
    await button(page.getByRole("dialog"), "Recognize text").click();
    await expect(page.locator(".transcript")).toContainText(/Invoice/i, {
      timeout: 25000,
    });
    await expect(
      button(page.getByRole("dialog"), "Recognize text"),
    ).toBeEnabled();
  }
}

async function exportPdf(page, edition, n) {
  const dialog = page.getByRole("dialog");
  if (edition === "web") {
    await dialog.getByRole("radio", { name: /^PDF / }).check();
    const file = page.waitForEvent("download");
    await button(dialog, "Download").click();
    return (await file).path();
  }
  await button(dialog, "Export " + n + " page" + (n === 1 ? "" : "s")).click();
  const file = page.waitForEvent("download");
  await page.getByText("Download", { exact: true }).click();
  return (await file).path();
}

const evidence = [];
async function capture(edition, width, height, theme) {
  const packaged = edition === "desktop" && process.env.UX_PACKAGED === "1";
  const installed = packaged ? await startPackaged(theme) : undefined;
  const child = packaged
    ? installed.child
    : edition === "desktop"
      ? await startDesktop(theme)
      : undefined;
  const browser = packaged ? undefined : await startBrowser();
  const evidenceEdition = packaged ? "desktop-packaged" : edition;
  try {
    const page = packaged ? installed.page : browser.pages()[0];
    page.setDefaultTimeout(20000);
    if (!packaged) await page.setViewportSize({ width, height });
    if (edition === "web")
      await page.addInitScript((value) => {
        localStorage.smartscanTheme = value;
      }, theme);
    async function shot(state) {
      await page.evaluate(() => document.fonts.ready);
      evidence.push({
        edition: evidenceEdition,
        width,
        height,
        theme,
        state,
        ...(await page.evaluate(() => ({
          viewportWidth: innerWidth,
          viewportHeight: innerHeight,
          documentWidth: document.documentElement.scrollWidth,
          documentHeight: document.documentElement.scrollHeight,
          heading: document.querySelector("main h1, h1")?.textContent,
        }))),
      });
      await page.screenshot({
        path: join(
          shots,
          `${evidenceEdition}-${width}x${height}-${theme}-${state}.jpg`,
        ),
        type: "jpeg",
        quality: 86,
        animations: "disabled",
      });
    }
    await openLibrary(page, edition);
    if (edition === "web") await page.getByText("No documents yet").waitFor();
    await shot("empty");
    await readyToImport(page, edition);
    if (edition === "web") await shot("import");
    await startImport(page, edition, files);
    if (edition === "desktop") {
      await page.getByRole("dialog", { name: "New document" }).waitFor();
      await shot("import");
    }
    await submitImport(page, edition);
    await paint(page, edition);
    await shot("editor");

    if (edition === "desktop") {
      await button(page, "Crop").click();
      await button(page, "Top left corner").press("ArrowRight");
    } else {
      await button(page, "Detect & crop").click();
      await page.getByLabel("Corner 1").press("ArrowRight");
    }
    await shot("crop");
    await button(page, "Apply crop").click();
    await paint(page, edition);
    await enhance(page, edition);
    if (edition === "desktop") {
      await button(page, "Compare").click();
      await page.getByLabel("Comparison mode").selectOption("Side by side");
    } else {
      await button(page, "View original").click();
    }
    await paint(page, edition);
    await shot("comparison");
    if (edition === "desktop") {
      await page.getByLabel("Comparison mode").selectOption("Enhanced");
    } else {
      await button(page, "Edited").click();
    }
    await openOcr(page, edition);
    await recognize(page, edition);
    if (edition === "web")
      await page.getByLabel("Recognized text").scrollIntoViewIfNeeded();
    await shot("ocr");
    if (edition === "desktop") await page.keyboard.press("Escape");
    await button(page, "Export").click();
    await page.getByRole("dialog").waitFor();
    await shot("export");
    await page.keyboard.press("Escape");

    await openLibrary(page, edition);
    if (edition === "web") await page.getByLabel("Select eng.png").waitFor();
    else await page.getByText("eng", { exact: true }).first().waitFor();
    await shot("library");
    if (edition === "web") {
      await page.getByLabel("Select eng.png").check();
      await page.getByText(/Export 1 selected as ZIP/).waitFor();
    } else {
      await page.goto(desktop + "#/batches");
      await button(page, "Manage").waitFor();
    }
    await shot("batch");
    await page.goto((edition === "web" ? web : desktop) + "#/settings");
    await page
      .getByRole("heading", { name: "Settings", exact: true })
      .waitFor();
    await shot("settings");
    await openLibrary(page, edition);
    await startImport(page, edition, bad);
    await submitImport(page, edition);
    await page.getByRole("alert").waitFor();
    await shot("error");
    console.log("Captured", edition, width, height, theme);
  } finally {
    await browser?.close();
    await stop(child);
  }
}

async function keyboard(edition) {
  const child = edition === "desktop" ? await startDesktop("light") : undefined;
  const browser = await startBrowser();
  try {
    const page = browser.pages()[0];
    await openLibrary(page, edition);
    const importButton = button(page, "Import files");
    if (edition === "web") {
      await readyToImport(page, edition);
      await expect(importButton).toBeEnabled();
      await importButton.focus();
    }
    const chooser = page.waitForEvent("filechooser");
    await page.keyboard.press(edition === "web" ? "Enter" : "Control+o");
    await (await chooser).setFiles(files[0]);
    if (edition === "desktop") {
      await button(page.getByRole("dialog"), "Import files").press("Enter");
    }
    await paint(page, edition);
    const exportButton = button(page, "Export");
    await exportButton.focus();
    await expect(exportButton).toBeFocused();
    await exportButton.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Export document" });
    await expect(dialog).toBeVisible();
    assert.match(await dialog.ariaSnapshot(), /dialog "Export document"/);
    assert.ok(
      await dialog.evaluate((element) =>
        element.contains(document.activeElement),
      ),
    );
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    const focusAfterEscape = await page.evaluate(() => ({
      tag: document.activeElement?.tagName,
      label:
        document.activeElement?.getAttribute("aria-label") ??
        document.activeElement?.textContent?.trim().slice(0, 80),
    }));
    const returnsFocus = await exportButton.evaluate(
      (element) => element === document.activeElement,
    );
    await exportButton.press("Enter");
    const name = edition === "web" ? "Download" : "Export 1 page";
    if (edition === "desktop") await button(dialog, name).press("Enter");
    const download = page.waitForEvent("download");
    const control =
      edition === "web"
        ? button(dialog, name)
        : page.getByText("Download", { exact: true });
    await control.press("Enter");
    pdfCheck(await (await download).path(), 1);
    const result = {
      edition,
      keyboardImport: true,
      accessibleDialog: true,
      keyboardPdfDownload: true,
      returnsFocus,
      focusAfterEscape,
    };
    console.log(JSON.stringify(result));
    return result;
  } finally {
    await browser.close();
    await stop(child);
  }
}

async function measure(edition, n, cache) {
  const rows = [];
  let child, browser;
  try {
    const repetitions = Number(process.env.UX_TRIALS || 5);
    for (let i = 0; i < repetitions + (cache === "warm" ? 1 : 0); i++) {
      if (!browser) {
        child = edition === "desktop" ? await startDesktop("light") : undefined;
        browser = await startBrowser();
        if (edition === "web") await observeWorkers(browser.pages()[0]);
      }
      const page = browser.pages()[0];
      page.setDefaultTimeout(25000);
      await openLibrary(page, edition);
      await readyToImport(page, edition);
      const row = {
        edition,
        pages: n,
        cache,
        repetition: cache === "warm" ? i : i + 1,
      };
      let peak = sampleRss(browser, child);
      const sampler = setInterval(() => {
        peak = Math.max(peak, sampleRss(browser, child));
      }, 200);
      try {
        const begin = performance.now();
        await startImport(page, edition, files.slice(0, n));
        await submitImport(page, edition);
        row.importInputMs = performance.now() - begin;
        const preview = await paint(page, edition);
        row.importMs = performance.now() - begin;
        row.importVisibleMs = preview.visibleMs;
        row.importSettleMs = preview.settleMs;
        if (edition === "web")
          await page.evaluate(() => {
            window.uxWorkerTimings.length = 0;
          });
        const startEnhance = performance.now();
        await enhance(page, edition);
        row.enhanceMs = performance.now() - startEnhance;
        let desktopPage;
        if (edition === "desktop") {
          const key = page.url().split("/").pop();
          const doc = await (
            await page.request.get(desktop + "api/v1/documents/" + key)
          ).json();
          desktopPage = doc.pages[0];
          row.desktopScanMs = desktopPage.result?.duration_ms ?? null;
        } else {
          row.webOpticalWorkerMs = await page.evaluate(
            () =>
              window.uxWorkerTimings.find((entry) => entry.action === "optical")
                ?.ms ?? null,
          );
        }
        await openOcr(page, edition);
        const startOCR = performance.now();
        await recognize(page, edition);
        row.ocrMs = performance.now() - startOCR;
        if (desktopPage) {
          const result = await (
            await page.request.get(
              desktop + "api/v1/pages/" + desktopPage.id + "/ocr",
            )
          ).json();
          row.desktopOcrMs = result.ms ?? null;
        } else {
          row.webOcrWorkerMs = await page.evaluate(
            () =>
              window.uxWorkerTimings.find((entry) => entry.action === "ocr")
                ?.ms ?? null,
          );
        }
        if (edition === "desktop") await page.keyboard.press("Escape");
        await button(page, "Export").click();
        const startExport = performance.now();
        const path = await exportPdf(page, edition, n);
        row.exportMs = performance.now() - startExport;
        pdfCheck(path, n);
        row.peakTreeRssMiB = Math.round(
          Math.max(peak, sampleRss(browser, child)),
        );
        row.actions = edition === "desktop" ? 10 : 8;
        row.failures = 0;
      } finally {
        clearInterval(sampler);
      }
      if (cache === "cold" || i > 0) rows.push(row);
      console.log(JSON.stringify(row));
      if (cache === "cold") {
        await browser.close();
        browser = undefined;
        await stop(child);
        child = undefined;
      }
    }
  } finally {
    await browser?.close();
    await stop(child);
  }
  return rows;
}

const webServer =
  process.env.UX_EDITION === "desktop"
    ? undefined
    : start(
        process.execPath,
        [
          "node_modules/vite/bin/vite.js",
          "preview",
          "--host",
          "127.0.0.1",
          "--port",
          webPort,
          "--strictPort",
          ...(process.env.UX_WEB_BUNDLE
            ? ["--outDir", resolve(process.env.UX_WEB_BUNDLE)]
            : []),
        ],
        "web",
      );
try {
  if (webServer) await waitFor(web, webServer);
  const onlyEdition = process.env.UX_EDITION;
  const editions = ["desktop", "web"].filter(
    (edition) => !onlyEdition || onlyEdition === edition,
  );
  if (mode === "capture") {
    for (const edition of editions) {
      const sizes =
        edition === "web"
          ? [
              [1440, 900],
              [1024, 768],
              [360, 800],
              [390, 844],
            ]
          : process.env.UX_PACKAGED === "1"
            ? [[700, 731]]
            : [
                [1440, 900],
                [1024, 768],
              ];
      for (const [width, height] of sizes)
        for (const theme of ["light", "dark"]) {
          if (process.env.UX_WIDTH && width !== Number(process.env.UX_WIDTH))
            continue;
          await capture(edition, width, height, theme);
          writeFileSync(
            join(out, "visual.json"),
            JSON.stringify(evidence, null, 2) + "\n",
          );
        }
    }
  } else if (mode === "keyboard") {
    const results = [];
    for (const edition of editions) results.push(await keyboard(edition));
    writeFileSync(
      join(out, "keyboard.json"),
      JSON.stringify(results, null, 2) + "\n",
    );
    if (results.some((result) => !result.returnsFocus)) process.exitCode = 1;
  } else {
    const rows = [];
    const groups = process.env.UX_GROUPS?.split(",");
    for (const edition of editions)
      for (const n of [1, 3])
        for (const cache of ["cold", "warm"]) {
          if (groups && !groups.includes(`${edition}/${n}/${cache}`)) continue;
          rows.push(...(await measure(edition, n, cache)));
          writeFileSync(
            join(out, "measurements.json"),
            JSON.stringify(rows, null, 2) + "\n",
          );
        }
  }
} finally {
  await stop(webServer);
}
