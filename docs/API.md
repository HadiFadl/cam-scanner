# Local API

The machine-readable schema is at [OpenAPI JSON](http://127.0.0.1:8000/openapi.json). Routes below share `/api/v1`. Use JSON except for multipart imports. Mutations require `X-SmartScan: 1` and body requests require Content-Length. Use the same origin as the UI.

| Method | Route | Purpose |
|---|---|---|
| GET | /health, /ready | Liveness and database readiness |
| GET, PUT | /settings | Read storage use and preferences or replace preferences |
| POST | /cleanup | Remove unused cached previews while idle |
| GET, POST | /documents | Search with q, sort (name or recent), offset and limit, or create with name and optional settings |
| GET, PATCH, DELETE | /documents/{id} | Read ordered pages, rename or update defaults with name, or remove project and files |
| POST | /documents/{id}/files | Repeated multipart files and optional password, returns import job |
| GET | /documents/{id}/pages | Ordered pages |
| POST | /documents/{id}/pages/reorder | Supply every page once in ids, with revision |
| GET, DELETE | /pages/{id} | Inspect or remove a page |
| GET, PATCH | /pages/{id}/settings | Read controls or send revision and full settings |
| GET | /pages/{id}/original, /thumbnail, /uncut, /before, /preview | PNG display assets. Append the asset name to the page path. Pass revision on processed assets. Uncut is for raster trim |
| POST | /pages/{id}/duplicate, /detect, /process | Duplicate a reference or start detection or processing, optionally with a revision query |
| POST | /documents/{id}/process | Optional ids, revision and settings. Applies enhancement and deskew to eligible pages while retaining geometry |
| POST | /documents/{id}/export | Optional ids, revision, filename and config (Phase 4 Export model). Use page settings for edits |
| GET | /jobs/{id} | State, progress, total, revision, error and output |
| POST | /jobs/{id}/cancel, /retry | Request cancellation or enqueue a retry |
| GET | /exports/{id}, /exports/{id}/download | Metadata and validated attachment by job ID |

Example sequence using a local test file. Replace the placeholders with IDs from the preceding responses.

```sh
base=http://127.0.0.1:8000/api/v1
curl -H 'X-SmartScan: 1' --json '{"name":"Notes"}' "$base/documents"
curl -H 'X-SmartScan: 1' -F files=@docs/samples/input.png "$base/documents/DOC/files"
curl "$base/jobs/JOB"
curl -H 'X-SmartScan: 1' --json '{"filename":"Notes","config":{"format":"pdf"}}' "$base/documents/DOC/export"
curl "$base/jobs/EXPORT_JOB"
curl -f "$base/exports/EXPORT_JOB/download" -o Notes.pdf
```

Wait for each 202 job to leave queued/running before continuing. Completed and review have results. Inspect review warnings. Failed, interrupted and cancelled are terminal. Import totals expand as pages are discovered. Responses for application errors include code, message and retry. A 409 indicates stale state or conflicting work, 413/415 indicate size/type, 422 indicates validation failure, 429 indicates a full queue and 507 indicates disk quota. Reload current revisions before retrying a conflict. Omitted ids means all pages in project order.

## Phase 6 routes

Continue using /api/v1, the local request header and the job polling and download contract above.

| Method | Path | Operation |
|---|---|---|
| GET | /ocr/status, /ocr/providers, /ocr/languages | Tesseract availability, version, installed models and missing packs |
| POST | /pages/{id}/ocr, /documents/{id}/ocr | Enqueue recognition. Optional document revision and ids. Controls in ocr |
| GET, DELETE | /pages/{id}/ocr | Current result or unindexed state, or remove result and invalidate pending publication |
| GET | /pages/{id}/ocr/image?key=… | Versioned OCR proof for word overlays |
| GET | /documents/{id}/text | Page results with offset and limit |
| POST | /documents/{id}/text/export | ids, format txt/json/tsv and optional separator. Returns attachment |
| POST | /documents/{id}/export | Add ocr for searchable output. saved_ocr reuses stored page controls. include_text adds TXT in ZIP |
| GET | /search | q, optional doc, offset, limit |
| POST | /search/reindex | Rebuild FTS5 from current results |
| GET, POST | /profiles | List or create a profile |
| GET, PATCH, DELETE | /profiles/{id} | Read, replace editable profile fields, or delete a custom profile |
| GET, POST | /batches | Last 50 batches or create draft with documents, profile, optional overrides and combine |
| GET, DELETE | /batches/{id} | Status with item jobs or remove inactive history |
| POST | /batches/{id}/start, /cancel, /retry | Start snapshot, request cancellation or retry unfinished jobs |
| GET | /batches/{id}/items, /report, /download | Item list, JSON report or archive/combined PDF |

Example recognition request body

```json
{"ocr":{"languages":"eng+ara+fra","psm":6,"dpi":300,"preprocess":"gray","orientation":true}}
```

Example batch request body

```json
{"documents":["DOC1","DOC2"],"profile":{"name":"Office","config":{"profile":"balanced"},"ocr":{"languages":"eng"}},"overrides":{"DOC2":{"name":"Preserve"}},"combine":false}
```

Use profile values without the read-only id and builtin properties. Review /openapi.json for validated fields. A batch item job ID identifies its individual download. Search terms in GET URLs may be recorded by browser or proxy history. Keep access logging disabled.
