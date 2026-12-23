# Offline resources

Full Offline contains Electron and Chromium, the compiled React application with Inter fonts, a frozen Python runtime, PDF and image processing, SQLite search, batch processing and Tesseract 5.5.0. The Python CLI is a development interface. End users launch the desktop program.

The four official tessdata_fast files are pinned at 87416418657359cb625c412a48b6e1d6d41c29bd. eng, ara and fra enable language selection and combined OCR. osd supplies orientation analysis. PDF font and pdf, txt and tsv configurations accompany the executable. See desktop/checksums.txt and resources/manifest.json. The shipped app never tries to install a missing file. Help → Diagnostics verifies installed resources. Repair with a complete trusted installer.

There are no approved production AI weights. No Torch, EasyOCR or general model importer is exposed. No smaller Core installer or separate downloadable packs are needed for the advertised feature set. Unsupported or untrusted packs must not be copied into the installation.
