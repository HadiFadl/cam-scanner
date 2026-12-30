"""Spawn-safe file-reference jobs. Each publication is conditional on its revision."""

import errno
import json
import mimetypes
import re
import shutil
import sqlite3
from contextlib import closing
from pathlib import Path
from time import monotonic, time
from zipfile import ZipFile

import cv2
import numpy as np
from PIL import Image, UnidentifiedImageError

from ..engine import DEFAULTS, InputError, resized
from ..ocr.document import extract, serialize
from ..ocr.provider import RecognitionError, Tesseract, normalize
from ..pdf.analysis import inventory
from ..pdf.export import export
from ..pdf.settings import Export
from ..presets import Enhancement
from .processing import final, original, preview
from .recognition import recognize
from .schemas import Controls, Prefs
from .storage import STAGING_NAME, Problem, db, one, touch, uid, usage


def reading_turn(path: Path) -> int:
    """Apply strong local evidence only. Never guess when OSD is missing."""
    try:
        result = Tesseract().orientation(path, 6)
        turn = int(result.get("Rotate", "0"))
        confidence = float(result.get("Orientation confidence", "0"))
    except (OSError, RecognitionError, ValueError):
        return 0
    return turn if confidence >= 12 and turn in (90, 180, 270) else 0


class Cancelled(Exception):
    pass


def import_files(root: Path, job: dict, password: str | None, tick, limit: int) -> dict:
    folder = root / STAGING_NAME / job["id"]
    doc = job["doc"]
    data = job["payload"]
    prefs = Prefs(**data["prefs"])
    digital = {}
    sources = []
    rows = []
    for item in data["files"]:
        job["stage"] = "import-inspect"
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
                job["stage"] = "import-decode"
                im = original(src, idx, prefs.edge)
                job["stage"] = "import-preview"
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
                    allow_clipped_crop=prefs.allow_clipped_crop,
                    automatic=prefs.automatic
                    and not native
                    and not info["signed"]
                    and not info["features"],
                    deskew=prefs.automatic
                    and not native
                    and not info["signed"]
                    and not info["features"],
                    enhancement=Enhancement(
                        preset="original"
                        if native or info["signed"] or info["features"]
                        else prefs.preset,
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
                if (
                    settings.automatic
                    and not settings.rotation
                    and not native
                    and not info["signed"]
                    and not info["features"]
                    and not data.get("defaults")
                ):
                    # Skip sparse content before starting the optional OCR process.
                    gray = np.asarray(im.convert("L"))
                    if (gray > 145).mean() > 0.68 and (
                        (gray[:, 1:] < 128) & (gray[:, :-1] >= 160)
                    ).sum() >= 3200:
                        job["stage"] = "import-orientation"
                        turn = reading_turn(folder / f"{item['id']}-{idx}-original.png")
                        settings = settings.model_copy(update={"rotation": turn})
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
                if (
                    native
                    and entry.get("text_objects")
                    and not settings.rasterize
                    and not settings.corners
                ):
                    with closing(src.doc[idx]) as pdfpage:
                        raw = extract(pdfpage)
                    if raw.strip():
                        pid = rows[-1][0]
                        digital[pid] = {
                            "page": pid,
                            "doc": doc,
                            "revision": 0,
                            "provider": "native",
                            "status": "preserved",
                            "raw": raw,
                            "normalized": normalize(raw),
                            "words": [],
                            "lines": [],
                            "blocks": [],
                            "paragraphs": [],
                            "confidence": None,
                            "ms": 0,
                            "low": 0,
                            "warnings": entry["warnings"],
                            "settings": prefs.recognition.model_dump(),
                            "size": im.size,
                        }
                tick()
    job["stage"] = "import-save"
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
        for pid, value in digital.items():
            c.execute(
                "INSERT INTO recognition(page,key,result) VALUES(?,?,?)",
                (pid, "native", json.dumps(value, ensure_ascii=False)),
            )
            c.execute("INSERT INTO texts VALUES(?,?)", (pid, value["normalized"]))
        if usage(root) > limit:
            raise Problem("Storage limit reached.")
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


def import_error(stage: str, exc: Exception) -> str:
    """Classify failed imports without publishing exception text or private paths."""
    win = getattr(exc, "winerror", None)
    number = getattr(exc, "errno", None)
    sql = getattr(exc, "sqlite_errorcode", None)
    code = type(exc).__name__
    if isinstance(win, int):
        code = f"WIN-{win}"
    elif isinstance(sql, int):
        code = f"SQLITE-{sql}"
    elif isinstance(number, int):
        code = f"OS-{number}"
    reason = "Share this code from Help → Diagnostics if retrying fails."
    if number == errno.ENOSPC or win in (39, 112):
        reason = "Free space on the library drive and retry."
    elif win in (32, 33):
        reason = (
            "Windows reported a file lock. Close other copies of SmartScan and retry."
        )
    elif isinstance(exc, PermissionError):
        reason = "Windows or the operating system denied access to the local library."
    elif isinstance(exc, sqlite3.DatabaseError):
        reason = "The library database could not save the import."
    elif (
        isinstance(exc, Image.DecompressionBombError)
        or (isinstance(exc, InputError) and "pixel limit" in str(exc))
        or (
            isinstance(exc, ValueError) and str(exc) == "Raster dimension exceeds limit"
        )
    ):
        code = "PIXEL-LIMIT"
        reason = f"Image dimensions exceed the import limit of {DEFAULTS.max_pixels // 1_000_000} megapixels. Resize a copy and retry."
    elif isinstance(exc, UnidentifiedImageError) or (
        stage == "import-decode" and isinstance(exc, OSError) and number is None
    ):
        code = "IMAGE-DECODE"
        reason = "The image data could not be decoded. Re-export a copy as JPEG or PNG and retry."
    return f"Import failed [{stage}:{code}]. {reason}"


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

    tmp = root / STAGING_NAME / key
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
        if job["kind"] in ("ocr", "export"):
            tmp.mkdir()
            cfg = Export(**data.get("config", {}))

            def guard(c):
                check(c, job)

            def checkpoint():
                with db(root) as c:
                    guard(c)

            report = final(
                paths,
                rows,
                tmp / "out",
                cfg,
                checkpoint if data.get("ocr") else tick,
            )
            ext = cfg.format
            if data.get("ocr"):
                results = recognize(root, job, tmp / "out", report, limit, guard, tick)
                report["warnings"].extend(w for r in results for w in r["warnings"])
                if job["kind"] == "ocr":
                    with db(root, True) as c:
                        guard(c)
                        finish(
                            c,
                            job,
                            "review" if report["warnings"] else "completed",
                            {
                                "hits": sum(r["cached"] for r in results),
                                "warnings": list(dict.fromkeys(report["warnings"])),
                            },
                        )
                    return
            if data.get("include_text"):
                ext = "zip"
                with ZipFile(tmp / "file", "x") as z:
                    z.write(tmp / "out", "document.pdf")
                    z.writestr("document.txt", serialize(results, "txt"))
                with ZipFile(tmp / "file") as z:
                    if z.testzip():
                        raise Problem("ZIP validation failed.")
                (tmp / "out").unlink()
            elif data.get("text"):
                ext = data["text"]
                (tmp / "file").write_text(serialize(results, ext), encoding="utf8")
                (tmp / "out").unlink()
            elif ext == "pdf":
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
        if isinstance(exc, (Problem, RecognitionError)):
            message = str(exc)
        elif "password" in str(exc).lower():
            message = "PDF password required or incorrect. Import again to unlock."
        elif job["kind"] == "import":
            message = import_error(job.get("stage", "import-job"), exc)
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
