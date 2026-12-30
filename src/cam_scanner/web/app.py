"""Single-user HTTP boundary. CPU and document parsing stay in worker processes."""

import errno
import hashlib
import json
import logging
import multiprocessing
import os
import re
import secrets
import shutil
import sqlite3
import sys
from concurrent.futures import ProcessPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Lock
from time import time
from typing import Annotated, Literal

from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    File,
    Form,
    Query,
    Request,
    Response,
    UploadFile,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .schemas import (
    Controls,
    Job,
    Name,
    Output,
    Page,
    Prefs,
    Project,
    Revision,
    Selection,
)
from .storage import Problem, db, init, one, pages, staging_dir, touch, uid, usage
from .vision_review import recommend
from .workers import run

LOG = logging.getLogger("smartscan")
ACTIVE = "state IN ('running','queued')"
PREFIX = "/api/v1"


def error(message: str, status: int) -> JSONResponse:
    return JSONResponse(
        {
            "code": f"local_{status}",
            "message": message,
            "retry": status in (409, 429, 503, 507),
        },
        status_code=status,
    )


def request_failure(request: Request, exc: Exception) -> JSONResponse:
    """Report the failing operation without leaking paths, filenames or request data."""
    endpoint = request.scope.get("endpoint")
    operation = {
        "create": "Create document",
        "upload": "Import files",
        "status": "Check import progress",
        "delete": "Remove document",
    }.get(getattr(endpoint, "__name__", ""), "Local request")
    stage = getattr(request.state, "stage", "request")
    win = getattr(exc, "winerror", None)
    sql = getattr(exc, "sqlite_errorcode", None)
    number = getattr(exc, "errno", None)
    code = type(exc).__name__
    if isinstance(sql, int):
        code = f"SQLITE-{sql}"
    elif isinstance(win, int):
        code = f"WIN-{win}"
    elif isinstance(number, int):
        code = f"OS-{number}"
    reason = "Restart SmartScan and retry. If this persists, share the error code."
    status = 503
    if number == errno.ENOSPC or win in (39, 112) or sql == sqlite3.SQLITE_FULL:
        reason = "The disk is full. Free space and retry."
        status = 507
    elif win in (32, 33) or (
        isinstance(sql, int)
        and sql & 255 in (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED)
    ):
        reason = "The library is locked. Close other copies of SmartScan and retry."
    elif isinstance(exc, PermissionError) or (
        isinstance(sql, int) and sql & 255 == sqlite3.SQLITE_READONLY
    ):
        reason = "Access denied. Check write permissions for the library shown under Help → Diagnostics."
    elif win == 206 or number == errno.ENAMETOOLONG:
        reason = "The library path is too long."
    elif isinstance(exc, FileNotFoundError):
        reason = "A required local file or directory is missing. Restart SmartScan."
    elif isinstance(exc, sqlite3.DatabaseError):
        reason = "Cannot access the library database. Keep your library and check Help → Diagnostics."
    detail = f"{stage}:{code}"
    LOG.error(json.dumps({"event": "request_failed", "detail": detail}))
    result = error(f"{operation} failed [{detail}]. {reason}", status)
    result.headers["X-SmartScan-Failure"] = detail
    return result


def prefs(c) -> Prefs:
    row = c.execute("SELECT value FROM preferences").fetchone()
    return Prefs.model_validate_json(row[0]) if row else Prefs()


def with_interface_locale(c, value: Prefs) -> Prefs:
    row = c.execute("SELECT value FROM interface_locale WHERE id=1").fetchone()
    return value.model_copy(update={"locale": row[0]}) if row else value


def collect(root: Path, startup: bool = False) -> None:
    with db(root, True) as c:
        if c.execute(f"SELECT 1 FROM jobs WHERE {ACTIVE}").fetchone():
            raise Problem("Wait for active jobs before cleaning up.", 409)
        if startup:
            shutil.rmtree(staging_dir(root), ignore_errors=True)
            staging_dir(root)
        for row in c.execute("SELECT id FROM documents"):
            doc = root / row[0]
            keep = {p["result"]["key"] for p in pages(c, row[0]) if p["result"]}
            for folder in (doc / "cache").glob("*"):
                if folder.name not in keep:
                    shutil.rmtree(folder, ignore_errors=True)


def queue(c, doc: str, kind: str, data: dict, key: str | None = None) -> dict:
    document = one(c, "documents", doc)
    if c.execute(f"SELECT count(*) FROM jobs WHERE {ACTIVE}").fetchone()[0] >= (
        100 if data.get("batch") else 32
    ):
        raise Problem("Queue full. Wait for running tasks.", 429)
    key = key or uid()
    data["prefs"] = prefs(c).model_dump()
    if kind == "import":
        data["defaults"] = document["settings"]
    rows = data.get("pages", [])
    if kind in ("process", "detect"):
        for p in rows:
            c.execute("UPDATE pages SET status='queued' WHERE id=?", (p["id"],))
    c.execute(
        "INSERT INTO jobs(id,doc,kind,revision,state,progress,total,created,payload) VALUES(?,?,?,?,'queued',0,?,?,?)",
        (
            key,
            doc,
            kind,
            document["revision"],
            len(rows or data.get("files", [])),
            time(),
            json.dumps(data),
        ),
    )
    if kind == "ocr":
        c.executemany(
            "INSERT OR REPLACE INTO requests VALUES(?,?)",
            [(p["id"], key) for p in rows],
        )
    return one(c, "jobs", key)


def snapshot(c, doc: str, selection: Selection) -> list[dict]:
    d = one(c, "documents", doc)
    if selection.revision is not None and selection.revision != d["revision"]:
        raise Problem("Document changed. Reload before exporting.", 409)
    rows = pages(c, doc)
    if selection.ids is not None:
        rows = [r for r in rows if r["id"] in selection.ids]
        if len(rows) != len(selection.ids):
            raise Problem("Selection does not belong to this document")
    if not rows:
        raise Problem("Choose at least one page")
    for r in rows:
        r.pop("result", None)
    return rows


def save_settings(c, row: dict, settings: Controls) -> None:
    if row["info"]["native"] and not settings.rasterize and settings.corners:
        a, b, d, e = settings.corners
        if a[1] != b[1] or b[0] != d[0] or d[1] != e[1] or e[0] != a[0]:
            raise Problem("Use a rectangular native PDF crop")
    c.execute(
        "UPDATE pages SET settings=?,revision=revision+1,result=NULL,status='pending' WHERE id=?",
        (settings.model_dump_json(), row["id"]),
    )
    c.execute(
        f"UPDATE jobs SET cancel=1 WHERE doc=? AND kind IN ('process','detect') AND {ACTIVE} AND json_array_length(payload,'$.pages')=1 AND json_extract(payload,'$.pages[0].id')=?",
        (row["doc"], row["id"]),
    )
    touch(c, row["doc"])


class FrontendFiles(StaticFiles):
    """Keep executable asset types independent of Windows registry associations."""

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        media = {
            ".js": "text/javascript",
            ".mjs": "text/javascript",
            ".css": "text/css",
            ".html": "text/html",
            ".woff2": "font/woff2",
        }.get(Path(path).suffix.lower())
        if media and isinstance(response, FileResponse) and response.status_code == 200:
            response.headers["content-type"] = media
        return response


def create_app(
    directory: Path | None = None,
    *,
    session: str | None = None,
    authority: str | None = None,
    frontend: Path | None = None,
) -> FastAPI:
    root = (directory or Path(os.getenv("SMARTSCAN_DATA", "data"))).absolute()
    limit = int(os.getenv("SMARTSCAN_STORAGE_MB", "4096")) * 1024**2

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        init(root)
        collect(root, True)
        with db(root) as c:
            workers = prefs(c).concurrency
        if sys.platform == "win32" and getattr(sys, "frozen", False):
            from .frozen_pool import FrozenPool

            executor = FrozenPool(max_workers=workers)
        else:
            executor = ProcessPoolExecutor(
                max_workers=workers, mp_context=multiprocessing.get_context("spawn")
            )
        with executor as pool:
            app.state.pool = pool
            LOG.info(json.dumps({"event": "ready", "workers": workers}))
            yield

    app = FastAPI(
        title="SmartScan",
        version="1.0.0-rc.11",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
    )
    router = APIRouter(prefix=PREFIX)
    vision_lock = Lock()
    vision_digest = os.getenv("SMARTSCAN_OLLAMA_DIGEST", "") if session else ""

    @app.middleware("http")
    async def local(request: Request, call_next):
        if session is not None and (
            request.headers.get("host") != authority
            or not secrets.compare_digest(
                request.headers.get("x-smartscan-session", "").encode(),
                session.encode(),
            )
        ):
            return error("Desktop session required", 403)
        origin = request.headers.get("origin")
        if (
            request.url.hostname not in ("127.0.0.1", "localhost", "::1")
            or (origin and (origin != "http://" + request.headers["host"]))
            or request.headers.get("sec-fetch-site") == "cross-site"
        ):
            return error("Only local requests are allowed", 403)
        if (
            request.method not in ("GET", "HEAD")
            and request.headers.get("x-smartscan") != "1"
        ):
            return error("Missing local request header", 403)
        if request.method in ("POST", "PATCH", "PUT"):
            size = request.headers.get("content-length", "")
            if len(size) > 12 or not size.isdecimal() or int(size) > 101 * 1024**2:
                return error("Request exceeds the upload limit", 413)
        try:
            response = await call_next(request)
        except Exception as exc:  # noqa: BLE001 - expose only sanitized codes
            response = request_failure(request, exc)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'"
        )
        if request.url.path.startswith(PREFIX):
            response.headers.setdefault("Cache-Control", "no-store")
        return response

    @app.exception_handler(Problem)
    async def problem(request: Request, exc: Problem):
        return error(str(exc), exc.status)

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc: RequestValidationError):
        return error("Invalid request. Check file, crop coordinates or settings.", 422)

    def connection():
        with db(root) as c:
            yield c

    Conn = Annotated[sqlite3.Connection, Depends(connection)]

    def submit(job: dict, password: str | None = None) -> dict:
        def done(future):
            if future.exception():
                with db(root, True) as c:
                    c.execute(
                        f"UPDATE jobs SET state='failed',error='Worker stopped. Restart and retry.',finished=? WHERE id=? AND {ACTIVE}",
                        (time(), job["id"]),
                    )

        app.state.pool.submit(run, root, job["id"], password, limit).add_done_callback(
            done
        )
        return job

    @router.get("/health")
    def health() -> dict:
        return {"status": "ok"}

    @router.get("/ready")
    def ready(c: Conn) -> dict:
        c.execute("SELECT count(*) FROM documents")
        return {"status": "ready", "name": os.getenv("SMARTSCAN_NAME", "SmartScan")}

    @router.get("/settings")
    def settings(c: Conn) -> dict:
        return {
            "values": with_interface_locale(c, prefs(c)),
            "bytes": usage(root),
            "limit": limit,
        }

    @router.put("/settings")
    def preferences(value: Prefs) -> Prefs:
        with db(root, True) as c:
            if prefs(c).edge != value.edge:
                c.execute(
                    "UPDATE pages SET revision=revision+1,result=NULL,status='pending'"
                )
            c.execute(
                "INSERT OR REPLACE INTO preferences VALUES(1,?)",
                (value.model_dump_json(exclude={"locale"}),),
            )
            if "locale" in value.model_fields_set:
                c.execute(
                    "INSERT OR REPLACE INTO interface_locale VALUES(1,?)",
                    (value.locale,),
                )
            return with_interface_locale(c, value)

    @router.post("/cleanup")
    def cleanup() -> dict:
        collect(root)
        return {"bytes": usage(root)}

    @router.post("/documents", status_code=201)
    def create(body: Name, request: Request) -> Project:
        request.state.stage = "new-db"
        key = uid()
        with db(root, True) as c:
            c.execute(
                "INSERT INTO documents(id,name,created,modified,settings) VALUES(?,?,?,?,?)",
                (
                    key,
                    body.name,
                    time(),
                    time(),
                    body.settings.model_dump_json() if body.settings else "{}",
                ),
            )
            request.state.stage = "new-folder"
            (root / key).mkdir()
            request.state.stage = "new-save"
            return Project(**one(c, "documents", key), pages=[])

    @router.get("/documents")
    def library(
        c: Conn,
        offset: int = Query(0, ge=0),
        limit: int = Query(50, ge=1, le=100),
        q: str = "",
        sort: Literal["name", "recent"] = "recent",
    ) -> list[dict]:
        order = "name COLLATE NOCASE" if sort == "name" else "modified DESC"
        return [
            dict(r)
            for r in c.execute(
                f"""SELECT id,name,modified,revision,(SELECT count(*) FROM pages JOIN recognition ON pages.id=recognition.page WHERE pages.doc=d.id) AS indexed_count,(SELECT count(*) FROM pages WHERE doc=d.id) AS count,(SELECT id FROM pages WHERE doc=d.id ORDER BY pos LIMIT 1) AS thumbnail FROM documents d WHERE instr(lower(name),lower(?)) ORDER BY {order} LIMIT ? OFFSET ?""",
                (q, limit, offset),
            )
        ]

    @router.get("/documents/{doc}")
    def project(doc: str, c: Conn) -> Project:
        c.execute("BEGIN")
        return Project(
            **one(c, "documents", doc),
            pages=pages(c, doc),
            local_crop_review=bool(vision_digest),
        )

    @router.patch("/documents/{doc}")
    def rename(doc: str, body: Name) -> dict:
        with db(root, True) as c:
            one(c, "documents", doc)
            c.execute(
                "UPDATE documents SET name=?,settings=coalesce(?,settings) WHERE id=?",
                (
                    body.name,
                    body.settings.model_dump_json() if body.settings else None,
                    doc,
                ),
            )
            touch(c, doc)
            return one(c, "documents", doc)

    @router.delete("/documents/{doc}")
    def delete(doc: str) -> dict:
        with db(root, True) as c:
            one(c, "documents", doc)
            if c.execute(
                f"SELECT 1 FROM jobs WHERE doc=? AND {ACTIVE}", (doc,)
            ).fetchone():
                raise Problem("Cancel active work before deleting.", 409)
            c.execute("DELETE FROM documents WHERE id=?", (doc,))
            shutil.rmtree(root / doc)
        return {"deleted": True}

    @router.post("/documents/{doc}/files", response_model=Job, status_code=202)
    def upload(
        request: Request,
        doc: str,
        files: Annotated[list[UploadFile], File()],
        password: Annotated[str | None, Form()] = None,
    ):
        if not 1 <= len(files) <= 100:
            raise Problem("Choose 1–100 files")
        key = uid()
        request.state.stage = "upload-folder"
        staging = staging_dir(root)
        folder = staging / key
        request.state.stage = "upload-workdir"
        folder.mkdir()
        request.state.stage = "upload-copy"
        items = []
        try:
            for file in files:
                ident = uid()
                digest = hashlib.sha256()
                size = 0
                signature = file.file.read(8)
                file.file.seek(0)
                mime = next(
                    (
                        v
                        for k, v in [
                            (b"%PDF-", "application/pdf"),
                            (b"\x89PNG\r\n\x1a\n", "image/png"),
                            (b"\xff\xd8\xff", "image/jpeg"),
                        ]
                        if signature.startswith(k)
                    ),
                    None,
                )
                if not mime or file.content_type not in (
                    mime,
                    "application/octet-stream",
                    None,
                ):
                    raise Problem(
                        "Choose a valid PDF, JPEG or PNG. The file type does not match its contents.",
                        415,
                    )
                with (folder / ident).open("xb") as out:
                    while chunk := file.file.read(1024**2):
                        size += len(chunk)
                        if size > 50 * 1024**2:
                            raise Problem("File exceeds 50 MiB", 413)
                        digest.update(chunk)
                        out.write(chunk)
                items.append(
                    {
                        "id": ident,
                        "name": Path(
                            (file.filename or "upload").replace("\\", "/")
                        ).name[:180],
                        "checksum": digest.hexdigest(),
                        "bytes": size,
                        "mime": mime,
                    }
                )
            request.state.stage = "upload-size"
            with db(root, True) as c:
                if usage(root) > limit:
                    raise Problem("Storage full", 507)
                request.state.stage = "upload-queue"
                job = queue(c, doc, "import", {"files": items}, key)
            request.state.stage = "upload-start"
            return submit(job, password)
        except Exception:
            shutil.rmtree(folder, ignore_errors=True)
            raise

    @router.get("/documents/{doc}/pages", response_model=list[Page])
    def listing(doc: str, c: Conn):
        one(c, "documents", doc)
        return pages(c, doc)

    @router.post("/documents/{doc}/pages/reorder")
    def reorder(doc: str, body: Selection) -> dict:
        with db(root, True) as c:
            snapshot(c, doc, body)
            if set(body.ids or []) != {p["id"] for p in pages(c, doc)}:
                raise Problem("Expected every page once")
            c.executemany("UPDATE pages SET pos=? WHERE id=?", enumerate(body.ids))
            touch(c, doc)
        return {"saved": True}

    @router.get("/pages/{pid}", response_model=Page)
    def detail(pid: str, c: Conn):
        return one(c, "pages", pid)

    @router.get("/pages/{pid}/settings", response_model=Controls)
    def current(pid: str, c: Conn):
        return one(c, "pages", pid)["settings"]

    @router.patch("/pages/{pid}/settings", response_model=Page)
    def change(pid: str, body: Revision):
        with db(root, True) as c:
            page = one(c, "pages", pid)
            if body.revision != page["revision"]:
                raise Problem("Page changed. Reload to continue.", 409)
            save_settings(c, page, body.settings)
            return one(c, "pages", pid)

    @router.post("/pages/{pid}/duplicate", response_model=Page)
    def duplicate(pid: str):
        with db(root, True) as c:
            p = one(c, "pages", pid)
            if len(pages(c, p["doc"])) >= 100:
                raise Problem("Page limit reached")
            key = uid()
            c.execute(
                "UPDATE pages SET pos=pos+1 WHERE doc=? AND pos>?", (p["doc"], p["pos"])
            )
            c.execute(
                "INSERT INTO pages SELECT ?,doc,source,idx,pos+1,info,settings,revision,'pending',NULL FROM pages WHERE id=?",
                (key, pid),
            )
            touch(c, p["doc"])
            return one(c, "pages", key)

    @router.delete("/pages/{pid}")
    def remove(pid: str) -> dict:
        with db(root, True) as c:
            p = one(c, "pages", pid)
            c.execute("DELETE FROM pages WHERE id=?", (pid,))
            c.execute(
                "UPDATE pages SET pos=pos-1 WHERE doc=? AND pos>?", (p["doc"], p["pos"])
            )
            touch(c, p["doc"])
        return {"deleted": True}

    from . import batches, recognition

    recognition.register(router, root, queue, submit, snapshot)
    batches.register(router, root, queue, limit)

    @router.post("/pages/{pid}/{action}", response_model=Job, status_code=202)
    def process(
        pid: str, action: Literal["detect", "process"], revision: int | None = None
    ):
        with db(root, True) as c:
            p = one(c, "pages", pid)
            if revision is not None and revision != p["revision"]:
                raise Problem("Outdated request", 409)
            if action == "detect":
                if p["info"]["native"] and not p["settings"]["rasterize"]:
                    raise Problem("Use native page margins")
                save_settings(
                    c,
                    p,
                    Controls(**{**p["settings"], "automatic": True, "corners": None}),
                )
                p = one(c, "pages", pid)
            job = queue(c, p["doc"], action, {"pages": [p]})
        return submit(job)

    @router.post("/pages/{pid}/crop-suggestion")
    def crop_suggestion(pid: str, revision: Annotated[int, Query(ge=0)]):
        if not vision_digest:
            raise Problem("Local model review is not configured.", 503)
        if not vision_lock.acquire(blocking=False):
            raise Problem("A crop review is already running.", 429)
        try:
            with db(root) as c:
                p = one(c, "pages", pid)
                if p["revision"] != revision or p["info"].get("kind") != "image":
                    raise Problem(
                        "This image changed or is unavailable for model review.", 409
                    )
                candidates = ((p["result"] or {}).get("boundaries") or [])[:4]
                if not candidates:
                    raise Problem("There are no detected outlines to compare.", 422)
                source = one(c, "sources", p["source"])
            path = (
                root
                / p["doc"]
                / source["batch"]
                / f"{source['id']}-{p['idx']}-original.png"
            )
            if path.is_symlink() or not path.is_file():
                raise Problem("Original preview unavailable.", 404)
            candidate = recommend(path, candidates, vision_digest)
            with db(root) as c:
                latest = one(c, "pages", pid)
                if latest["revision"] != revision or latest["result"] != p["result"]:
                    raise Problem("The page changed. Request a new suggestion.", 409)
            return {
                "points": candidates[candidate]["points"]
                if candidate is not None
                else None
            }
        finally:
            vision_lock.release()

    @router.get("/pages/{pid}/{kind}")
    def asset(
        pid: str,
        kind: Literal["thumbnail", "original", "uncut", "before", "preview"],
        c: Conn,
        revision: int | None = None,
    ):
        p = one(c, "pages", pid)
        src = one(c, "sources", p["source"])
        if kind in ("uncut", "before", "preview"):
            if not p["result"] or revision is not None and revision != p["revision"]:
                raise Problem("Preview not available", 409)
            path = root / p["doc"] / "cache" / p["result"]["key"] / (kind + ".png")
        else:
            path = (
                root
                / p["doc"]
                / src["batch"]
                / f"{src['id']}-{p['idx']}-{'thumb' if kind == 'thumbnail' else 'original'}.png"
            )
        if path.is_symlink() or not path.is_file():
            raise Problem("Missing preview. Reprocess this page.", 404)
        return FileResponse(
            path,
            headers={
                "Cache-Control": "private, max-age=300"
                if kind in ("original", "thumbnail") or revision is not None
                else "no-store"
            },
        )

    @router.post("/documents/{doc}/process", response_model=Job, status_code=202)
    def batch(doc: str, body: Selection):
        with db(root, True) as c:
            rows = snapshot(c, doc, body)
            if body.settings:
                for row in rows:
                    old = Controls(**row["settings"])
                    if (
                        row["info"]["native"]
                        and not old.rasterize
                        or old.enhancement.preset == "photo"
                    ):
                        continue
                    enhancement = body.settings.enhancement.model_copy(
                        update={"relative_trim": old.enhancement.relative_trim}
                    )
                    save_settings(
                        c,
                        row,
                        old.model_copy(
                            update={
                                "enhancement": enhancement,
                                "deskew": body.settings.deskew,
                            }
                        ),
                    )
                rows = snapshot(c, doc, Selection(ids=body.ids))
            job = queue(c, doc, "process", {"pages": rows})
        return submit(job)

    @router.post("/documents/{doc}/export", response_model=Job, status_code=202)
    def produce(doc: str, body: Output):
        if (
            body.include_text
            and not body.ocr
            or body.ocr
            and body.config.format != "pdf"
        ):
            raise Problem("Searchable output requires PDF.")
        with db(root, True) as c:
            rows = snapshot(c, doc, body)
            if body.ocr and body.saved_ocr:
                for page in rows:
                    saved = c.execute(
                        "SELECT json_extract(result,'$.settings') FROM recognition WHERE page=?",
                        (page["id"],),
                    ).fetchone()
                    if saved:
                        page["recognition"] = json.loads(saved[0])
            job = queue(
                c,
                doc,
                "export",
                {
                    "include_text": body.include_text,
                    "pages": rows,
                    "filename": body.filename,
                    "config": body.config.model_dump(),
                    "ocr": body.ocr.model_dump() if body.ocr else None,
                },
            )
        return submit(job)

    @router.get("/jobs/{key}", response_model=Job)
    def status(key: str, c: Conn, response: Response):
        job = one(c, "jobs", key)
        if job["state"] == "failed":
            detail = re.match(
                r"Import failed \[([a-z-]+:[a-zA-Z0-9_-]{1,64})\]", job["error"] or ""
            )
            if detail:
                response.headers["X-SmartScan-Failure"] = detail[1]
        return job

    @router.post("/jobs/{key}/cancel", response_model=Job)
    def cancel(key: str):
        with db(root, True) as c:
            c.execute(f"UPDATE jobs SET cancel=1 WHERE id=? AND {ACTIVE}", (key,))
            return one(c, "jobs", key)

    @router.post("/jobs/{key}/retry", response_model=Job, status_code=202)
    def retry(key: str):
        with db(root, True) as c:
            old = one(c, "jobs", key)
            if old["kind"] == "import" or old["state"] not in (
                "cancelled",
                "interrupted",
                "failed",
            ):
                raise Problem(
                    "Select files again for imports or wait until this job stops."
                )
            if old["revision"] != one(c, "documents", old["doc"])["revision"]:
                raise Problem("Settings changed. Start a new job.", 409)
            job = queue(c, old["doc"], old["kind"], old["payload"])
        return submit(job)

    @router.get("/exports/{key}")
    def output(key: str, c: Conn) -> dict:
        return one(c, "exports", key)

    @router.get("/exports/{key}/download")
    def download(key: str, c: Conn):
        info = one(c, "exports", key)
        job = one(c, "jobs", key)
        file = root / job["doc"] / key / "file"
        if file.is_symlink() or not file.is_file():
            raise Problem("Export unavailable", 404)
        return FileResponse(file, filename=info["filename"], media_type=info["mime"])

    app.include_router(router)
    dist = frontend or Path(__file__).resolve().parents[3] / "frontend" / "dist"
    if dist.is_dir():
        app.mount("/", FrontendFiles(directory=dist, html=True))
    return app


app = create_app()
