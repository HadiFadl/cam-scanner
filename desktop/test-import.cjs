// Run only on disposable CI machines, against the actual installed executable.
const {
  _electron: electron,
  expect,
} = require("../frontend/node_modules/@playwright/test");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");

async function verify() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "SmartScan test "));
  const env = { ...process.env, APPDATA: dir };
  delete env.SMARTSCAN_SMOKE;
  delete env.PYTHONUTF8;
  const app = await electron.launch({
    executablePath: path.resolve(process.argv[2]),
    env,
    timeout: 60000,
  });
  try {
    const win = await app.firstWindow();
    win.setDefaultTimeout(20000);
    win.on("response", (res) => {
      if (res.status() >= 400)
        console.log(
          "::notice::Desktop HTTP",
          res.status(),
          res.url().split("/").pop().split("?")[0],
        );
    });
    await win.getByRole("heading", { name: "Document library" }).waitFor();
    const home = await app.evaluate(({ app }) => app.getPath("userData"));
    const library = path.join(home, "library");
    const legacy = path.join(library, ".smartscan-tmp");
    if (process.platform === "win32") {
      fs.mkdirSync(legacy);
      const account = execFileSync("whoami.exe", { encoding: "utf8" }).trim();
      execFileSync("icacls.exe", [legacy, "/deny", account + ":(WD,AD)"]);
      expect(() => fs.mkdirSync(path.join(legacy, "probe"))).toThrow();
    }
    for (const [sample, extension] of [
      ["docs/samples/searchable/eng.pdf", "pdf"],
      ["desktop/fixtures/eng.png", "png"],
      ["desktop/fixtures/eng.png", "jpg"],
    ]) {
      const file = path.join(dir, "Sample document مستند - Page2." + extension);
      const data = fs.readFileSync(sample);
      if (extension === "pdf") {
        // A valid PDF comment pads the synthetic upload to the reported size.
        const end = data.lastIndexOf("startxref");
        if (end < 0) throw Error("Bad PDF fixture");
        fs.writeFileSync(
          file,
          Buffer.concat([
            data.subarray(0, end),
            Buffer.from("% padding\n".repeat(28200)),
            data.subarray(end),
          ]),
        );
      } else if (extension === "jpg") {
        const jpeg = await app.evaluate(
          ({ nativeImage }, source) =>
            nativeImage.createFromPath(source).toJPEG(90).toString("base64"),
          path.resolve(sample),
        );
        fs.writeFileSync(file, Buffer.from(jpeg, "base64"));
      } else fs.copyFileSync(sample, file);
      await win.getByRole("heading", { name: "Document library" }).waitFor();
      if (extension === "png" && process.env.GITHUB_ACTIONS === "true") {
        const staging =
          process.platform === "win32" ? ".smartscan-work" : ".smartscan-tmp";
        fs.rmdirSync(path.join(library, staging));
      }
      await win.locator('input[aria-label="Choose files"]').setInputFiles(file);
      await win
        .getByRole("dialog", { name: "New document" })
        .getByRole("button", { name: "Import files", exact: true })
        .click();
      await win
        .locator('main.editor, [role="alert"]')
        .first()
        .waitFor({ timeout: 45000 });
      const alert = win.locator('[role="alert"]').first();
      if (await alert.isVisible())
        throw Error("UI import: " + (await alert.innerText()));
      await expect
        .poll(
          () =>
            win
              .locator("main.editor img")
              .evaluateAll((images) =>
                images.some((im) => im.naturalWidth > 0),
              ),
          { timeout: 30000 },
        )
        .toBe(true);
      console.log(
        "::notice::Installed editor imported and displayed",
        extension,
        fs.statSync(file).size,
      );
      await win.getByLabel("Back to library").click();
    }
  } finally {
    await app.close();
  }
}
verify().catch((e) => {
  console.error("::error::" + e.message.split("\n").slice(0, 3).join(" "));
  process.exitCode = 1;
});
