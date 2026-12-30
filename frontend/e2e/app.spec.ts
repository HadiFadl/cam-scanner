import { test, expect, type Page } from "@playwright/test";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { once } from "node:events";
const dir = mkdtempSync(tmpdir() + "/smartscan-"),
  photo = resolve("../docs/samples/input.png");
let server: ChildProcess;
function py(code: string) {
  return execFileSync(
    ".venv/bin/python",
    [
      "-c",
      `from pathlib import Path
from pypdf import PdfReader
d=Path('${dir}')
` + code,
    ],
    { cwd: ".." },
  ).toString();
}
async function start() {
  const launched = performance.now();
  server = spawn(
    ".venv/bin/python",
    [
      "-m",
      "uvicorn",
      "cam_scanner.web.app:app",
      "--port",
      "8127",
      "--no-access-log",
    ],
    {
      cwd: "..",
      env: { ...process.env, SMARTSCAN_DATA: dir + "/storage" },
      stdio: "inherit",
    },
  );
  await expect
    .poll(() =>
      fetch("http://127.0.0.1:8127/api/v1/ready")
        .then((r) => r.ok)
        .catch(() => false),
    )
    .toBe(true);
  console.log(
    "startup to readiness poll ms",
    Math.round(performance.now() - launched),
  );
  expect(server.exitCode).toBeNull();
}
async function stop() {
  if (server?.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
}
test.beforeAll(async () => {
  py(`from benchmarks.pdf_samples import document,sheet
from PIL import Image, ImageDraw
document(d/'digital.pdf',['digital'])
ims=[sheet(i).crop((0,0,600-i*90,800)) for i in range(3)]
ims[0].save(d/'pages.pdf',save_all=True,append_images=ims[1:])
im=Image.new('RGB',(400,500),'#aecada')
draw=ImageDraw.Draw(im)
draw.ellipse((70,50,330,390),'#ddaa81')
draw.ellipse((120,165,150,195),'black')
draw.ellipse((250,165,280,195),'black')
draw.arc((140,230,260,320),0,180,'brown',6)
draw.ellipse((0,370,400,700),'navy')
im.save(d/'portrait.jpg')`);
  await start();
});
test.afterAll(async () => {
  await stop();
  rmSync(dir, { recursive: true, force: true });
});
const button = (p: Pick<Page, "getByRole">, name: string) =>
  p.getByRole("button", { name, exact: true });
async function shot(p: Page, name: string) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode()));
  });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  if (
    process.env.CAPTURE === "1" ||
    (process.env.CAPTURE === "7" && /^(vision-|batch-progress)/.test(name)) ||
    (process.env.CAPTURE === "6" && /^(ocr|batch)-/.test(name))
  )
    await p.screenshot({
      path: "../docs/screenshots/" + name + ".png",
      animations: "disabled",
      style: ".toast{visibility:hidden}",
    });
}
async function ready(p: Page) {
  await expect(button(p, "Export")).toBeEnabled({ timeout: 30000 });
}
async function open(p: Page, file = photo, capture = false) {
  await p.goto("/");
  await expect(
    p.getByRole("heading", { name: "Document library" }),
  ).toBeVisible();
  if (capture) await shot(p, "home");
  await p.locator("input[type=file]").setInputFiles(file);
  if (capture) await shot(p, "upload");
  await p
    .getByRole("dialog")
    .getByText("Import files", { exact: true })
    .click();
  await ready(p);
}
const project = async (p: Page) =>
  (await p.request.get("/api/v1/documents/" + p.url().split("/").pop())).json();
async function download(p: Page, n = 1, capture = false) {
  await ready(p);
  const trigger = button(p, "Export");
  if (capture) {
    await trigger.press("Enter");
    await expect(
      p.getByRole("dialog", { name: "Export document" }),
    ).toBeVisible();
    await p.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
  await trigger.click();
  const submit = button(p, "Export " + n + " page" + (n === 1 ? "" : "s"));
  if (capture) {
    await shot(p, "export");
    await expect(
      p.getByRole("group", { name: "Export safeguards" }),
    ).toBeInViewport();
    const [action, dialog] = await Promise.all([
      submit.boundingBox(),
      p.getByRole("dialog", { name: "Export document" }).boundingBox(),
    ]);
    expect(action!.y + action!.height).toBeLessThanOrEqual(
      dialog!.y + dialog!.height,
    );
  }
  await submit.click();
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.getByText("Download", { exact: true }).click(),
  ]);
  await file.saveAs(dir + "/out.pdf");
  py(`r=PdfReader(d/'out.pdf',strict=True)
assert len(r.pages)==${n}`);
}
test("A photograph", async ({ page: p }) => {
  const started = new Map<string, number>();
  p.on("request", (r) => {
    if (r.url().includes("process?")) started.set("render", performance.now());
  });
  p.on("response", (r) => {
    if (r.url().includes("preview?"))
      console.log(
        "process request to preview headers ms",
        Math.round(performance.now() - started.get("render")!),
      );
  });
  await open(p, photo, true);
  await shot(p, "editor");
  await button(p, "Auto Scan").click();
  await ready(p);
  expect((await project(p)).pages[0].result.normalized).toHaveLength(4);
  await button(p, "Magic Color").click();
  await p.getByLabel("Contrast", { exact: true }).press("ArrowRight");
  await ready(p);
  await shot(p, "enhancement");
  await button(p, "Compare").click();
  await p.setViewportSize({ width: 1920, height: 1080 });
  await shot(p, "compare");
  await p.setViewportSize({ width: 1024, height: 768 });
  await download(p, 1, true);
});
test("B scans", async ({ page: p }) => {
  await open(p, dir + "/pages.pdf");
  const pages = p.getByRole("complementary", { name: "Pages", exact: true });
  await expect(
    pages.getByRole("button", { name: "Page 1", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await shot(p, "multipage");
  await button(p, "Move down").first().click();
  await expect.poll(async () => (await project(p)).pages[0].idx).toBe(1);
  await button(p, "Select all").click();
  await button(p, "Grayscale").click();
  await ready(p);
  await button(p, "Apply to selected (3)").click();
  await ready(p);
  await button(p, "Page 3").click();
  await ready(p);
  p.once("dialog", (d) => d.accept());
  await button(p, "Delete page").last().click();
  await expect(button(p, "Page 3")).toHaveCount(0);
  await download(p, 2);
  py(`a,b=PdfReader(d/'out.pdf').pages
assert a.mediabox.width < b.mediabox.width`);
});
test("C native", async ({ page: p }) => {
  await open(p, dir + "/digital.pdf");
  expect((await project(p)).pages[0].info.native).toBe(true);
  await download(p);
  py("assert PdfReader(d/'out.pdf').pages[0].extract_text().strip()");
});
test("D four corners", async ({ page: p }) => {
  await open(p);
  await button(p, "Crop").click();
  for (const name of ["Top left", "Top right", "Bottom right", "Bottom left"])
    await button(p, name + " corner").press(
      name.endsWith("left") ? "ArrowRight" : "ArrowLeft",
    );
  await shot(p, "crop");
  await button(p, "Apply crop").click();
  await ready(p);
  for (const [x] of (await project(p)).pages[0].settings.corners) {
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(1);
  }
  await download(p);
});
test("E photo", async ({ page: p }) => {
  await open(p, dir + "/portrait.jpg");
  await button(p, "Photo Enhance").click();
  await ready(p);
  const e = (await project(p)).pages[0].result.enhancement.effective;
  expect(e.preset).toBe("photo");
  expect(e.trim_whitespace).toBe(false);
  expect(e.whitening).toBe(0);
  await p.setViewportSize({ width: 720, height: 680 });
  await expect(p.locator(".rail")).toHaveCount(0);
  await shot(p, "small");
});
test("F persistence", async ({ page: p }) => {
  await open(p, dir + "/pages.pdf");
  await button(p, "Rotate").click();
  await ready(p);
  await button(p, "Move down").first().click();
  await expect.poll(async () => (await project(p)).pages[0].idx).toBe(1);
  const before = await project(p);
  await stop();
  await start();
  await p.reload();
  await ready(p);
  expect(
    (await project(p)).pages.map((a: { id: string; settings: unknown }) => [
      a.id,
      a.settings,
    ]),
  ).toEqual(
    before.pages.map((a: { id: string; settings: unknown }) => [
      a.id,
      a.settings,
    ]),
  );
  await p.goto("/");
  await expect(p.locator(".thumb img").first()).toBeVisible();
  await expect(
    p.getByRole("heading", { name: "Recent documents" }),
  ).toBeVisible();
  await shot(p, "library");
  const navigation = p.getByRole("navigation", { name: "Main navigation" });
  await expect(
    navigation.getByRole("link", { name: "Library" }),
  ).toHaveAttribute("aria-current", "page");
  await navigation.getByRole("link", { name: "Batches" }).click();
  await expect(
    p.getByRole("heading", { name: "Batch processing" }),
  ).toBeVisible();
  await navigation.getByRole("link", { name: "Settings" }).click();
  await expect(
    navigation.getByRole("link", { name: "Settings" }),
  ).toHaveAttribute("aria-current", "page");
  await p.getByText("Dark theme").click();
  await button(p, "Save settings").click();
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect
    .poll(() =>
      p.locator("html").evaluate((el) => getComputedStyle(el).backgroundColor),
    )
    .toBe("rgb(16, 28, 36)");
  await expect(p.locator(".thumb img").first()).toBeVisible();
  await shot(p, "dark");
});
test("G recover", async ({ page: p }) => {
  await p.goto("/");
  await p.locator("input[type=file]").setInputFiles({
    name: "bad.png",
    mimeType: "image/png",
    buffer: Buffer.from("broken"),
  });
  await p
    .getByRole("dialog")
    .getByText("Import files", { exact: true })
    .click();
  await expect(p.getByRole("alert")).toBeVisible();
  await shot(p, "error");
  await open(p);
  await button(p, "Export").click();
  await p
    .getByText("Advanced layout and image options", { exact: true })
    .click();
  await p.getByLabel("Margins (mm)").fill("9000");
  await button(p, "Export 1 page").click();
  await button(p, "Retry").click();
  await expect(button(p, "Retry")).toBeVisible();
  await button(p, "Close").click();
  await download(p);
});
test("H rapid edits", async ({ page: p }) => {
  await open(p);
  await button(p, "Magic Color").click();
  const slider = p.getByLabel("Contrast", { exact: true });
  for (let i = 0; i < 12; i++) await slider.press("ArrowRight");
  await ready(p);
  const doc = await project(p);
  expect(doc.pages[0].settings.enhancement.contrast).toBe(
    Number(await slider.inputValue()),
  );
  expect(doc.pages[0].result.settings.enhancement.contrast).toBe(
    Number(await slider.inputValue()),
  );
  const req = p.waitForResponse((r) => r.url().endsWith("/export"));
  await download(p);
  expect((await (await req).json()).revision).toBe(doc.revision);
});
test("100 pages and loopback timings", async ({ page: p }) => {
  py(
    "from benchmarks.pdf_samples import document; document(d/'book.pdf',['digital']*100)",
  );
  const t = performance.now();
  await open(p, dir + "/book.pdf");
  expect((await project(p)).pages.length).toBe(100);
  console.log("100 pages to editor ms", Math.round(performance.now() - t));
  await button(p, "Page 2").click();
  await ready(p);
  const ms = await p.evaluate(async () => {
    const thumb = document.querySelector<HTMLImageElement>(".mini img")!;
    await thumb.decode();
    let t = performance.now();
    const im = new Image();
    im.src = thumb.src;
    await im.decode();
    const thumbnail = performance.now() - t;
    t = performance.now();
    document.querySelector<HTMLButtonElement>('[aria-label="Page 1"]')!.click();
    await new Promise(requestAnimationFrame);
    await document
      .querySelector<HTMLImageElement>('img[alt="Processed preview"]')!
      .decode();
    await new Promise(requestAnimationFrame);
    return { thumbnail, switch: performance.now() - t };
  });
  console.log("browser ms", ms);
  await download(p, 100);
});

async function article(p: Page, lang: string) {
  py(`from benchmarks.recognition import sample
sample('${lang}')[0].save(d/'${lang}.png')`);
  await open(p, dir + "/" + lang + ".png");
}
async function recognition(p: Page, lang: string, progress = false) {
  await button(p, "Recognize text").click();
  const panel = p.getByRole("dialog");
  await expect(panel.getByText(/tesseract 5/i)).toBeVisible();
  if (lang.includes("ara"))
    await panel.getByRole("button", { name: "Arabic", exact: true }).click();
  if (lang === "ara")
    await panel.getByRole("button", { name: "English", exact: true }).click();
  if (lang.includes("fra"))
    await panel.getByRole("button", { name: "French", exact: true }).click();
  await panel.getByLabel("Text layout").selectOption("6");
  if (progress) await shot(p, "ocr-options");
  await panel.getByText("Recognize text", { exact: true }).click();
  if (progress) {
    await expect(panel.getByRole("progressbar")).toBeVisible();
    await shot(p, "ocr-progress");
  }
  await expect(p.locator(".transcript")).toBeVisible({ timeout: 20000 });
  await expect(
    panel.getByText("Recognize text", { exact: true }),
  ).toBeEnabled();
  return panel;
}
async function searchable(p: Page, capture = false) {
  await button(p, "Export").click();
  await p.getByRole("radio", { name: /^Searchable PDF/ }).check();
  if (capture) await shot(p, "ocr-export");
  await button(p, "Export 1 page").click();
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.getByText("Download", { exact: true }).click(),
  ]);
  await file.saveAs(dir + "/text.pdf");
  return execFileSync("pdftotext", [dir + "/text.pdf", "-"]).toString();
}
test("OCR English", async ({ page: p }) => {
  await article(p, "eng");
  await button(p, "Magic Color").click();
  await ready(p);
  await recognition(p, "eng", true);
  await expect(p.locator(".transcript")).toContainText("Invoice");
  await shot(p, "ocr-english");
  await p.locator(".region").first().click();
  await shot(p, "ocr-overlay");
  await button(p, "Close").click();
  expect(await searchable(p, true)).toContain("Invoice");
});
test("OCR Arabic", async ({ page: p }) => {
  await article(p, "ara");
  await recognition(p, "ara");
  await expect(p.locator(".transcript")).toHaveCSS("direction", "rtl");
  await shot(p, "ocr-arabic");
  await button(p, "Close").click();
  expect(await searchable(p)).toContain("فاتورة");
});
test("OCR mixed", async ({ page: p }) => {
  await article(p, "eng+ara+fra");
  await recognition(p, "eng+ara+fra");
  for (const word of ["Invoice", "فاتورة", "école"])
    await expect(p.locator(".transcript")).toContainText(word);
  await shot(p, "ocr-mixed");
  await p.getByLabel("Search text", { exact: true }).fill("ecole");
  await expect(p.locator(".finder mark")).toHaveText("ecole");
});
test("OCR native", async ({ page: p }) => {
  await open(p, dir + "/digital.pdf");
  await recognition(p, "eng");
  await expect(p.getByText(/preserved ·/)).toBeVisible();
  await button(p, "Close").click();
  await searchable(p);
  py(
    "assert PdfReader(d/'digital.pdf').pages[0].extract_text()==PdfReader(d/'text.pdf').pages[0].extract_text()",
  );
});
test("OCR search lifecycle", async ({ page: p }) => {
  await article(p, "eng");
  await recognition(p, "eng");
  await button(p, "Close").click();
  const doc = await project(p);
  await p.goto("/");
  await p.getByLabel("Search text").fill("payment");
  const hit = p.locator('.finder a[href*="' + doc.id + '"]');
  await expect(hit).toBeVisible();
  await shot(p, "ocr-search");
  await hit.click();
  await ready(p);
  expect(p.url()).toContain(doc.pages[0].id);
  await p.goto("/");
  await button(p, "Rename eng").first().press("Enter");
  const rename = p.getByRole("dialog", { name: "Rename document" });
  const name = rename.getByLabel("Document name");
  await expect(name).toBeFocused();
  await name.fill("Synthetic payment");
  await name.press("Enter");
  await expect(p.getByText("Synthetic payment", { exact: true })).toBeVisible();
  const remove = button(p, "Delete Synthetic payment");
  await remove.press("Enter");
  const confirmation = p.getByRole("dialog", { name: "Delete document?" });
  await expect(button(confirmation, "Cancel")).toBeFocused();
  await p.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await remove.click();
  await button(confirmation, "Delete document").click();
  await expect
    .poll(async () =>
      (await p.request.get("/api/v1/documents/" + doc.id)).status(),
    )
    .toBe(404);
  await p.getByLabel("Search text").fill("payment");
  await expect
    .poll(async () =>
      JSON.stringify(
        await (await p.request.get("/api/v1/search?q=payment")).json(),
      ),
    )
    .not.toContain(doc.id);
});
test("Batch profile, partial failure and recovery", async ({ page: p }) => {
  await p.setViewportSize({ width: 1920, height: 1080 });
  await p.goto("/#/batches");
  await button(p, "Manage").click();
  const modal = p.getByRole("dialog");
  await modal.getByRole("combobox").first().selectOption("searchable_office");
  await modal.getByLabel("Profile name").fill("Accounts");
  await shot(p, "batch-profile");
  await modal.getByText("Save as new").click();
  await expect(modal).toHaveCount(0);
  py(`from benchmarks.recognition import sample
sample()[0].save(d/'accounts.png')
sample('fra')[0].save(d/'letter.jpg')`);
  await p
    .getByLabel("Import batch files")
    .setInputFiles(
      ["digital.pdf", "accounts.png", "letter.jpg"].map((f) => dir + "/" + f),
    );
  await expect(p.getByText("Documents · 3")).toBeVisible({ timeout: 30000 });
  await expect(p.getByLabel("Import batch files")).toBeEnabled();
  await shot(p, "batch-screen");
  const doc = (
    await (await p.request.get("/api/v1/documents?q=accounts.png")).json()
  )[0];
  const source = (
    await (await p.request.get("/api/v1/documents/" + doc.id)).json()
  ).pages[0].source;
  py(`src=next((d/'storage'/'${doc.id}').glob('*/${source}'))
src.rename(src.with_suffix('.offline'))`);
  await button(p, "Start processing").click();
  await expect(button(p, "Cancel")).toBeVisible();
  await p.locator(".history").first().scrollIntoViewIfNeeded();
  await shot(p, "batch-progress");
  await expect(button(p, "Retry unfinished")).toBeVisible({ timeout: 40000 });
  await expect(p.getByRole("alert")).toContainText("Check");
  await p.locator(".history").first().scrollIntoViewIfNeeded();
  await shot(p, "batch-error");
  py(`src=next((d/'storage'/'${doc.id}').glob('*/${source}.offline'))
src.rename(src.with_suffix(''))`);
  await button(p, "Retry unfinished").click();
  await expect(p.getByText("3 / 3 complete")).toBeVisible({ timeout: 40000 });
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.getByText("Download ZIP").click(),
  ]);
  await file.saveAs(dir + "/batch.zip");
  py(`from zipfile import ZipFile
from io import BytesIO
with ZipFile(d/'batch.zip') as z:
    assert len(z.namelist())==3 and not z.testzip()
    for name in z.namelist(): assert len(PdfReader(BytesIO(z.read(name)),strict=True).pages)==1`);
});
test("Batch status reconnects and cancelling preserves completed outputs", async ({
  page: p,
}) => {
  let state = "running";
  let reads = 0;
  let requests = 0;
  await p.route("**/api/v1/batches", async (route) => {
    if (++reads === 2) {
      await route.fulfill({
        status: 503,
        json: { detail: "Temporarily unavailable" },
      });
      return;
    }
    await route.fulfill({
      json: [
        {
          id: "synthetic-batch",
          state,
          elapsed: 1,
          profile: { name: "Synthetic batch" },
          combine: false,
          items: [
            {
              doc: "one",
              name: "Completed page",
              state: "completed",
              total: 1,
              progress: 1,
            },
            {
              doc: "two",
              name: "Pending page",
              state,
              total: 1,
              progress: state === "completed" ? 1 : 0,
            },
          ],
        },
      ],
    });
  });
  await p.route("**/api/v1/batches/synthetic-batch/cancel", async (route) => {
    requests++;
    state = "cancelled";
    await route.fulfill({ json: {} });
  });
  await p.route("**/api/v1/batches/synthetic-batch/retry", async (route) => {
    state = "completed";
    await route.fulfill({ json: {} });
  });
  await p.goto("/#/batches");
  await expect(
    p.getByText("Progress temporarily unavailable. Reconnecting…"),
  ).toBeVisible();
  await expect(
    p.getByText("Progress temporarily unavailable. Reconnecting…"),
  ).toHaveCount(0);
  await button(p, "Cancel").click();
  const confirmation = p.getByRole("dialog", { name: "Cancel batch?" });
  await expect(button(confirmation, "Keep processing")).toBeFocused();
  await p.keyboard.press("Escape");
  expect(requests).toBe(0);
  await button(p, "Cancel").click();
  await button(confirmation, "Cancel batch").click();
  await expect(p.getByText("Synthetic batch · Cancelled")).toBeVisible();
  expect(requests).toBe(1);
  await expect(p.getByRole("link", { name: "Download ZIP" })).toBeVisible();
  await button(p, "Retry unfinished").click();
  await expect(p.getByText("2 / 2 complete")).toBeVisible();
});
test("Review uncertain words", async ({ page: p }) => {
  await article(p, "eng+ara+fra");
  await recognition(p, "eng");
  await expect(p.locator(".uncertain").first()).toBeVisible();
  await p.getByText(/Only low confidence/).click();
  await shot(p, "ocr-review");
});

for (const [kind, label] of [
  ["shadow", "Optical Scan"],
  ["official", "Official Document"],
  ["receipt", "Receipt Scan"],
  ["book", "Book Scan"],
  ["portrait", "Photo Enhance"],
]) {
  test("Vision " + kind, async ({ page: p }) => {
    await p.setViewportSize({ width: 1680, height: 1080 });
    py(`from benchmarks.vision import page
page('${kind}',2).save(d/'${kind}.png')`);
    await open(p, dir + "/" + kind + ".png");
    await button(p, label).click();
    await ready(p);
    const { result } = (await project(p)).pages[0];
    const e = result.enhancement;
    expect(e.fallback).toEqual([]);
    expect(e.effective.trim_whitespace).toBeFalsy();
    if (kind === "portrait") {
      expect(e.effective.whitening).toBe(0);
      await expect(button(p, "Auto Scan")).toBeDisabled();
    } else {
      expect(e.preservation.foreground).toBeGreaterThan(0.98);
      expect(e.preservation.color_error).toBeLessThan(2);
    }
    if (kind === "receipt")
      expect(result.dimensions[1] / result.dimensions[0]).toBeGreaterThan(3.5);
    if (kind === "book")
      await expect(p.getByText(/No dewarping model installed/)).toBeVisible();
    if (kind === "shadow") {
      expect(e.after.shadow).toBeLessThan(e.before.shadow);
      await button(p, "Compare").click();
      await p.getByText("Quality and processing").click();
    }
    await shot(p, "vision-" + kind);
    await download(p);
  });
}
test("Apply a supported pale crop automatically and let users remove it", async ({
  page: p,
}) => {
  py(
    "from benchmarks.scenes import scene;scene(3,background=230)[0].save(d/'pale.png')",
  );
  await open(p, dir + "/pale.png");
  await button(p, "Auto Scan").click();
  await ready(p);
  expect((await project(p)).pages[0].result.normalized).toHaveLength(4);
  await expect(button(p, "Apply crop")).toHaveCount(0);
  await button(p, "Remove automatic crop").click();
  await expect(button(p, "Crop")).toBeFocused();
  await ready(p);
  expect((await project(p)).pages[0].settings.automatic).toBe(false);
  await button(p, "Undo").click();
  await ready(p);
  expect((await project(p)).pages[0].result.normalized).toHaveLength(4);
  await button(p, "Crop").click();
  await shot(p, "vision-boundary");
  await button(p, "Apply crop").click();
  await ready(p);
  expect((await project(p)).pages[0].settings.corners).toHaveLength(4);
});

test("Local model suggestions require an explicit crop apply", async ({
  page: p,
}) => {
  py(
    "from benchmarks.scenes import scene;scene(3,background=230)[0].save(d/'review-model.png')",
  );
  await p.route(/\/api\/v1\/documents\/[^/?]+$/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const project = await response.json();
    for (const page of project.pages) {
      if (page.result?.normalized)
        page.result.boundaries = [
          { points: page.result.normalized, score: 0.9 },
        ];
    }
    await route.fulfill({
      response,
      json: { ...project, local_crop_review: true },
    });
  });
  let calls = 0;
  const proposal = [
    [0.1, 0.1],
    [0.9, 0.1],
    [0.9, 0.9],
    [0.1, 0.9],
  ];
  await p.route("**/crop-suggestion?*", async (route) => {
    calls++;
    await route.fulfill({ json: { points: proposal } });
  });
  await open(p, dir + "/review-model.png");
  await button(p, "Auto Scan").click();
  await ready(p);
  await button(p, "Crop").click();
  expect(calls).toBe(0);
  const initial = (await project(p)).pages[0].settings.corners;
  await button(p, "Compare outlines with local model").click();
  await expect(
    p.getByText("Check all four edges before applying this suggestion."),
  ).toBeVisible();
  expect(calls).toBe(1);
  expect((await project(p)).pages[0].settings.corners).toEqual(initial);
  await button(p, "Keep previous outline").click();
  await expect(button(p, "Keep previous outline")).toHaveCount(0);
  await button(p, "Compare outlines with local model").click();
  await expect(
    p.getByText("Check all four edges before applying this suggestion."),
  ).toBeVisible();
  await button(p, "Apply crop").click();
  await ready(p);
  expect((await project(p)).pages[0].settings.corners).toEqual(proposal);
});

test("Crop a page on a complex background", async ({ page: p }) => {
  py(
    "from benchmarks.scenes import scene;scene(1000,complex_bg=True)[0].save(d/'desk.png')",
  );
  await open(p, dir + "/desk.png");
  await button(p, "Auto Scan").click();
  await ready(p);
  const result = (await project(p)).pages[0].result;
  expect(result.candidates.length).toBeGreaterThan(0);
  await button(p, "Crop").click();
  expect(result.review_required).toBe(false);
  expect(result.normalized).toHaveLength(4);
  await shot(p, "vision-desk");
  await button(p, "Apply crop").click();
  await ready(p);
  const corners = (await project(p)).pages[0].result.normalized;
  expect(corners).toHaveLength(4);
  expect(corners[0][0]).toBeGreaterThan(0.1);
  await download(p);
});

test("Optical multilingual searchable PDF", async ({ page: p }) => {
  await article(p, "eng+ara+fra");
  await button(p, "Optical Scan").click();
  await ready(p);
  await recognition(p, "eng+ara+fra");
  await button(p, "Close").click();
  const text = await searchable(p);
  for (const term of ["Invoice", "فاتورة", "école"])
    expect(text).toContain(term);
  py(`from benchmarks.recognition import coverage,sample
image=sample('eng+ara+fra')[0]
assert coverage(image,dict(words=[],size=image.size),d/'text.pdf')[1]>85`);
});

test("Batch cancellation and resume", async ({ page: p }) => {
  test.setTimeout(120000);
  await p.goto("/#/batches");
  py(`from benchmarks.recognition import sample
for i in range(6): sample()[0].save(d/f'stress{i}.png')`);
  await p
    .getByLabel("Import batch files")
    .setInputFiles(
      Array.from({ length: 6 }, (_, i) => dir + "/stress" + i + ".png"),
    );
  await expect(p.getByText("Documents · 6")).toBeVisible({ timeout: 50000 });
  await expect(p.getByLabel("Import batch files")).toBeEnabled();
  await p
    .locator("section")
    .filter({ hasText: "Processing profile" })
    .locator("select")
    .first()
    .selectOption("searchable_office");
  await button(p, "Start processing").click();
  const row = p.locator(".history").first();
  await button(row, "Cancel").click();
  const confirmation = p.getByRole("dialog", { name: "Cancel batch?" });
  await button(confirmation, "Cancel batch").click();
  await expect(row).toContainText(" · Cancelled", { timeout: 30000 });
  await row.getByText("Retry unfinished").click();
  await expect(row).toContainText("6 / 6 complete", { timeout: 50000 });
  await shot(p, "vision-batch");
});

test("Desktop interface language persists and localizes the guide", async ({
  page: p,
}) => {
  const original = (await (await p.request.get("/api/v1/settings")).json())
    .values;
  try {
    await p.goto("/#/settings");
    await p.getByLabel("Interface language").selectOption("ar");
    await button(p, "Save settings").click();
    await expect(p.locator("html")).toHaveAttribute("dir", "rtl");
    await p.reload();
    await expect(p.locator("html")).toHaveAttribute("lang", "ar");
    await p.getByRole("link", { name: "مساعدة", exact: true }).click();
    await expect(p.getByRole("heading", { name: "مسح مثال" })).toBeVisible();
    const link = p.getByRole("link", { name: "الانتقال إلى المحتوى" });
    await link.focus();
    await link.press("Enter");
    await expect(p.getByRole("main")).toBeFocused();
    await expect(p.getByRole("img", { name: "مستند اصطناعي" })).toBeVisible();
    const sample = p.getByRole("link", { name: "تنزيل صورة المثال" });
    const response = await p.request.get(
      new URL((await sample.getAttribute("href"))!, p.url()).href,
    );
    expect(response.ok()).toBe(true);
  } finally {
    expect(
      (
        await p.request.put("/api/v1/settings", {
          data: original,
          headers: { "X-SmartScan": "1" },
        })
      ).ok(),
    ).toBe(true);
  }
});
