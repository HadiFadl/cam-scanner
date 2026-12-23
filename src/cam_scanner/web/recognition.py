"""Revision-scoped OCR artifacts and a derived FTS5 index."""

import json
import re
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Query, Response
from pydantic import ConfigDict, Field

from ..ocr.document import process, serialize
from ..ocr.provider import Config, Tesseract, normalize
from .schemas import Job, Selection
from .storage import Problem, db, one, usage

MIGRATION = """
BEGIN;
CREATE TABLE recognition(page TEXT PRIMARY KEY REFERENCES pages ON DELETE CASCADE, key TEXT, result TEXT, layer BLOB, proof BLOB);
CREATE TABLE requests(page TEXT PRIMARY KEY REFERENCES pages ON DELETE CASCADE, job TEXT);
CREATE VIRTUAL TABLE texts USING fts5(page UNINDEXED,body, tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER forget AFTER DELETE ON recognition BEGIN DELETE FROM texts WHERE page=old.page; END;
CREATE TRIGGER invalidate AFTER UPDATE OF revision ON pages BEGIN
 DELETE FROM recognition WHERE page=new.id;
 DELETE FROM requests WHERE page=new.id;
END;
CREATE TABLE profiles(id TEXT PRIMARY KEY,value TEXT);
CREATE TABLE batches(id TEXT PRIMARY KEY,value TEXT,state TEXT,created REAL);
CREATE TABLE items(batch TEXT REFERENCES batches ON DELETE CASCADE,doc TEXT REFERENCES documents ON DELETE CASCADE,job TEXT REFERENCES jobs ON DELETE SET NULL,PRIMARY KEY(batch,doc));
PRAGMA user_version=2;
COMMIT;
"""


class Request(Selection):
    ocr: Config = Config()


class TextExport(Selection):
    model_config = ConfigDict(str_strip_whitespace=False)
    format: Literal["txt", "json", "tsv"] = "txt"
    separator: str = Field(default="\n\f\n", max_length=100)


def search(
    c, q: str, doc: str | None = None, limit: int = 40, offset: int = 0
) -> list[dict]:
    words = re.findall(r"\w+", normalize(q))[:32]
    if not words:
        return []
    query = '"' + (" " if q.strip().startswith('"') else '" AND "').join(words) + '"'
    c.create_function("fold", 1, normalize)
    return [
        dict(row)
        for row in c.execute(
            """
    WITH hits AS (SELECT page,snippet(texts,1,'【','】','…',18) snippet FROM texts WHERE texts MATCH ?)
    SELECT d.id doc,d.name,p.id page,p.pos,h.snippet,r.page IS NOT NULL AS is_indexed
    FROM documents d LEFT JOIN pages p ON p.doc=d.id
    LEFT JOIN recognition r ON r.page=p.id LEFT JOIN hits h ON h.page=p.id
    WHERE (? IS NULL OR d.id=?) AND (h.page IS NOT NULL OR (coalesce(p.pos,0)=0 AND instr(fold(d.name),?)>0))
    ORDER BY d.modified DESC,p.pos LIMIT ? OFFSET ?""",
            (query, doc, doc, normalize(q.strip('"')), limit, offset),
        )
    ]


def recognize(
    root: Path, job: dict, path: Path, report: dict, limit: int, guard, tick
) -> list[dict]:
    rows = job["payload"]["pages"]
    store = job["kind"] == "ocr"

    def lookup(i, key):
        with db(root) as c:
            row = c.execute(
                "SELECT result,layer FROM recognition WHERE page=? AND key=?",
                (rows[i]["id"], key),
            ).fetchone()
            if row:
                return json.loads(row[0]), row[1]
        return None

    def publish(i, result, layer, proof):
        if not store:
            tick()
            return
        page = rows[i]["id"]
        data = json.dumps(result, ensure_ascii=False)
        with db(root, True) as c:
            guard(c)
            if not c.execute(
                "SELECT 1 FROM requests JOIN pages ON pages.id=requests.page WHERE page=? AND job=? AND pages.revision=?",
                (page, job["id"], rows[i]["revision"]),
            ).fetchone():
                raise Problem("Page changed. Recognize it again.")
            if usage(root) + len(proof) + len(layer) + len(data.encode()) > limit:
                raise Problem("Storage limit reached.")
            if result["cached"]:
                c.execute("UPDATE recognition SET result=? WHERE page=?", (data, page))
            else:
                c.execute("DELETE FROM recognition WHERE page=?", (page,))
                c.execute(
                    "INSERT INTO recognition VALUES(?,?,?,?,?)",
                    (page, result["key"], data, layer, proof),
                )
                c.execute("INSERT INTO texts VALUES(?,?)", (page, result["normalized"]))
        tick()

    def check():
        with db(root) as c:
            guard(c)

    return process(
        path,
        report["outputs"][0]["pages"],
        Config(**job["payload"]["ocr"]),
        rows=rows,
        lookup=lookup,
        publish=publish,
        check=check,
        write=not store and not job["payload"].get("text"),
    )


def register(router: APIRouter, root: Path, queue, submit, snapshot):
    @router.get("/ocr/providers")
    @router.get("/ocr/languages")
    @router.get("/ocr/status")
    def provider() -> dict:
        return Tesseract().status()

    def enqueue(c, doc, body):
        return queue(
            c,
            doc,
            "ocr",
            {"pages": snapshot(c, doc, body), "ocr": body.ocr.model_dump()},
        )

    @router.post("/pages/{pid}/ocr", response_model=Job, status_code=202)
    def single(pid: str, body: Request):
        with db(root, True) as c:
            job = enqueue(
                c, one(c, "pages", pid)["doc"], body.model_copy(update={"ids": [pid]})
            )
        return submit(job)

    @router.post("/documents/{doc}/ocr", response_model=Job, status_code=202)
    def multiple(doc: str, body: Request):
        with db(root, True) as c:
            job = enqueue(c, doc, body)
        return submit(job)

    @router.get("/pages/{pid}/ocr")
    def read(pid: str) -> dict:
        with db(root) as c:
            one(c, "pages", pid)
            row = c.execute(
                "SELECT result FROM recognition WHERE page=?", (pid,)
            ).fetchone()
            return json.loads(row[0]) if row else {"status": "unindexed"}

    @router.get("/pages/{pid}/ocr/image")
    def proof(pid: str, key: str):
        with db(root) as c:
            row = c.execute(
                "SELECT proof FROM recognition WHERE page=? AND key=?", (pid, key)
            ).fetchone()
            if not row or not row[0]:
                raise Problem("Recognition image unavailable", 404)
            return Response(row[0], media_type="image/png")

    @router.delete("/pages/{pid}/ocr")
    def forget(pid: str) -> dict:
        with db(root, True) as c:
            one(c, "pages", pid)
            c.execute("DELETE FROM requests WHERE page=?", (pid,))
            c.execute("DELETE FROM recognition WHERE page=?", (pid,))
        return {"deleted": True}

    @router.get("/documents/{doc}/text")
    def text(
        doc: str, limit: int = Query(10, ge=1, le=100), offset: int = Query(0, ge=0)
    ) -> list[dict]:
        with db(root) as c:
            one(c, "documents", doc)
            return [
                json.loads(r[0]) if r[0] else {"page": r[1], "status": "unindexed"}
                for r in c.execute(
                    "SELECT r.result,p.id FROM pages p LEFT JOIN recognition r ON p.id=r.page WHERE doc=? ORDER BY pos LIMIT ? OFFSET ?",
                    (doc, limit, offset),
                )
            ]

    @router.post("/documents/{doc}/text/export")
    def download(doc: str, body: TextExport):
        with db(root) as c:
            c.execute("BEGIN")
            results = []
            for page in snapshot(c, doc, body):
                row = c.execute(
                    "SELECT result FROM recognition WHERE page=?", (page["id"],)
                ).fetchone()
                if not row:
                    raise Problem("Recognize every selected page first.", 409)
                results.append(json.loads(row[0]))
        return Response(
            serialize(results, body.format, body.separator),
            media_type={
                "json": "application/json",
                "txt": "text/plain",
                "tsv": "text/tab-separated-values",
            }[body.format],
            headers={
                "Content-Disposition": f'attachment; filename="text.{body.format}"'
            },
        )

    @router.get("/search")
    def find(
        q: str = Query(max_length=300),
        doc: str | None = None,
        limit: int = Query(40, ge=1, le=100),
        offset: int = Query(0, ge=0),
    ) -> list[dict]:
        with db(root) as c:
            return search(c, q, doc, limit, offset)

    @router.post("/search/reindex")
    def rebuild() -> dict:
        with db(root, True) as c:
            c.execute("DELETE FROM texts")
            count = c.execute(
                "INSERT INTO texts SELECT page,json_extract(result,'$.normalized') FROM recognition"
            ).rowcount
        return {"indexed": count}
