# Security and privacy

Use a trusted single-user computer. Bind only to loopback. Never publish this server or forward a port to a shared network. There are no accounts, authentication, encrypted storage or TLS. Other local processes can call the API. Browser protections include a local Host allowlist, exact HTTP Origin matching when provided, cross-site request rejection, no cross-origin grants, a custom header on writes, same-origin resource policy and a restrictive content security policy in the built app.

Use an empty dedicated SMARTSCAN_DATA directory with private OS permissions. The service creates and cleans its .smartscan-tmp directory and unused preview folders. Source names are metadata. UUIDs identify files and database rows. Downloads use sanitized names. Page deletion retains source bytes until project deletion. File deletion is ordinary filesystem removal. Browser caches, exports, backups and SQLite remnants can persist. Never rely on cropping or metadata stripping for redaction.

PDF passwords travel locally to the worker and are excluded from persisted jobs and settings. Authorized imports can leave plaintext working copies, exports and previews. Access logging is disabled in launch commands. Application errors omit parser traces. Do not log upload bodies or enable diagnostic access logs on private projects. There is no cloud processing or telemetry. Embedded scripts and attachments are never intentionally run or opened by SmartScan. Preserved PDF structures can still be dangerous in external viewers.

## Operational limits

* HTTP body up to 101 MiB including multipart overhead, 50 MiB per file and up to 100 MiB of source data per project. Signature, MIME, parsing and dimension checks run before publication. Projects retain up to 100 imported pages and at most 100 ordered references. Removing a page does not reclaim its import budget.
* Existing engine checks include 25 million pixels per decoded image and a 250 million pixel cumulative budget for applicable operations. Preview edges span 480–1800 pixels, initially 1200. Larger or unusually complex files may fail earlier.
* Queue capacity is 32 active and waiting jobs. Default two local workers. Cancellation and the 300-second elapsed-time check are cooperative at progress boundaries. Native parsing can block within a page. Worker processes are not security sandboxes. The quota is checked around publication and temporary use can exceed it. Keep ample free space.
* Quit before backup. Restart after a worker crash. Retry interrupted jobs with unchanged settings or reselect source files for interrupted imports. Use Settings to clean unused previews. Treat PDF feature-loss, signature and existing OCR warnings seriously. No automated check guarantees preservation of every detail.

## Recognition and search

Raw transcriptions, normalized FTS terms, invisible layers, recognition proofs, job snapshots and exported text are sensitive plaintext. Protect the entire storage directory. Search queries can appear in URL histories and third-party proxy logs. Keep access logging off. Review clipboard and download destinations. Removing indexed text does not remove copies previously exported. Database deletion and ordinary cleanup do not guarantee forensic erasure.

Configure only a trusted local Tesseract binary and trusted tessdata. The executable is selected by server environment, never an upload field. Tesseract receives validated argument lists, runs with a timeout and limited OpenMP parallelism, and uses private temporary paths. Its process inherits local permissions. Installation and model retrieval are manual. Do not point the service at untrusted executables or a public interface. The [batch limits](BATCH_PROCESSING.md) apply in addition to individual document limits.

## Phase 7 review

The review covered the HTTP upload and download paths, bounded decoders, PDF routing, preview cache, parameterized SQLite calls, ZIP assembly, OCR subprocesses, batch limits and model loading. Startup now refuses symbolic links in the library before SQLite initialization or cleanup. Temporary directories request mode 0700. File responses for preview and export reject final symlinks. Oversized Content-Length strings are rejected before integer conversion. The CPU mask interface accepts only pinned bytes, no untrusted Python checkpoints or user-chosen executables. No weights are enabled.

Use a dedicated private directory on a trusted disk. Startup checks cannot prevent a concurrent local process replacing a parent directory later. Large library traversal adds startup work. Neither inference deadlines nor queue limits sandbox native decoders or cap all process-tree memory. No public deployment, shared library, forensic deletion or unrestricted untrusted input guarantee. See [dependency review](DEPENDENCY_LICENSES.md).

## Phase 8 desktop candidate

The [desktop shell](DESKTOP_ARCHITECTURE.md) authenticates same-origin loopback traffic and restricts navigation. Protect the unencrypted profile and backups using OS permissions and disk encryption. A local process running as the user can alter unsigned files. Resource hashes alone cannot establish publisher identity.
