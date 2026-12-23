# Desktop architecture

SmartScan 1.0.0-rc.1 is a Full Offline evaluation build. The Electron 45.8.2 main process owns a single window, native menus, local help, backup and restore, diagnostics, download dialogs and a private subprocess. The system browser and WebView2 are unnecessary. A second launch focuses the first window. File associations and automatic opening of command-line paths are not enabled. Use Browse or drag and drop. The Batches folder picker requests confirmation before importing supported files from subfolders.

The sandboxed React renderer has no Node, preload or custom IPC bridge. It uses standard file inputs, same-origin requests and downloads. Main restricts requests, top-level navigation, webviews and popups. Every launch generates a random 32-byte credential. The backend receives it and the library location over stdin. It binds 127.0.0.1 on an OS-assigned port and reports the port and versions via stdout. Electron injects a header only on that origin. The backend checks the exact Host, session secret, browser origin and existing write header. Readiness, static assets and exports are all protected. The CLI and development server remain separate.

A one-directory PyInstaller bundle keeps the CPython interpreter, multiprocessing, SQLite, OpenCV, PDFium and other dependencies together. The entry point runs freeze_support before loading the service. OCR uses the adjacent executable and tessdata. The main process waits for readiness and reports startup failure. Closing the input pipe tells Uvicorn to exit and drain workers. A slow native operation can delay shutdown. Crash recovery requires restarting. The next launch marks interrupted jobs for review. Access logs are disabled.

## Storage

Read-only resources include app, backend, frontend, ocr, help and licenses under resources. The resource manifest covers their staged regular files. Electron runtime files outside resources are covered by the distribution checksum. A full check runs at first launch for a new manifest, then sizes are checked at startup. Help → Diagnostics repeats the hashes and shows local storage, space and engine versions. The manifest detects accidental damage and is not a signature.

The Electron profile normally resides under %APPDATA%/SmartScan on Windows, ~/.config/SmartScan on Linux and ~/Library/Application Support/SmartScan on macOS. Confirm the actual path in Diagnostics. library contains the managed database and documents. Window state and the bounded event log are siblings. The renderer session is ephemeral. Server preferences persist in SQLite. Browser-only state such as a last chosen batch profile may reset. Never run two copies against the same storage.

### Frozen Windows job execution

The Windows build uses a bounded pool of coordinator threads. Each invokes one fresh copy of the frozen backend in worker mode, with a private JSON stdin pipe for file references, job IDs and any password. Only the import/processing worker, batch executor and output bundler are selectable. No Python pickles or executable commands come from the renderer. Each process exits after one submission. This trades additional startup cost for isolation from previous jobs. Linux and source installations continue to use the spawned Python process pool.
