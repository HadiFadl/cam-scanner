# Browser privacy

The editor has no document upload endpoint. Its workers load scripts, language files, fonts and WebAssembly under the same project path. The host still sees ordinary static requests including IP and requested resource names. OCR language selection can affect which packs are fetched. No user content is intentionally sent. Do not put personal data in a URL.

The content security policy restricts worker and connection destinations. A GitHub Pages project path is not an origin boundary. Other code on the origin may read IndexedDB. Use a dedicated origin before relying on site isolation. Treat downloaded ZIP, PDF and backup files as sensitive. Clearing the library removes local records, not downloaded copies. Browser settings can clear the origin including cached assets, preferences and other apps sharing that origin.
