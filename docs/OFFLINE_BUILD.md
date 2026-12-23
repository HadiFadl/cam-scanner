# Build inputs versus runtime

A networked builder normally resolves the locked Python and npm trees and fetches the external assets in desktop/checksums.txt. Only a builder explicitly given --fetch contacts the upstream resource URLs. The installed program never calls the build scripts.

To reuse a local kit, put the corresponding Electron ZIP, tess.exe on Windows, and the four traineddata files under build/kit with their exact listed names. Run desktop/stage.py without --fetch, optionally specifying --kit PATH. A missing or modified input fails staging. Linux also uses native Tesseract and its installed configs, font and shared libraries. Preserve their versions and license records.

For an isolated builder additionally provision the matching OS, pinned Node and npm cache, Python and uv caches, NSIS and 7-Zip or native archive tools. Use npm ci --offline and uv sync --offline only after mirroring all required wheels and build requirements. No independently tested full developer kit is delivered. Locked dependencies and resource hashes support repeatable input selection. Archive timestamps, signatures and native host libraries preclude a bit-identical build promise.
