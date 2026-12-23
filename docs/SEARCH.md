# Local search

The library's main search field matches titles and indexed pages. The recent-document filter separately narrows cards by title. Inside Text, use Find text to scope results to that document. Select a result to navigate to the stable page ID, even after reordering. Results display the current page number. Cards show how many pages are indexed. A missing result can mean text is absent, unindexed or misrecognized.

SQLite FTS5 uses unicode61. Search stores a separate normalized string using case folding, Unicode NFD, removal of nonspacing marks and formatting controls, and whitespace collapse. The raw transcription is never rewritten. This allows ecole to find école, and unvocalized Arabic to find many marked variants. It also folds certain letter distinctions. Arabic and Western digit forms remain distinct. There is no stemming, translation or linguistic equivalence guarantee.

Queries use bound parameters and quoted tokens. Keywords are joined by AND. Begin with a double quote for a phrase. Punctuation is tokenized, so dates and identifiers may match across punctuation differences. Up to 32 terms are used. The API supports offset and limit and the UI shows the first 40 matches. Snippets and highlights use normalized text.

Import indexes eligible native PDF text. Explicit recognition publishes page text, its proof and FTS entry together. Page revisions and page or document deletion invalidate entries through database triggers. Reordering uses current page positions. Duplicated pages require recognition. Removing indexed text leaves source bytes unchanged. POST /api/v1/search/reindex rebuilds from stored results and never runs OCR. Older projects without recognition require a first recognition pass.
