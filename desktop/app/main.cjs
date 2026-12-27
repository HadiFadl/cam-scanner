const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  session,
  shell,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { createInterface } = require("node:readline");
const { setTimeout: delay } = require("node:timers/promises");
const { backup, restore, hash } = require("./backup.cjs");
const messages = require("./messages.json");
const root = process.resourcesPath;
let menuLocale = "en";
function tr(message) {
  return messages[message]?.[menuLocale] ?? message;
}
async function readMenuLocale() {
  if (!origin) return "en";
  try {
    const response = await fetch(origin + "/api/v1/settings", {
      headers: { "x-smartscan-session": token },
      redirect: "error",
      signal: AbortSignal.timeout(1500),
    });
    const locale = response.ok && (await response.json()).values?.locale;
    return locale === "ar" || locale === "fr" ? locale : "en";
  } catch {
    return menuLocale;
  }
}
const win32 = process.platform === "win32";
const exe = path.join(root, "backend", win32 ? "backend.exe" : "backend");
const smoke = process.env.SMARTSCAN_SMOKE === "1";
// Use the same compositor in the Windows installer and its acceptance test.
if (win32 || smoke) app.disableHardwareAcceleration();
const home = smoke
  ? fs.mkdtempSync(path.join(os.tmpdir(), "SmartScan-smoke-"))
  : app.getPath("userData");
app.setPath("userData", home);
const library = path.join(home, "library"),
  prefs = path.join(home, "window.json");
const token = crypto.randomBytes(32).toString("hex");
let child,
  win,
  origin,
  info,
  failedStartup = false,
  closing = false,
  maintenance = false;
const started = Date.now();
const log = (event) => {
  try {
    const file = path.join(home, "desktop.log");
    if (fs.existsSync(file) && fs.statSync(file).size > 262144)
      fs.renameSync(file, file + ".old");
    fs.appendFileSync(file, new Date().toISOString() + " " + event + "\n", {
      mode: 0o600,
    });
  } catch {}
};
function error(message) {
  if (smoke) console.error(message);
  else dialog.showErrorBox("SmartScan · Full Offline", message);
}
function fatal(message) {
  failedStartup = true;
  log("startup or service failure");
  error(message);
  app.quit();
}
async function verify(full) {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "manifest.json"), "utf8"),
  );
  if (manifest.version !== app.getVersion() || manifest.schema !== 2)
    throw Error("resource version");
  for (const { file, sha256, size } of manifest.files) {
    const target = path.join(root, file);
    if (!target.startsWith(root + path.sep)) throw Error("resource path");
    try {
      if (
        fs.lstatSync(target).size !== size ||
        (full && (await hash(target)) !== sha256)
      )
        throw Error();
    } catch {
      throw Error(file);
    }
  }
  return manifest.files.length;
}
async function launch() {
  fs.mkdirSync(library, { mode: 0o700, recursive: true });
  fs.accessSync(library, fs.constants.W_OK);
  if (space() < 128) throw Error("storage");
  const proc = spawn(exe, [], {
    cwd: root,
    stdio: ["pipe", "pipe", smoke ? "inherit" : "ignore"],
    windowsHide: true,
  });
  child = proc;
  proc.stdin.on("error", () => {});
  proc.once("exit", () => {
    if (child === proc && origin && !closing && !maintenance)
      fatal(
        "The processing service stopped. Restart SmartScan to recover interrupted jobs.",
      );
  });
  const lines = createInterface({ input: proc.stdout });
  const line = once(lines, "line");
  const failed = once(proc, "exit").then(() => {
    throw Error("service stopped");
  });
  proc.stdin.write(JSON.stringify({ token, library }) + "\n");
  const timeout = delay(45000, null, { ref: false }).then(() => {
    throw Error("timeout");
  });
  const [first] = await Promise.race([line, failed, timeout]);
  info = JSON.parse(first);
  if (!Number.isInteger(info.port) || info.port < 1 || info.port > 65535)
    throw Error("port");
  const url = "http://127.0.0.1:" + info.port;
  for (let i = 0; i < 200; i++) {
    if (proc.exitCode !== null) break;
    try {
      const res = await fetch(url + "/api/v1/ready", {
        headers: { "x-smartscan-session": token },
        redirect: "error",
        signal: AbortSignal.timeout(500),
      });
      if (res.ok && (await res.json()).status === "ready") {
        origin = url;
        log("ready");
        return;
      }
    } catch {}
    await delay(100);
  }
  throw Error("unavailable");
}
async function stop() {
  const proc = child;
  child = null;
  origin = null;
  if (!proc || proc.exitCode !== null || proc.signalCode !== null || !proc.pid)
    return;
  const closed = once(proc, "exit");
  proc.stdin.end();
  await closed;
}
function space() {
  const stat = fs.statfsSync(home);
  return Math.floor((stat.bavail * stat.bsize) / 1048576);
}
let lastFailure;
let maintaining = false;
async function diagnostics() {
  let status;
  try {
    status = "Verified " + (await verify(true)) + " files";
  } catch (e) {
    status = "Repair from the complete offline installer · " + e.message;
  }
  const report = [
    "SmartScan " + app.getVersion() + " · Full Offline",
    process.platform + " " + os.release() + " " + process.arch,
    "Electron " +
      process.versions.electron +
      " · Chromium " +
      process.versions.chrome,
    "Backend ready · SQLite schema 2 · Python " + info.python,
    "OpenCV " + info.opencv + " · CPU · No AI weights",
    info.ocr + " · " + info.languages.join(", "),
    ...(lastFailure ? ["Last request failure · " + lastFailure] : []),
    "Free space " + space() + " MiB",
    status,
  ].join("\n");
  const result = await dialog.showMessageBox(win, {
    title: tr("Diagnostics"),
    message: report,
    detail:
      tr("Library location") +
      ": " +
      library +
      "\n" +
      tr(
        "The exported report includes system versions, resource verification and error codes.",
      ),
    buttons: [tr("Close"), tr("Export report")],
    cancelId: 0,
  });
  if (result.response === 1) {
    const { filePath } = await dialog.showSaveDialog(win, {
      defaultPath: "SmartScan-diagnostics.txt",
    });
    if (!filePath) return;
    try {
      fs.writeFileSync(filePath, report, { flag: "wx", mode: 0o600 });
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      error(
        tr("Choose a new filename. The existing diagnostics report was kept."),
      );
    }
  }
}
async function maintain(isRestore) {
  if (maintaining) return;
  maintaining = true;
  try {
    const { filePaths } = await dialog.showOpenDialog(win, {
      properties: ["openDirectory"],
      title: isRestore
        ? tr("Choose a trusted SmartScan backup")
        : tr("Choose a private backup destination"),
    });
    if (!filePaths.length) return;
    const { response } = await dialog.showMessageBox(win, {
      type: "warning",
      message: isRestore
        ? tr("Restore this trusted local backup?")
        : tr("Back up the entire unencrypted library?"),
      detail: isRestore
        ? tr(
            "Finish processing and wait for Saved. SmartScan closes to verify and restore the backup. The previous library is retained. Restart after the result.",
          )
        : tr(
            "Finish processing and wait for Saved. SmartScan closes to create and verify the backup. Keep the backup in a private location. Restart after the result.",
          ),
      buttons: [
        tr("Cancel"),
        isRestore ? tr("Restore and close") : tr("Back up and close"),
      ],
      defaultId: 0,
      cancelId: 0,
    });
    if (response !== 1) return;
    maintenance = true;
    win.setEnabled(false);
    await stop();
    const saved = await (isRestore ? restore : backup)(library, filePaths[0]);
    await dialog.showMessageBox({
      message: isRestore ? tr("Library restored") : tr("Backup verified"),
      detail:
        (isRestore
          ? tr("Previous library retained at")
          : tr("Backup saved at")) +
        ":\n" +
        saved +
        "\n\n" +
        tr("Reopen SmartScan to continue."),
    });
  } catch {
    error(
      tr(
        "Operation failed. Check free space, permissions and backup integrity. Keep your original files.",
      ),
    );
  } finally {
    maintaining = false;
    if (maintenance) {
      maintenance = false;
      app.quit();
    }
  }
}
function menu() {
  const safe = (fn) => () =>
    Promise.resolve()
      .then(fn)
      .catch(() =>
        error(
          tr(
            "Could not complete the operation. Check the location and permissions.",
          ),
        ),
      );
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "SmartScan",
        submenu: [
          { label: tr("Back up library…"), click: safe(() => maintain(false)) },
          { label: tr("Restore library…"), click: safe(() => maintain(true)) },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      { role: "editMenu" },
      {
        role: "viewMenu",
        submenu: [
          { role: "resetZoom" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { role: "togglefullscreen" },
        ],
      },
      { role: "windowMenu" },
      {
        label: tr("Help"),
        submenu: [
          {
            label: tr("Offline guide"),
            accelerator: "F1",
            click: safe(() =>
              shell.openPath(path.join(root, "help", "Guide.txt")),
            ),
          },
          {
            label: tr("Diagnostics and file verification"),
            click: safe(diagnostics),
          },
          {
            label: tr("About SmartScan"),
            click: () =>
              dialog.showMessageBox(win, {
                message: "SmartScan " + app.getVersion(),
                detail: tr(
                  "Full Offline · Release candidate. Unsigned builds require independent checksum verification.",
                ),
              }),
          },
        ],
      },
    ]),
  );
}
async function start() {
  session.defaultSession.webRequest.onBeforeRequest((_details, done) =>
    done({ cancel: true }),
  );
  const digest = await hash(path.join(root, "manifest.json")).catch(() => null);
  if (!digest) {
    fatal(
      "Missing resource manifest. Reinstall from your complete offline package.",
    );
    return;
  }
  const mark = path.join(home, "verified-" + digest);
  try {
    await verify(!fs.existsSync(mark));
  } catch (e) {
    fatal(
      "Installation check failed · " +
        e.message +
        ". Reinstall from the complete offline package.",
    );
    return;
  }
  await launch();
  menuLocale = await readMenuLocale();
  fs.writeFileSync(mark, "ok");
  const ses = session.fromPartition("smartscan");
  const local = (url) =>
    url.startsWith(origin + "/") && new URL(url).origin === origin;
  ses.webRequest.onBeforeRequest((d, done) =>
    done({
      cancel:
        !local(d.url) &&
        !d.url.startsWith("data:image/") &&
        !d.url.startsWith("blob:" + origin + "/"),
    }),
  );
  ses.webRequest.onBeforeSendHeaders((d, done) => {
    if (!local(d.url))
      return done({ cancel: !d.url.startsWith("blob:" + origin + "/") });
    done({
      requestHeaders: { ...d.requestHeaders, "X-SmartScan-Session": token },
    });
  });
  ses.webRequest.onCompleted((d) => {
    if (
      d.method === "PUT" &&
      d.url === origin + "/api/v1/settings" &&
      d.statusCode === 200
    ) {
      void readMenuLocale().then((locale) => {
        if (locale === menuLocale || closing) return;
        menuLocale = locale;
        menu();
      });
    }
    if (!local(d.url) || d.statusCode < 500) return;
    const code = Object.entries(d.responseHeaders ?? {}).find(
      ([key]) => key.toLowerCase() === "x-smartscan-failure",
    )?.[1]?.[0];
    if (code && /^[a-z-]+:[a-zA-Z0-9_-]{1,64}$/.test(code)) {
      lastFailure = code;
      log("request failed " + code);
    }
  });
  ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on("will-download", (event, item, wc) => {
    if (
      wc !== win.webContents ||
      !(
        local(item.getURL()) || item.getURL().startsWith("blob:" + origin + "/")
      ) ||
      !/[.](pdf|png|jpe?g|txt|json|tsv|zip|csv)$/i.test(item.getFilename())
    )
      return event.preventDefault();
    item.setSaveDialogOptions({
      title: "Save local export",
      properties: ["showOverwriteConfirmation", "createDirectory"],
    });
    item.once("done", async (_, state) => {
      if (
        state === "completed" &&
        !closing &&
        (
          await dialog.showMessageBox(win, {
            message: "Export saved",
            buttons: ["Done", "Show in folder"],
          })
        ).response === 1
      )
        shell.showItemInFolder(item.getSavePath());
    });
  });
  let state = {};
  try {
    state = JSON.parse(fs.readFileSync(prefs, "utf8"));
  } catch {}
  win = new BrowserWindow({
    title: "SmartScan",
    icon: path.join(root, "app", "icon.png"),
    width: smoke ? 700 : Number.isInteger(state.width) ? state.width : 1300,
    height: smoke ? 731 : Number.isInteger(state.height) ? state.height : 870,
    minWidth: 700,
    minHeight: 560,
    backgroundColor: "#f5f8fa",
    webPreferences: {
      session: ses,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      devTools: false,
      webviewTag: false,
      spellcheck: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e, url) => {
    if (!local(url)) e.preventDefault();
  });
  win.webContents.on("will-attach-webview", (e) => e.preventDefault());
  win.on("close", () => {
    try {
      const { width, height } = win.getNormalBounds();
      fs.writeFileSync(
        prefs,
        JSON.stringify({ width, height, max: win.isMaximized() }),
      );
    } catch {}
  });
  if (state.max) win.maximize();
  menu();
  const contents = win.webContents;
  contents.on("render-process-gone", (_event, details) => {
    if (!closing && !maintenance) {
      log("renderer stopped " + details.reason);
      fatal(
        "The SmartScan window stopped responding. Restart SmartScan. Your library is kept.",
      );
    }
  });
  contents.on(
    "did-fail-load",
    (_event, code, _description, _url, mainFrame) => {
      if (mainFrame) log("window load failed " + code);
    },
  );
  const waitForInterface = async () => {
    await win.loadURL(origin + "/");
    while (!closing && !contents.isDestroyed()) {
      const state = await contents.executeJavaScript(`(() => {
        const root = document.querySelector("#root .app");
        if (!root || !root.getBoundingClientRect().height) return false;
        return !!root.innerText.trim() && root.innerText.trim() !== "Opening library…";
      })()`);
      if (state) return;
      await delay(200);
    }
  };
  let timer;
  try {
    await Promise.race([
      waitForInterface(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error("window timeout")), 30000);
      }),
    ]);
  } catch {
    if (!closing) {
      log("interface failed to render");
      fatal(
        "SmartScan could not display the editor. Restart the app or repair the installation. Keep your library. See desktop.log in the SmartScan profile.",
      );
    }
    return;
  } finally {
    clearTimeout(timer);
  }
  if (closing) return;
  log("interface rendered");
  if (smoke) {
    if (
      !(await contents.executeJavaScript(
        "document.querySelector('h1')?.innerText === 'Document library' && !!document.querySelector('h1').getClientRects().length",
      ))
    )
      throw Error("missing library");
    await delay(500);
    const screen = await contents.capturePage();
    const pixels = screen.toBitmap();
    let dark = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] + pixels[i + 1] + pixels[i + 2] < 420) dark++;
    if (screen.isEmpty() || dark < 200 || dark > pixels.length / 4 - 200)
      throw Error("blank screenshot");
    fs.writeFileSync(path.join(home, "screen.png"), screen.toPNG());
    console.log("SMARTSCAN_READY " + (Date.now() - started) + "ms");
    console.log("SMARTSCAN_SCREEN " + home);
    app.quit();
  }
}
app.commandLine.appendSwitch("no-proxy-server");
app.commandLine.appendSwitch(
  "host-resolver-rules",
  "MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
);
app.commandLine.appendSwitch("disable-background-networking");
app.commandLine.appendSwitch("disable-component-update");
app.commandLine.appendSwitch("disable-sync");
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (win && !win.isDestroyed()) {
      win.restore();
      win.focus();
    }
  });
  app.on("before-quit", (e) => {
    if (maintenance || closing) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    closing = true;
    if (win && !win.isDestroyed()) win.close();
    stop()
      .then(() => app.exit(failedStartup ? 1 : 0))
      .catch(() => app.exit(1));
  });
  app.on("window-all-closed", () => {
    if (!closing) app.quit();
  });
  app
    .whenReady()
    .then(start)
    .catch((cause) => {
      if (smoke) console.error(cause.message);
      fatal(
        "Unable to start SmartScan. Check disk space, library permissions, database compatibility and bundled OCR resources. Reinstall offline if needed.",
      );
    });
}
