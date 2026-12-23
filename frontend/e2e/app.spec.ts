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
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function shot(p: Page, name: string) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode()));
  });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  if (process.env.CAPTURE)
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
  await button(p, "Export").click();
  if (capture) await shot(p, "export");
  await button(p, "Export " + n + " page" + (n === 1 ? "" : "s")).click();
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
  await download(p, 1, true);
});
test("B scans", async ({ page: p }) => {
  await open(p, dir + "/pages.pdf");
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
  await p.goto("/#/settings");
  await p.getByText("Dark theme").click();
  await button(p, "Save settings").click();
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect
    .poll(() =>
      p.locator("html").evaluate((el) => getComputedStyle(el).backgroundColor),
    )
    .toBe("rgb(16, 25, 31)");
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
