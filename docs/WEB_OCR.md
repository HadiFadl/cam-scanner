# Local browser recognition

Use Node 24 in web. After npm ci run npm run resources:prepare with TESSDATA_PREFIX set to the directory of approved packs. GitHub Actions may instead run npm run resources:prepare -- --fetch to obtain exactly the same eng, ara, fra and osd files at tessdata_fast commit 87416418657359cb625c412a48b6e1d6d41c29bd. The script checks desktop/checksums.txt before staging. Generated files under public/ocr are ignored.

Recognition uses a same-origin Tesseract.js worker with an explicit LSTM runtime, single text block segmentation and no remote CDN or model cache. The orientation pack is staged for compatibility but automatic orientation detection is not enabled. Rotate first. Text, confidence and word boxes stay in the page record. Geometry or preset changes invalidate recognition. Re-run recognition after restoring an original-file backup. Search normalization strips combining marks without modifying the original text. ArabicOCR stays available in the Python source edition.

### Review individual words

After recognizing a page, open **Correct recognized words** in the text
review panel. The picker starts at the first low-confidence word that could
be matched to the transcript and lists all words with a verified position.
Choose a word, check it against the page preview and save your correction.
The transcript, library search, text downloads and searchable PDF use the
reviewed wording. The original recognition is retained in the local OCR
record. Use Undo to restore the previous wording. Run recognition again
to review an older record that lacks word positions.
