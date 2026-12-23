"""Spawn-safe file-reference jobs. Each publication is conditional on its revision."""

import json
import mimetypes
import re
import shutil
from pathlib import Path
from time import monotonic, time
from zipfile import ZipFile

import cv2

from ..engine import resized
from ..pdf.analysis import inventory
from ..pdf.export import export
from ..pdf.settings import Export
from ..presets import Enhancement
from .processing import final, original, preview
from .schemas import Controls, Prefs
from .storage import Problem, db, one, touch, uid, usage


class Cancelled(Exception):
    pass


def import_files(root: Path, job: dict, password: str | None, tick, limit: int) -> dict:
    folder = root / ".smartscan-tmp" / job["id"]
    doc = job["doc"]
    data = job["payload"]
    prefs = Prefs(**data["prefs"])
    sources = []
    rows = []
    for item in data["files"]:
        path = folder / item["id"]
        if password and item["mime"] == "application/pdf":
            with inventory([path], inspect_only=True) as (ss, _):
                locked = ss[0].info.get("locked")
            if locked:
                unlocked = folder / (item["id"] + "-open")
                export([path], unlocked, password=password)
                path = unlocked
        with inventory([path]) as (ss, _):
            src = ss[0]
            meta = src.info.copy()
            entries = meta.pop("pages")
            meta["working"] = path.name
            sources.append(
                (
                    item["id"],
                    doc,
                    job["id"],
                    item["name"],
                    item["mime"],
                    item["bytes"],
                    item["checksum"],
                    time(),
                    json.dumps(meta),
                )
            )
            if len(rows) + len(entries) > 100:
                raise Problem("Projects support up to 100 pages.")
            with db(root, True) as c:
                c.execute(
                    "UPDATE jobs SET total=? WHERE id=?",
                    (
                        len(rows) + len(entries) + len(data["files"]) - len(sources),
                        job["id"],
                    ),
                )
            for idx, entry in enumerate(entries):
                im = original(src, idx, prefs.edge)
                resized(im, 240).save(folder / f"{item['id']}-{idx}-thumb.png")
                im.save(folder / f"{item['id']}-{idx}-original.png")
                native = entry["kind"] not in ("image", "scan")
                info = {
                    **entry,
                    "native": native,
                    "checksum": item["checksum"],
                    "name": item["name"],
                    "size": im.size,
                    "warnings": entry["warnings"] + meta.get("warnings", []),
                    "signed": meta.get("signed", False),
                    "features": any(
                        meta.get(k)
                        for k in ("forms", "attachments", "bookmarks", "tagged")
                    )
                    or bool(entry.get("annotations")),
                }
                settings = Controls(
                    automatic=prefs.automatic and entry["kind"] == "image",
                    enhancement=Enhancement(
                        preset="original" if native else prefs.preset,
                        trim_whitespace=prefs.trim,
                    ),
                )
                if data.get("defaults") and not native:
                    settings = Controls(**data["defaults"]).model_copy(
                        update={"corners": None}
                    )
                if settings.enhancement.preset == "photo":
                    settings = settings.model_copy(
                        update={
                            "automatic": False,
                            "deskew": False,
                            "enhancement": settings.enhancement.model_copy(
                                update={
                                    "whitening": 0,
                                    "trim_whitespace": False,
                                    "relative_trim": None,
                                }
                            ),
                        }
                    )
                rows.append(
                    (
                        uid(),
                        doc,
                        item["id"],
                        idx,
                        json.dumps(info),
                        settings.model_dump_json(),
                    )
                )
                tick()
    with db(root, True) as c:
        check(c, job)
        current = c.execute(
            "SELECT count(*) FROM pages WHERE doc=?", (doc,)
        ).fetchone()[0]
        size, count = c.execute(
            "SELECT coalesce(sum(bytes),0),coalesce(sum(json_extract(meta,'$.count')),0) FROM sources WHERE doc=?",
            (doc,),
        ).fetchone()
        if (
            size + sum(s[5] for s in sources) > 100 * 1024**2
            or len(rows) + count > 100
            or current + len(rows) > 100
        ):
            raise Problem("Project limit is 100 imported pages and 100 MiB.")
        if usage(root) > limit:
            raise Problem("Storage limit reached. Free space and retry.")
        c.executemany("INSERT INTO sources VALUES(?,?,?,?,?,?,?,?,?)", sources)
        for pos, row in enumerate(rows, current):
            c.execute(
                "INSERT INTO pages(id,doc,source,idx,info,settings,pos) VALUES(?,?,?,?,?,?,?)",
                (*row, pos),
            )
        folder.rename(root / doc / job["id"])
        touch(c, doc)
        result = {"pages": [r[0] for r in rows]}
        finish(c, job, "completed", result)
        return result


def check(c, job: dict) -> None:
    if one(c, "jobs", job["id"])["cancel"]:
        raise Cancelled


def finish(
    c, job: dict, state: str, result: dict | None = None, error: str | None = None
) -> None:
    c.execute(
        "UPDATE jobs SET state=?,finished=?,output=?,error=? WHERE id=?",
        (state, time(), json.dumps(result) if result else None, error, job["id"]),
    )
    if state in ("failed", "cancelled") and job["kind"] in ("process", "detect"):
        for p in job["payload"]["pages"]:
            c.execute(
                "UPDATE pages SET status=? WHERE id=? AND revision=? AND status IN ('queued','running')",
                (state, p["id"], p["revision"]),
            )


def run(root: Path, key: str, password: str | None, limit: int) -> None:
    cv2.setNumThreads(1)
    start = monotonic()
    count = 0
    with db(root, True) as c:
        job = one(c, "jobs", key)
        c.execute("UPDATE jobs SET state='running',started=? WHERE id=?", (time(), key))

    def tick() -> None:
        nonlocal count
        count += 1
        if monotonic() - start > 300:
            raise Problem("Time limit exceeded. Try fewer pages.")
        with db(root, True) as c:
            check(c, job)
            c.execute("UPDATE jobs SET progress=? WHERE id=?", (count, key))

    tmp = root / ".smartscan-tmp" / key
    try:
        if job["cancel"]:
            raise Cancelled
        if job["kind"] == "import":
            import_files(root, job, password, tick, limit)
            return
        doc = root / job["doc"]
        data = job["payload"]
        rows = data["pages"]
        with db(root) as c:
            sources = {p["source"]: one(c, "sources", p["source"]) for p in rows}
        paths = {k: doc / s["batch"] / s["meta"]["working"] for k, s in sources.items()}
        if job["kind"] == "export":
            tmp.mkdir()
            cfg = Export(**data["config"])
            report = final(paths, rows, tmp / "out", cfg, tick)
            ext = cfg.format
            if ext == "pdf":
                (tmp / "out").rename(tmp / "file")
            elif len(rows) == 1:
                (tmp / "out" / report["outputs"][0]["file"]).rename(tmp / "file")
            else:
                ext = "zip"
                with ZipFile(tmp / "file", "w") as z:
                    for item in report["outputs"]:
                        z.write(tmp / "out" / item["file"], item["file"])
                with ZipFile(tmp / "file") as z:
                    if z.testzip():
                        raise Problem("ZIP validation failed.")
            if (tmp / "out").is_dir():
                shutil.rmtree(tmp / "out")
            size = (tmp / "file").stat().st_size
            filename = (
                (re.sub(r"[^A-Za-z0-9 _-]", "", data["filename"]).strip() or "Scan")
                + "."
                + ext
            )
            warnings = report["warnings"] + [
                w
                for output in report["outputs"]
                for p in output["pages"]
                for w in p["warnings"]
            ]
            with db(root, True) as c:
                check(c, job)
                if usage(root) > limit:
                    raise Problem("Storage limit reached.")
                tmp.rename(doc / key)
                c.execute(
                    "INSERT INTO exports VALUES(?,?,?,?)",
                    (key, filename, size, mimetypes.guess_type(filename)[0]),
                )
                finish(
                    c,
                    job,
                    "completed",
                    {
                        "size": size,
                        "filename": filename,
                        "validated": True,
                        "warnings": list(dict.fromkeys(warnings)),
                    },
                )
            return
        review = False
        for p in rows:
            with db(root, True) as c:
                check(c, job)
                if not c.execute(
                    "UPDATE pages SET status='running' WHERE id=? AND revision=?",
                    (p["id"], p["revision"]),
                ).rowcount:
                    raise Cancelled
            result = preview(
                paths[p["source"]], p, data["prefs"]["edge"], doc / "cache"
            )
            status = "review" if result.get("review_required") else "ready"
            review |= status == "review"
            with db(root, True) as c:
                check(c, job)
                if usage(root) > limit:
                    raise Problem("Storage limit reached. Clear unused previews.")
                if not c.execute(
                    "UPDATE pages SET status=?,result=? WHERE id=? AND revision=?",
                    (status, json.dumps(result), p["id"], p["revision"]),
                ).rowcount:
                    raise Cancelled
            tick()
        with db(root, True) as c:
            check(c, job)
            finish(c, job, "review" if review else "completed")
    except Cancelled:
        with db(root, True) as c:
            finish(c, job, "cancelled")
    except Exception as exc:  # noqa: BLE001 - prevent sensitive parser errors escaping the job
        message = "Could not read or process this file. Check the format, dimensions and settings."
        if isinstance(exc, Problem):
            message = str(exc)
        elif "password" in str(exc).lower():
            message = "PDF password required or incorrect. Import again to unlock."
        elif job["kind"] == "export" and isinstance(exc, ValueError):
            message = "Export failed. Check page size, margins, resolution and PDF permissions."
            if str(exc).startswith(
                (
                    "Signed PDF",
                    "Raster replacement",
                    "Reconstruction may",
                    "Page identity",
                    "Selectable text",
                    "Invalid physical",
                    "Invalid dimensions",
                )
            ):
                message = str(exc)
        with db(root, True) as c:
            finish(c, job, "failed", error=message)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
