import { test, expect, type Page } from "@playwright/test";

async function chooseExport(page: Page, format = "PDF") {
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export document" });
  await dialog
    .getByRole("radio", { name: new RegExp("^" + format + " ") })
    .check();
  return dialog;
}
async function downloadExport(page: Page, format = "PDF", acknowledge = false) {
  const dialog = await chooseExport(page, format);
  if (acknowledge)
    await dialog.getByLabel("I understand and want to continue").check();
  await dialog.getByRole("button", { name: "Download", exact: true }).click();
}

const appBase =
  process.env.SMARTSCAN_LIVE === "1"
    ? "https://hadifadl.github.io/cam-scanner/"
    : "http://127.0.0.1:4189/cam-scanner/";
test("static hash routes and preferences", async ({ page }) => {
  await page.goto("./#/settings");
  await page.getByLabel("Dark mode").check();
  await page.getByRole("combobox").selectOption("ar");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByLabel("الوضع الداكن")).toBeChecked();
  await page.getByText("المكتبة").click();
  await expect(page.getByRole("heading", { name: "المكتبة" })).toBeVisible();
});
test("library notice links to the edition comparison", async ({ page }) => {
  await page.goto("./");
  const notice = page.getByRole("complementary", { name: "Desktop edition" });
  await expect(notice).toBeVisible();
  await notice.getByRole("link", { name: "Compare editions" }).click();
  await expect(
    page.getByRole("heading", { name: "Compare editions" }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Desktop edition" }),
  ).toBeVisible();
  const profiles = page.getByRole("row", {
    name: /Saved batch processing profiles/,
  });
  await expect(
    profiles.getByRole("img", { name: "Unavailable" }),
  ).toBeVisible();
  await expect(profiles.getByRole("img", { name: "Included" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("table")).toBeVisible();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(notice).toBeVisible();
});
test("import, edit, reload, delete with no uploads", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" || !r.url().startsWith(appBase))
      requests.push(r.url());
  });
  await page.goto("./");
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/eng.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.getByText("Duplicate", { exact: true }).click();
  await page.getByText("Move earlier").click();
  await page.getByText("Rotate", { exact: true }).click();
  await page.getByText("Undo").click();
  await page.getByText("Redo").click();
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Page 2", exact: true }),
  ).toBeVisible();
  await page.getByText("Library", { exact: true }).click();
  await page.getByText("Delete", { exact: true }).click();
  await page
    .getByRole("dialog", { name: "Delete document?" })
    .getByRole("button", { name: "Delete document" })
    .click();
  await expect(page.getByText("Documents · 0")).toBeVisible();
  expect(requests).toEqual([]);
});
test("native PDF preview and restore as copy", async ({ page }) => {
  await page.goto("./");
  await page
    .locator("input[multiple]")
    .setInputFiles("../docs/samples/searchable/eng.pdf");
  await expect(page.locator(".preview canvas")).toBeVisible({ timeout: 12000 });
  const file = page.waitForEvent("download");
  await page.getByText("Back up document").click();
  const path = await (await file).path();
  await page.getByText("Library", { exact: true }).click();
  await page.locator('[accept=".smartscan"]').setInputFiles(path);
  await expect(page.getByText("Documents · 2")).toBeVisible();
});
test("review then warp in a local worker", async ({ page }) => {
  await page.goto("./");
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/eng.png");
  await page.getByText("Detect & crop").click();
  await page.getByLabel("Corner 1").press("ArrowRight", { timeout: 18000 });
  await page.getByText("Apply crop").click();
  await expect(page.locator(".bounds")).toHaveCount(0);
  await expect(page.locator(".preview canvas")).toBeVisible({ timeout: 15000 });
  await page.reload();
  await expect(page.locator(".preview canvas")).toBeVisible({ timeout: 15000 });
});
test("manual crop and optical enhancement survive detector failure", async ({ page }) => {
  await page.route("**/vision.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: 'self.onmessage = () => self.postMessage("failed");',
    }),
  );
  await page.goto("./");
  await page.getByText("Import options", { exact: true }).click();
  await page.getByLabel("Auto Enhance", { exact: true }).uncheck();
  await page.locator("input[multiple]").setInputFiles("../desktop/fixtures/eng.png");
  const preview = page.locator(".preview canvas");
  await expect(preview).toBeVisible();
  const original = await preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await page.getByText("Detect & crop").click();
  const review = page.getByRole("dialog", { name: "Review crop" });
  await expect(review).toBeVisible();
  await expect(review.getByText(/Automatic detection unavailable/)).toBeVisible();
  await review.getByRole("button", { name: "Auto-detect edges" }).click();
  await expect(review.getByText(/Automatic detection unavailable/)).toBeVisible();
  for (let i = 0; i < 20; i++)
    await review.getByLabel("Corner 1").press("ArrowRight");
  await review.getByRole("button", { name: "Apply crop" }).click();
  await expect(review).toHaveCount(0);
  await expect.poll(() => preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).not.toBe(original);
  await page.getByText("Restore original", { exact: true }).click();
  await expect.poll(() => preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).toBe(original);
  await page.getByRole("button", { name: "Auto Enhance page" }).click();
  await expect(page.getByLabel("Enhancement")).toHaveValue("Optical Scan");
  await expect.poll(() => preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).not.toBe(original);
});
test("enhance then merge while preserving native text", async ({ page }) => {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.addPage().drawText("SmartScan native text");
  const { readFile } = await import("node:fs/promises");
  await page.goto("./");
  await page.locator("input[multiple]").setInputFiles([
    {
      name: "scan.png",
      mimeType: "image/png",
      buffer: await readFile("../desktop/fixtures/eng.png"),
    },
    {
      name: "native.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await doc.save()),
    },
  ]);
  await page.getByLabel("Enhancement").selectOption("Optical Scan");
  await expect(page.locator(".preview canvas")).toBeVisible();
  const promise = page.waitForEvent("download", { timeout: 12000 });
  await downloadExport(page);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(await readFile(await (await promise).path())),
  });
  const pdf = await task.promise;
  expect(pdf.numPages).toBe(2);
  expect(
    JSON.stringify(await (await pdf.getPage(2)).getTextContent()),
  ).toContain("SmartScan native text");
  await task.destroy();
});
for (const [lang, word] of [
  ["eng", "Invoice"],
  ["fra", "école"],
  ["ara", "فاتورة"],
  ["eng+ara+fra", "Invoice"],
])
  test("local recognition " + lang, async ({ page }) => {
    const external: string[] = [];
    page.on("request", (r) => {
      if (r.url().startsWith("http") && !r.url().startsWith(appBase))
        external.push(r.url());
    });
    await page.goto("./");
    await page
      .locator("input[multiple]")
      .setInputFiles("../desktop/fixtures/" + lang + ".png");
    await page
      .getByRole("button", { name: "Text recognition", exact: true })
      .click();
    await page.getByLabel("OCR language").selectOption(lang);
    await page.getByText("Recognize page").click();
    await expect(page.getByLabel("Recognized text")).toHaveValue(
      new RegExp(word),
      { timeout: 20000 },
    );
    const expected = lang === "eng" ? "Statement" : word;
    if (lang === "eng") {
      await page.getByText("Correct recognized words", { exact: true }).click();
      const choices = page.getByLabel("Word to review");
      const invoice = choices.getByRole("option", { name: /\. Invoice$/ });
      await choices.selectOption((await invoice.getAttribute("value")) ?? "");
      await page.getByLabel("Corrected word").fill(expected);
      await page.getByRole("button", { name: "Save correction" }).click();
      await expect(page.getByLabel("Recognized text")).toHaveValue(/Statement/);
    }
    await page.reload();
    await expect(page.getByLabel("Recognized text")).toHaveValue(
      new RegExp(expected),
    );
    const download = page.waitForEvent("download", { timeout: 15000 });
    await downloadExport(page, "Searchable PDF");
    const { readFile } = await import("node:fs/promises");
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({
      data: new Uint8Array(await readFile(await (await download).path())),
    });
    const content = await (
      await (await task.promise).getPage(1)
    ).getTextContent();
    await task.destroy();
    expect(
      JSON.stringify(content.items.map((i) => ("str" in i ? i.str : ""))),
    ).toContain(expected);
    await page.getByText("Rotate", { exact: true }).click();
    await expect(page.getByLabel("Recognized text")).toHaveCount(0);
    expect(external).toEqual([]);
  });
test("batch archive has both documents", async ({ page }) => {
  await page.goto("./");
  for (const f of ["ara", "fra"]) {
    await page
      .locator("input[multiple]")
      .setInputFiles("../desktop/fixtures/" + f + ".png");
    await expect(page.locator(".preview canvas")).toBeVisible();
    await page.getByText("Library", { exact: true }).click();
    await page.getByLabel("Select " + f + ".png").check();
  }
  const promise = page.waitForEvent("download");
  await page.getByText("Export 2 selected as ZIP").click();
  const { unzipSync } = await import("fflate");
  const { readFile } = await import("node:fs/promises");
  expect(
    Object.keys(unzipSync(await readFile(await (await promise).path()))),
  ).toHaveLength(2);
});
test("verified cache supports offline reload, recognition and PDF export", async ({
  page,
  context,
}) => {
  await page.goto("./#/settings");
  await page.getByText("Prepare for offline use").click();
  await expect(page.getByText("Offline resources verified")).toBeVisible({
    timeout: 35000,
  });
  await context.setOffline(true);
  await page.reload();
  await page.getByText("Library", { exact: true }).click();
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/ara.png");
  await page
    .getByRole("button", { name: "Text recognition", exact: true })
    .click();
  await page.getByLabel("OCR language").selectOption("ara");
  await page.getByText("Recognize page").click();
  await expect(page.getByLabel("Recognized text")).toHaveValue(/فاتورة/, {
    timeout: 15000,
  });
  const download = page.waitForEvent("download", { timeout: 12000 });
  await downloadExport(page, "Searchable PDF");
  expect(await (await download).failure()).toBeNull();
});
test("narrow viewport editor fits and malformed files are rejected", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("./");
  const input = page.locator("input[multiple]");
  await input.setInputFiles({
    name: "fake.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("invalid"),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Documents · 0")).toBeVisible();
  await input.setInputFiles("../desktop/fixtures/eng.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
test("temporary session does not replace saved documents", async ({ page }) => {
  await page.goto("./");
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/eng.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.getByText("Settings", { exact: true }).click();
  await page.getByLabel("Temporary session").check();
  await page.getByText("Library", { exact: true }).click();
  await expect(page.getByText("Documents · 0")).toBeVisible();
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/ara.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.getByRole("button", { name: "End session" }).click();
  await page
    .getByRole("button", { name: "Discard temporary documents" })
    .click();
  await expect(page.getByText("eng.png", { exact: true })).toBeVisible();
  await page.getByText("Settings", { exact: true }).click();
  await page.getByLabel("Temporary session").check();
  await page.getByText("Library", { exact: true }).click();
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/ara.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.goto("./#/library");
  await page.reload();
  await expect(page.getByText("eng.png", { exact: true })).toBeVisible();
  await expect(page.getByText("ara.png", { exact: true })).toHaveCount(0);
});
test("saved source survives browser process restart", async ({
  playwright,
  browserName,
  baseURL,
}, info) => {
  const launch = () =>
    playwright[browserName].launchPersistentContext(
      info.outputPath("profile"),
      {
        executablePath: process.env.CHROME_PATH,
      },
    );
  const first = await launch();
  try {
    const page = await first.newPage();
    await page.goto(baseURL!);
    await page
      .locator("input[multiple]")
      .setInputFiles("../desktop/fixtures/eng.png");
    await expect(page.locator(".preview canvas")).toBeVisible();
  } finally {
    await first.close();
  }
  const second = await launch();
  try {
    const page = await second.newPage();
    await page.goto(baseURL!);
    await page.getByText("eng.png", { exact: true }).click();
    await expect(page.locator(".preview canvas")).toBeVisible();
  } finally {
    await second.close();
  }
});
test("quota failure leaves original revision unchanged", async ({ page }) => {
  await page.goto("./");
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/eng.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await page.getByText("Duplicate", { exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Page 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Page 2", { exact: true })).toHaveCount(0);
});
test("storage estimates can fail without hiding saved documents", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(StorageManager.prototype, "estimate", {
      value: () =>
        Promise.reject(new DOMException("Unavailable", "NotAllowedError")),
    });
  });
  await page.goto("./");
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/eng.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.goto("./#/library");
  await page.reload();
  await expect(page.getByText("eng.png", { exact: true })).toBeVisible();
  await page.getByText("Storage and restore", { exact: true }).click();
  await expect(
    page.getByText("This browser does not provide a storage estimate."),
  ).toBeVisible();
});
test("fallback preserves shared sources when IndexedDB rejects Blob storage", async ({
  page,
}) => {
  await page.goto("./");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (value?.pages?.[0]?.source instanceof Blob)
        throw new DOMException("Blob unavailable", "DataCloneError");
      return key === undefined
        ? put.call(this, value)
        : put.call(this, value, key);
    };
  });
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/ara.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.getByText("Duplicate", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Page 2", exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Page 2", exact: true }).click();
  await expect(page.locator(".preview canvas")).toBeVisible();
});

for (const scene of ["perspective", "warm paper", "skew", "blank"]) {
  test("automatic scan " + scene, async ({ page }) => {
    await page.goto("./");
    if (scene === "warm paper") {
      await page.getByText("Import options", { exact: true }).click();
      await page.getByLabel("Crop visible page edges").check();
    }
    const png = await page.evaluate((scene) => {
      const c = document.createElement("canvas");
      c.width = 800;
      c.height = 700;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#383332";
      ctx.fillRect(0, 0, 800, 700);
      const paper = ctx.createLinearGradient(0, 0, 800, 0);
      paper.addColorStop(0, scene === "warm paper" ? "#c4a780" : "#aaa");
      paper.addColorStop(1, scene === "warm paper" ? "#eed8b5" : "#eee");
      ctx.fillStyle = paper;
      if (scene === "perspective" || scene === "warm paper") {
        ctx.beginPath();
        ctx.moveTo(130, 55);
        if (scene === "warm paper") ctx.quadraticCurveTo(380, 110, 665, 90);
        else ctx.lineTo(665, 90);
        ctx.lineTo(720, 650);
        ctx.lineTo(85, 620);
        ctx.fill();
      } else ctx.fillRect(0, 0, 800, 700);
      ctx.translate(400, 350);
      ctx.rotate((4 * Math.PI) / 180);
      ctx.fillStyle = scene === "warm paper" ? "#6a5843" : "#222";
      ctx.font = "20px sans-serif";
      if (scene !== "blank")
        for (let y = -190; y < 200; y += 36)
          ctx.fillText("Sample document for scan testing 12345", -200, y);
      return c.toDataURL().split(",")[1];
    }, scene);
    await page.locator("input[multiple]").setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    });
    const preview = page.locator(".preview canvas");
    await expect(preview).toBeVisible({ timeout: 20000 });
    await expect(page.getByLabel("Enhancement")).toHaveValue(
      scene === "blank" ? "Original" : "Optical Scan",
    );
    if (scene === "perspective" || scene === "warm paper") {
      await expect(page.getByText("Perspective corrected")).toBeVisible();
      const width = await preview.evaluate((c: HTMLCanvasElement) => c.width);
      expect(width).toBeGreaterThan(610);
      expect(width).toBeLessThan(650);
      if (scene === "warm paper") {
        const { white, ink } = await preview.evaluate(
          (c: HTMLCanvasElement) => {
            const pixels = c
              .getContext("2d")!
              .getImageData(0, 0, c.width, c.height).data;
            let white = 0;
            let ink = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
              if (Math.min(r, g, b) >= 248) white++;
              if (Math.max(r, g, b) <= 110) ink++;
            }
            return { white: white / (c.width * c.height), ink };
          },
        );
        // Leave room for differences in canvas text rasterization.
        expect(white).toBeGreaterThan(0.68);
        expect(ink).toBeGreaterThan(1000);
      }
    } else if (scene === "skew")
      await expect(page.getByText(/Straightened -4/)).toBeVisible();
    await page.getByText("Restore original").click();
    await expect(preview).toHaveAttribute("width", "800");
  });
}

test("alternate PDF rendering and matched paper size", async ({ page }) => {
  const { PDFDocument, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (const angle of [0, 0.024]) {
    const paper = doc.addPage(angle ? [595, 841] : [612, 792]);
    for (const y of [125, 657])
      paper.drawLine({
        start: { x: 60, y },
        end: { x: 552, y: y + 492 * angle },
        thickness: 1.5,
        color: rgb(0.4, 0.4, 0.4),
      });
    for (let y = 200; y < 590; y += 40)
      paper.drawText("Printed test sheet 12345", { x: 100, y });
  }
  let blocked = false;
  await page.route(/\/assets\/pdf-[^/]+\.js$/, (route) => {
    blocked = true;
    return route.abort();
  });
  await page.goto("./");
  await page.locator("input[multiple]").setInputFiles({
    name: "example.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  });
  await expect(page.locator(".preview canvas")).toBeVisible();
  expect(blocked).toBe(true);
  await page.getByText("Page 2", { exact: true }).click();
  await expect(page.locator(".preview canvas")).toHaveAttribute(
    "width",
    /106[01]/,
  );
  const download = page.waitForEvent("download", { timeout: 35000 });
  await downloadExport(page, "Match page 1 letterhead", true);
  const { readFile } = await import("node:fs/promises");
  const output = await PDFDocument.load(
    await readFile(await (await download).path()),
  );
  expect(output.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
});

test("single scanned PDF auto straightens, preserves paper size and keeps native neighbor", async ({
  page,
}) => {
  const { PDFDocument, PDFName } = await import("pdf-lib");
  await page.goto("./");
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 780;
    c.height = 1100;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fafafa";
    g.fillRect(0, 0, 780, 1100);
    g.translate(390, 550);
    g.rotate((1.34 * Math.PI) / 180);
    g.font = "16px serif";
    g.fillStyle = "#444";
    for (let i = -400; i <= 270; i += 23)
      g.fillText(
        "Small scan on paper with text across a line of synthetic data. Document 1234.",
        -310,
        i,
      );
    g.fillStyle = "#1697ad";
    g.fillRect(-310, -460, 70, 34);
    return c.toDataURL().split(",")[1];
  });
  const source = await PDFDocument.create();
  const scan = source.addPage([595, 841]);
  scan.drawImage(await source.embedPng(png), { width: 595, height: 841 });
  source.catalog.set(
    PDFName.of("OpenAction"),
    source.context.obj([scan.ref, "Fit"]),
  );
  source.addPage([612, 792]).drawText("Keep this native");
  await page.locator("input[multiple]").setInputFiles({
    name: "pages.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await source.save()),
  });
  const status = page.getByText(/Straightened/);
  await expect(status).toBeVisible();
  expect(
    Math.abs(parseFloat((await status.innerText()).split(" ")[1]) + 1.34),
  ).toBeLessThan(0.2);
  await page.getByText("Page 2", { exact: true }).click();
  await expect(page.getByText("Native PDF")).toBeVisible();
  const file = page.waitForEvent("download", { timeout: 40000 });
  await downloadExport(page, "PDF", true);
  const { readFile } = await import("node:fs/promises");
  const out = await PDFDocument.load(await readFile(await (await file).path()));
  expect(out.getPage(0).getSize()).toEqual({ width: 595, height: 841 });
  expect(out.getPage(1).node.Resources()?.has(PDFName.of("Font"))).toBe(true);
  expect(out.catalog.get(PDFName.of("OpenAction"))).toBeUndefined();
});

test("camera permission failure leaves file import available", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: () => Promise.reject(new Error("denied")) },
    }),
  );
  await page.goto("./");
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await expect(page.getByText(/Camera unavailable/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByRole("button", { name: "Import files", exact: true }),
  ).toBeEnabled();
});
test("camera reviews and retakes a page before importing and stopping the stream", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Synthetic camera uses canvas captureStream in Chromium",
  );
  await page.addInitScript(() => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 720;
    const ctx = c.getContext("2d")!;
    function paint() {
      ctx.fillStyle = "#302920";
      ctx.fillRect(0, 0, 800, 720);
      ctx.fillStyle = "#eee";
      ctx.fillRect(110, 60, 580, 600);
      ctx.font = "20px sans-serif";
      ctx.fillStyle = "#222";
      for (let i = 120; i < 600; i += 28)
        ctx.fillText("Document camera 1234 sample capture", 150, i);
    }
    paint();
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          const stream = c.captureStream(10);
          const timer = setInterval(() => {
            paint();
            if (!stream.active) {
              clearInterval(timer);
              document.title = "Camera stopped";
            }
          }, 100);
          return stream;
        },
      },
    });
  });
  await page.goto("./");
  await page.setViewportSize({ width: 360, height: 640 });
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Review capture" });
  const preview = review.getByRole("img", { name: "Captured page preview" });
  await expect(preview).toBeVisible({ timeout: 30000 });
  await expect
    .poll(() => preview.evaluate((node: HTMLImageElement) => node.naturalWidth))
    .toBeGreaterThan(0);
  expect(
    await review.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  const firstPhoto = await preview.getAttribute("src");
  await expect(review.getByRole("button", { name: "Keep page" })).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Import 1 captured" }),
  ).toHaveCount(0);
  await review.getByRole("button", { name: "Retake" }).click();
  expect(
    await page.evaluate(
      (url) =>
        fetch(url!).then(
          () => true,
          () => false,
        ),
      firstPhoto,
    ),
  ).toBe(false);
  await page.getByRole("button", { name: "Capture now" }).click();
  await review.getByRole("button", { name: "Keep page" }).click();
  const accept = page.getByRole("button", { name: "Import 1 captured" });
  await expect(accept).toBeVisible({ timeout: 30000 });
  await accept.click();
  await expect(page.locator(".preview canvas")).toBeVisible({ timeout: 20000 });
  await expect(page).toHaveTitle("Camera stopped");
});

test("sideways dense scanned text returns upright", async ({ page }) => {
  await page.goto("./");
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1100;
    c.height = 800;
    const g = c.getContext("2d")!;
    g.fillStyle = "white";
    g.fillRect(0, 0, 1100, 800);
    g.translate(1100, 0);
    g.rotate(Math.PI / 2);
    g.fillStyle = "#111";
    g.font = "20px serif";
    for (let y = 80; y < 1040; y += 27)
      g.fillText(
        "Every printed page contains several readable words for orientation testing.",
        60,
        y,
      );
    return c.toDataURL().split(",")[1];
  });
  await page.locator("input[multiple]").setInputFiles({
    name: "sideways.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await expect(page.locator(".preview canvas")).toHaveAttribute(
    "height",
    "1100",
    { timeout: 30000 },
  );
});

test("first-run library, rename and safe deletion dialogs", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.getByText("No documents yet")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Import files" }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Auto Enhance", { exact: true }),
  ).not.toBeVisible();
  await page.getByText("Import options", { exact: true }).click();
  await expect(page.getByLabel("Auto Enhance", { exact: true })).toBeChecked();
  await page.getByLabel("Auto Enhance", { exact: true }).uncheck();
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/eng.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  const rename = page.getByRole("dialog", { name: "Rename document" });
  await rename.getByLabel("Document name").fill("Travel records");
  await rename.getByRole("button", { name: "Save name" }).click();
  await expect(
    page.getByRole("heading", { name: "Travel records" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Duplicate" }).click();
  await page.getByRole("button", { name: "Remove page", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Remove page?" })
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(page.getByRole("button", { name: "Page 2" })).toBeVisible();
  await page.getByRole("button", { name: "Remove page", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Remove page?" })
    .getByRole("button", { name: "Remove page" })
    .click();
  await expect(page.getByRole("button", { name: "Page 2" })).toHaveCount(0);
  await page.getByRole("link", { name: "Back to library" }).click();
  await page.getByRole("searchbox", { name: "Search" }).fill("missing");
  await expect(page.getByText("No matching documents")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Delete document?" });
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByRole("link", { name: "Travel records" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await confirm.getByRole("button", { name: "Delete document" }).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
});

test("export is discoverable before OCR and downloads the requested format on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("./");
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/eng.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  const dialog = await chooseExport(page, "Searchable PDF");
  await expect(dialog.getByText(/1 page needs text recognition/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Download" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Go to text recognition" }).click();
  await expect(
    page.getByRole("button", { name: "Recognize all" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Text recognition" }),
  ).toBeFocused();
  const image = page.waitForEvent("download");
  await downloadExport(page, "PNG");
  expect((await image).suggestedFilename()).toBe("eng-1.png");
  const pdf = page.waitForEvent("download");
  await downloadExport(page);
  expect((await pdf).suggestedFilename()).toBe("eng.pdf");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("export warns before flattening an edited native PDF", async ({
  page,
}) => {
  await page.goto("./");
  await page
    .locator("input[multiple]")
    .setInputFiles("../docs/samples/searchable/eng.pdf");
  await expect(page.locator(".preview canvas")).toBeVisible();
  let dialog = await chooseExport(page);
  await expect(dialog.getByRole("button", { name: "Download" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.getByLabel("Enhancement").selectOption("Optical Scan");
  const exportButton = page.getByRole("button", {
    name: "Export",
    exact: true,
  });
  await expect(exportButton).toBeEnabled();
  await exportButton.press("Enter");
  dialog = page.getByRole("dialog", { name: "Export document" });
  await dialog.getByRole("radio", { name: /^PDF / }).check();
  await expect(
    dialog.getByText(/lose selectable text and vectors/),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Download" })).toBeDisabled();
  await dialog.getByLabel("I understand and want to continue").check();
  await expect(dialog.getByRole("button", { name: "Download" })).toBeEnabled();
  await dialog.getByRole("radio", { name: /^Extract page/ }).check();
  await expect(dialog.getByRole("button", { name: "Download" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(exportButton).toBeFocused();
  const again = await chooseExport(page);
  await expect(again.getByRole("button", { name: "Download" })).toBeDisabled();
  await again.getByRole("button", { name: "Cancel" }).click();
});

test("unified export retains page extraction, split ZIP and JPEG", async ({
  page,
}) => {
  const { PDFDocument } = await import("pdf-lib");
  const { unzipSync } = await import("fflate");
  const { readFile } = await import("node:fs/promises");
  await page.goto("./");
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/eng.png");
  await expect(page.locator(".preview canvas")).toBeVisible();
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.getByRole("button", { name: "Page 2" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const navigation = page.getByRole("group", { name: "Page navigation" });
  await expect(navigation.getByText("Page 2 of 2")).toBeVisible();
  await navigation
    .getByRole("button", { name: "Previous page" })
    .press("Enter");
  await expect(
    page.getByRole("button", { name: "Page 1", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await navigation.getByRole("button", { name: "Next page" }).press("Enter");
  await expect(navigation.getByText("Page 2 of 2")).toBeVisible();
  const single = page.waitForEvent("download");
  await downloadExport(page, "Extract page");
  expect((await single).suggestedFilename()).toBe("eng-2.pdf");
  expect(
    (
      await PDFDocument.load(await readFile(await (await single).path()))
    ).getPageCount(),
  ).toBe(1);
  const archive = page.waitForEvent("download");
  await downloadExport(page, "Split ZIP");
  const files = unzipSync(await readFile(await (await archive).path()));
  expect(Object.keys(files)).toEqual(["1.pdf", "2.pdf"]);
  for (const bytes of Object.values(files))
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  const jpeg = page.waitForEvent("download");
  await downloadExport(page, "JPEG");
  expect((await jpeg).suggestedFilename()).toBe("eng-2.jpeg");
  const bytes = await readFile(await (await jpeg).path());
  expect([...bytes.subarray(0, 2)]).toEqual([255, 216]);
});

test("Arabic workspace has named editor actions and a keyboard skip link", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#/settings");
  await page.getByLabel("Language").selectOption("ar");
  await page.getByRole("link", { name: "المكتبة", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const skip = page.getByRole("link", { name: "الانتقال إلى المحتوى" });
  await skip.focus();
  await skip.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  const motion = await page
    .locator(".brand-mark")
    .evaluate((node) => getComputedStyle(node, "::after").animationName);
  expect(motion).toBe("none");
  await page
    .locator("input[multiple]")
    .setInputFiles("../desktop/fixtures/eng.png");
  await expect(page.getByRole("img", { name: "معاينة المستند" })).toBeVisible();
  const exportButton = page.getByRole("button", { name: "تصدير", exact: true });
  await exportButton.press("Enter");
  const dialog = page.getByRole("dialog", { name: "تصدير المستند" });
  await expect(
    dialog.getByRole("radio", { name: /PDF قابل للبحث/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(exportButton).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("French guide serves the synthetic sample locally", async ({ page }) => {
  await page.goto("./#/settings");
  await page.getByLabel("Language").selectOption("fr");
  await page.getByRole("link", { name: "Fonctionnement" }).click();
  await expect(
    page.getByRole("heading", { name: "Numériser un exemple" }),
  ).toBeVisible();
  const preview = page.getByRole("img", { name: "Document fictif" });
  await expect
    .poll(() =>
      preview.evaluate((node) => (node as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  const sample = page.getByRole("link", {
    name: "Télécharger l’image d’exemple",
  });
  const response = await page.request.get(
    new URL((await sample.getAttribute("href"))!, page.url()).href,
  );
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("image/png");
});
