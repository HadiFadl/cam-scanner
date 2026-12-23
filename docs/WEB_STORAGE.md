# Document storage

SmartScan uses a versioned Dexie database named smartscan-web-v1. Each document transaction stores ordered page references to immutable Blob inputs. The editor checks the last saved revision before mutation, keeps ten undo states in memory and deletes the entire record on confirmed removal. Reload before editing after another tab changes the library.

A .smartscan backup contains one document, binary originals and a small JSON header for order and rotation. Restore revalidates inputs and creates a separate copy. Only restore your own trusted files. Backups and IndexedDB are unencrypted. Browser quotas, site-data clearing and private browsing can remove data. The estimate includes other projects on the same origin.

Settings → Temporary session uses an in-memory library that is separate from saved documents. Turn it on before importing. Returning to the saved library discards temporary documents after confirmation. Reloading the tab loses temporary content. The option does not prevent operating system caching, download history or saving exported files to disk. Backup excludes recognized text. Run OCR again after restoring.

Some private WebKit profiles reject storing Blob values. On supported serialization errors the app retries a single time with source bytes and MIME type, preserving shared references and checking the document revision again. A quota error does not trigger this retry or overwrite previous edits.
