# Document storage

SmartScan uses a versioned Dexie database named smartscan-web-v1. Each document transaction stores ordered page references to immutable Blob inputs. The editor checks the last saved revision before mutation, keeps ten undo states in memory and deletes the entire record on confirmed removal. Reload before editing after another tab changes the library.

A .smartscan backup contains one document, binary originals and a small JSON header for order and rotation. Restore revalidates inputs and creates a separate copy. Only restore your own trusted files. Backups and IndexedDB are unencrypted. Browser quotas, site-data clearing and private browsing can remove data. The estimate includes other projects on the same origin.
