# SmartScan user guide

1. Start the [local app](../README.md) and open http://127.0.0.1:8000/. Browse or drop JPEG, PNG or PDF files. Review filenames and remove unwanted items before importing. New document can also create an empty project. Import inside an editor adds pages. For an encrypted file, enter its password only if authorized to keep a decrypted working copy.
2. Find saved projects by search or sort. Use the pencil to rename and the trash button to delete a project. Project deletion removes the application's copies and exports. Keep independent backups.
3. Select a page. Auto Scan tries to find the sheet and correct perspective. Inspect warnings. Choose Crop to drag corners or focus each handle and use arrows. Pan by dragging the background and zoom with the toolbar. Apply crop saves the polygon. Cancel discards the working polygon. Full image and Reset crop let you recover the edges.
4. Use Orientation to rotate or deskew. Use Magic Color for documents and Photo Enhance for portraits. The photo policy disables paper whitening and automatic trimming. Auto slider values depend on the image. Adjust one slider to override its default. Reset enhancement keeps the page geometry. Reset page clears all edits.
5. Compare shows aligned before and after frames. Use the dropdown for the source, enhanced view, side by side or a draggable divider. Page margins trims internal whitespace after geometry correction. Review the proposed rectangle with Adjust margins and restore full margins if needed. Blank or uncertain pages may remain unchanged.
6. For digital PDFs, keep native edits to retain selectable text and vectors. A rectangular CropBox hides content. **It cannot redact sensitive data.** Rasterization requires explicit action and can lose text, annotations and vectors.
7. Reorder thumbnails by dragging or using Move up/down. Duplicate creates another editable reference. Delete removes the page from the order. Select checkboxes to apply a preset and deskew to a group. This retains individual crops and skips protected native and photo settings. Process saved settings renders without copying controls. Cancel takes effect between safe stages. Check failed pages and retry.
8. Wait for Saved and inspect the result. In Export, choose the format first, then export all pages or limit the scope to the selection. Set the quality profile and resolution. Expand **Advanced layout and image options** for paper, margins, color and encoding. Native PDF content remains native unless rasterization was enabled. JPEG quality applies to lossy encoding. Multiple images download as ZIP. Read the warnings and download after validation. Review final files for clipping, small text and color accuracy.
9. Settings controls import defaults, preview resolution, output profile, theme and worker count. Restart after changing concurrency. Clear unused previews to free space.

## Interface language and sample workflow

In web Settings, select English, French or Arabic under **Language**. In desktop Settings, change **Interface language** and save the settings. Changing the interface language leaves OCR language choices independent. Arabic reverses the reading order of navigation and controls while document images and crop coordinates retain their original orientation.

Use **How it works** on the web or **Help** on desktop to download a synthetic invoice and practice cropping, recognition and searchable PDF export. The desktop guide is bundled with the app.

## Keyboard

Use Ctrl (Cmd on macOS) with O to import, S to flush pending settings, E to export, Z to undo and Shift+Z to redo. Use left/right arrows for pages, +/− to zoom and Escape to cancel crop or close an idle dialog. Standard Tab and Enter work with controls. The first keyboard link skips navigation and moves focus to the page content. Slider changes within 320 ms share a history step. History covers the current page's settings during editing and resets when reloading or changing pages. Saved settings and order survive restarts. Deletion has no undo.

## Text, search and batches

Select **Text** in the editor, choose all languages present and run recognition. Use the word boxes to check the transcript. The score is an estimate. Read the [recognition guide](OCR.md) for page selection, copy and text downloads. Use the library search box for indexed phrases or the search below the recognition image for the current document. An unindexed page may contain the term even if no match appears.

Choose **Searchable PDF** in Export to create a selectable copy. Enable the TXT option for a ZIP with both documents. Open **Batches** from the library to import a set of separate files, save a profile or process existing documents. [Batch instructions](BATCH_PROCESSING.md) cover partial failures and retry.

## Review a difficult scan

1. Import the page. For a camera photo choose Auto Scan. If the page needs review, open Crop, choose a boundary and check all four handles before Apply crop. Use Full image if the proposal misses a mark.
2. Choose Optical Scan and open Quality and processing. Compare the aligned before and after. Reduce Shadow removal for halos. Recapture clipped highlights or severe blur.
3. Choose Official Document for stamps, Receipt Scan for long paper, Book Scan for a dark gutter, or Photo Enhance for a portrait. Flatten curved pages before capture. These modes cannot recover obscured text.
4. Check marginal writing, export and reopen. Choose searchable PDF only with the required local language packs. Leave native digital pages intact.

[Examples](QUALITY_ASSURANCE.md)

## Web camera, temporary sessions and offline use

Open **Camera**. Use **Capture now**, or hold steady for automatic capture. Inspect the preview, then choose **Keep page** or **Retake**. Use **Next page** to resume automatic capture, or capture the next page manually. Import the kept pages when done. If the browser cannot start the camera, use the device camera or import a file.

Turn on **Temporary session** in web Settings to open a separate, tab-only library. Export or back up anything you want to keep before selecting **End session**, reloading or closing the tab. **Storage and restore** in the library accepts document backups. Restored documents follow the storage mode of the current library.

In Settings, **Prepare for offline use** caches and verifies the application and OCR resources. Wait for verification before going offline. Close every SmartScan tab and reopen when an update asks you to do so. Browser storage estimates cover the site, including cached resources. Keep a separate backup in case the browser evicts site data.

## Phase 8 desktop candidate

Follow [installation](OFFLINE_INSTALLATION.md). Open F1 for local help and Help → Diagnostics to check languages and files. Use [backup and restore](BACKUP_RESTORE.md) before changing versions. See [troubleshooting](TROUBLESHOOTING.md) for recovery.
