"""One pool submission per batch. Each item uses the ordinary export worker."""

import asyncio
import json
import os
from pathlib import Path
from time import time
from typing import Literal, Self
from zipfile import ZipFile

from fastapi import APIRouter, Request, Response
from fastapi.responses import FileResponse
from pydantic import Field, model_validator
from starlette.background import BackgroundTask

from ..ocr.provider import Config, Tesseract
from ..pdf.export import export
from ..pdf.settings import Export
from .schemas import Controls, Strict
from .storage import STAGING_NAME, Problem, db, one, pages, uid
from .workers import run


class Profile(Strict):
    version: Literal[1] = 1
    name: str = Field(min_length=1, max_length=80)
    controls: Controls | None = None
    config: Export = Export()
    ocr: Config | None = None
    text: Literal["txt", "json", "tsv"] | None = None

    @model_validator(mode="after")
    def safe(self) -> Self:
        if self.controls and (
            self.controls.corners
            or self.controls.enhancement.relative_trim
            or self.controls.rasterize
        ):
            raise ValueError("Use page-specific geometry")
        if (
            self.config.allow_signed
            or self.config.allow_feature_loss
            or self.config.allow_ocr_loss
            or self.config.edit != Export().edit
        ):
            raise ValueError("Review destructive options individually")
        if self.ocr and self.config.format != "pdf" or self.text and not self.ocr:
            raise ValueError("Invalid OCR format")
        return self


def presets() -> dict[str, Profile]:
    installed = Tesseract().status()["languages"]
    languages = "+".join(x for x in ["eng", "ara", "fra"] if x in installed) or "eng"

    def profile(name, preset, quality="balanced", ocr=False, detect=False):
        return Profile(
            name=name,
            controls=Controls(
                automatic=detect, deskew=detect, enhancement={"preset": preset}
            ),
            config=Export(profile=quality),
            ocr=Config(languages=languages) if ocr else None,
        )

    return {
        "saved": Profile(name="Saved page settings"),
        "optical": profile("Optical Scan", "optical"),
        "book": profile("Book Scan", "book"),
        "long_receipt": profile("Receipt Scan", "receipt"),
        "standard": profile("Standard Document Scan", "auto", detect=True),
        "searchable_office": profile(
            "Searchable Office Document", "magic_color", ocr=True, detect=True
        ),
        "receipt": profile("Receipt Processing", "auto", detect=True),
        "official": profile("Official Document Preservation", "original", "lossless"),
        "photo": profile("Photo Processing", "photo", "high"),
        "compact": profile("Compact Searchable PDF", "auto", "compact", True),
    }


class Batch(Strict):
    documents: list[str] = Field(min_length=1, max_length=100)
    profile: Profile
    overrides: dict[str, Profile] = Field(default_factory=dict)
    combine: bool = False


def apply(rows: list[dict], profile: Profile) -> list[dict]:
    for row in rows:
        row.pop("result", None)
        ctrl = profile.controls
        old = Controls(**row["settings"])
        if not ctrl or row["info"]["native"] or old.enhancement.preset == "photo":
            continue
        row["settings"] = ctrl.model_copy(
            update={
                "rotation": old.rotation,
                "automatic": ctrl.automatic and not old.corners,
                "corners": old.corners,
                "enhancement": ctrl.enhancement.model_copy(
                    update={"relative_trim": old.enhancement.relative_trim}
                ),
            }
        ).model_dump()
    return rows


def details(c, key: str) -> dict:
    batch = one(c, "batches", key)
    body = json.loads(batch.pop("value"))
    items = [
        dict(row)
        for row in c.execute(
            """SELECT i.doc,d.name,i.job,j.state,j.progress,j.total,j.error,j.output,j.revision,j.created,j.finished,json_type(j.payload,'$.ocr') AS mode FROM items i JOIN documents d ON d.id=i.doc LEFT JOIN jobs j ON i.job=j.id WHERE i.batch=? ORDER BY i.rowid""",
            (key,),
        )
    ]
    for item in items:
        if item["output"]:
            item["output"] = json.loads(item["output"])
    states = {r["state"] for r in items}
    if batch["state"] != "draft":
        if "running" in states or "queued" in states:
            batch["state"] = (
                "cancelling" if batch["state"] == "cancelling" else "running"
            )
        elif "interrupted" in states:
            batch["state"] = "interrupted"
        elif "cancelled" in states:
            batch["state"] = "cancelled"
        elif states == {"completed"}:
            batch["state"] = "completed"
        elif "completed" in states:
            batch["state"] = "partial"
        else:
            batch["state"] = "failed"
    elapsed = 0
    if items and items[0]["created"]:
        elapsed = round(
            max(item["finished"] or time() for item in items)
            - min(item["created"] for item in items),
            1,
        )
    return {
        "elapsed": elapsed,
        **batch,
        "items": items,
        "profile": body["profile"],
        "combine": body["combine"],
    }


def execute(root: Path, keys: list[str], limit: int) -> None:
    for key in keys:
        run(root, key, None, limit)


def bundle(paths: list[tuple[Path, str]], out: Path, combine: bool) -> None:
    if combine:
        export([source for source, _ in paths], out, Export())
    else:
        with ZipFile(out, "x") as archive:
            for i, (source, name) in enumerate(paths, 1):
                archive.write(source, f"{i:03}-{name}")
        with ZipFile(out) as archive:
            if archive.testzip():
                raise ValueError("Invalid archive")


def register(router: APIRouter, root: Path, queue, limit: int):
    @router.get("/profiles")
    def profiles() -> list[dict]:
        with db(root) as c:
            return [
                {"id": k, "builtin": True, **p.model_dump()}
                for k, p in presets().items()
            ] + [
                {"id": r[0], **json.loads(r[1])}
                for r in c.execute("SELECT id,value FROM profiles")
            ]

    @router.get("/profiles/{key}")
    def get_profile(key: str) -> dict:
        for row in profiles():
            if row["id"] == key:
                return row
        raise Problem("Profile not found", 404)

    @router.post("/profiles", status_code=201)
    def create_profile(body: Profile) -> dict:
        key = uid()
        with db(root, True) as c:
            c.execute("INSERT INTO profiles VALUES(?,?)", (key, body.model_dump_json()))
        return {"id": key, **body.model_dump()}

    @router.patch("/profiles/{key}")
    def edit_profile(key: str, body: Profile) -> dict:
        with db(root, True) as c:
            one(c, "profiles", key)
            c.execute(
                "UPDATE profiles SET value=? WHERE id=?", (body.model_dump_json(), key)
            )
        return {"id": key, **body.model_dump()}

    @router.delete("/profiles/{key}")
    def remove_profile(key: str) -> dict:
        with db(root, True) as c:
            one(c, "profiles", key)
            c.execute("DELETE FROM profiles WHERE id=?", (key,))
        return {"deleted": True}

    @router.post("/batches", status_code=201)
    def create(body: Batch) -> dict:
        key = uid()
        if len(set(body.documents)) != len(body.documents) or set(body.overrides) - set(
            body.documents
        ):
            raise Problem("Select each document once.")
        if len(body.documents) > int(os.getenv("SMARTSCAN_BATCH_SIZE", "50")):
            raise Problem("Too many documents.")
        with db(root, True) as c:
            c.execute(
                "INSERT INTO batches VALUES(?,?,?,?)",
                (key, body.model_dump_json(), "draft", time()),
            )
            for doc in body.documents:
                one(c, "documents", doc)
                c.execute("INSERT INTO items(batch,doc) VALUES(?,?)", (key, doc))
            return details(c, key)

    @router.get("/batches")
    def listing() -> list[dict]:
        with db(root) as c:
            return [
                details(c, r[0])
                for r in c.execute(
                    "SELECT id FROM batches ORDER BY created DESC LIMIT 50"
                )
            ]

    @router.get("/batches/{key}")
    def read(key: str) -> dict:
        with db(root) as c:
            return details(c, key)

    @router.get("/batches/{key}/items")
    def items(key: str) -> list[dict]:
        return read(key)["items"]

    @router.get("/batches/{key}/report")
    def report(key: str):
        return Response(
            json.dumps(read(key)),
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="batch.json"'},
        )

    @router.post("/batches/{key}/start", status_code=202)
    @router.post("/batches/{key}/retry", status_code=202)
    def start(key: str, request: Request) -> dict:
        keys = []
        with db(root, True) as c:
            batch = details(c, key)
            if batch["state"] in ("running", "cancelling", "completed"):
                raise Problem("Batch already started.", 409)
            body = Batch.model_validate_json(one(c, "batches", key)["value"])
            if len(batch["items"]) != len(body.documents):
                raise Problem("Source deleted. Create a new batch.")
            total = 0
            for item in batch["items"]:
                if item["state"] == "completed":
                    total += item["total"]
                    continue
                doc = item["doc"]
                rows = pages(c, doc)
                if not rows:
                    raise Problem("Import pages before starting.")
                total += len(rows)
                p = body.overrides.get(doc, body.profile)
                if body.combine and (p.text or p.config.format != "pdf"):
                    raise Problem("Combine requires PDF.")
                job = queue(
                    c,
                    doc,
                    "export",
                    {
                        "batch": key,
                        "ocr": p.ocr.model_dump() if p.ocr else None,
                        "text": p.text,
                        "config": p.config.model_dump(),
                        "pages": apply(rows, p),
                        "filename": item["name"],
                    },
                )
                keys.append(job["id"])
                c.execute(
                    "UPDATE items SET job=? WHERE batch=? AND doc=?",
                    (job["id"], key, doc),
                )
            if (
                total > int(os.getenv("SMARTSCAN_BATCH_PAGES", "500"))
                or body.combine
                and total > 100
            ):
                raise Problem("Batch page limit exceeded.")
            c.execute("UPDATE batches SET state='running' WHERE id=?", (key,))
            result = details(c, key)

        def failed(future):
            if future.exception():
                with db(root, True) as c:
                    c.executemany(
                        "UPDATE jobs SET state='interrupted',error='Restart the server and retry.' WHERE id=? AND state IN ('queued','running')",
                        [(k,) for k in keys],
                    )

        request.app.state.pool.submit(execute, root, keys, limit).add_done_callback(
            failed
        )
        return result

    @router.post("/batches/{key}/cancel")
    def cancel(key: str) -> dict:
        with db(root, True) as c:
            c.execute(
                "UPDATE jobs SET cancel=1 WHERE state IN ('queued','running') AND id IN (SELECT job FROM items WHERE batch=?)",
                (key,),
            )
            c.execute(
                "UPDATE batches SET state='cancelling' WHERE id=? AND state='running'",
                (key,),
            )
            return details(c, key)

    @router.delete("/batches/{key}")
    def delete(key: str) -> dict:
        with db(root, True) as c:
            if details(c, key)["state"] in ("running", "cancelling"):
                raise Problem("Cancel the batch first.", 409)
            c.execute("DELETE FROM batches WHERE id=?", (key,))
        return {"deleted": True}

    @router.get("/batches/{key}/download")
    async def download(key: str, request: Request):
        batch = read(key)
        paths = [
            (root / item["doc"] / item["job"] / "file", item["output"]["filename"])
            for item in batch["items"]
            if item["state"] == "completed"
        ]
        if not paths or batch["state"] in ("running", "cancelling"):
            raise Problem("Wait for successful outputs.", 409)
        combine = batch["combine"]
        out = root / STAGING_NAME / uid()
        try:
            await asyncio.wrap_future(
                request.app.state.pool.submit(bundle, paths, out, combine)
            )
        except (ValueError, OSError):
            out.unlink(missing_ok=True)
            raise Problem(
                "Cannot package these outputs. Download individual files instead."
            ) from None
        return FileResponse(
            out,
            filename="batch.pdf" if combine else "batch.zip",
            background=BackgroundTask(out.unlink, missing_ok=True),
        )
