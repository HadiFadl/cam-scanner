import json
import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from time import time
from uuid import uuid4

# Use a new name on Windows so upgrades bypass an inaccessible RC4 folder.
STAGING_NAME = ".smartscan-work" if os.name == "nt" else ".smartscan-tmp"


def staging_dir(root: Path) -> Path:
    path = root / STAGING_NAME
    if path.is_symlink() or path.is_junction():
        raise Problem("Unsafe temporary folder. Check your library settings.", 409)
    # CPython supplies a special DACL for 0700 on Windows. Inherit the
    # user's existing library permissions instead.
    path.mkdir(mode=0o777 if os.name == "nt" else 0o700, exist_ok=True)
    return path


def uid() -> str:
    return uuid4().hex


@contextmanager
def db(root: Path, write: bool = False) -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(
        root / "projects.sqlite", timeout=10, check_same_thread=False
    )
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        if write:
            conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    finally:
        conn.close()


def init(root: Path) -> None:
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Never follow a pre-existing link into a different library during cleanup.
    if root.is_symlink() or any(p.is_symlink() for p in root.rglob("*")):
        raise RuntimeError("Symbolic links are not supported in the document library")
    staging_dir(root)
    with db(root) as c:
        version = c.execute("PRAGMA user_version").fetchone()[0]
        if version not in (0, 1, 2):
            raise RuntimeError("Unsupported database version")
        if version == 1:
            backups = root.parent / "migration-backups"
            if backups.is_symlink():
                raise RuntimeError("Unsafe migration directory")
            backups.mkdir(mode=0o700, exist_ok=True)
            copy = backups / f"schema-1-{uid()}.sqlite"
            target = sqlite3.connect(copy)
            try:
                c.backup(target)
                if target.execute("PRAGMA integrity_check").fetchone() != ("ok",):
                    raise RuntimeError("Database backup failed")
            finally:
                target.close()
        c.execute("PRAGMA journal_mode=WAL")
        if not version:
            c.executescript("""
            BEGIN;
            CREATE TABLE preferences(id INTEGER PRIMARY KEY,value TEXT);
            CREATE TABLE documents(id TEXT PRIMARY KEY,name TEXT,created REAL,modified REAL,revision INTEGER DEFAULT 0,settings TEXT DEFAULT '{}');
            CREATE TABLE sources(id TEXT PRIMARY KEY,doc TEXT REFERENCES documents ON DELETE CASCADE,batch TEXT,name TEXT,mime TEXT,bytes INTEGER,checksum TEXT,created REAL,meta TEXT);
            CREATE INDEX sources_doc ON sources(doc);
            CREATE TABLE pages(id TEXT PRIMARY KEY, doc TEXT REFERENCES documents ON DELETE CASCADE,source TEXT REFERENCES sources ON DELETE CASCADE,idx INTEGER,pos INTEGER,info TEXT,settings TEXT,revision INTEGER DEFAULT 0,status TEXT DEFAULT 'ready',result TEXT);
            CREATE INDEX ordering ON pages(doc,pos);
            CREATE TABLE jobs(id TEXT PRIMARY KEY,doc TEXT REFERENCES documents ON DELETE CASCADE,kind TEXT,revision INTEGER,state TEXT,progress INTEGER,total INTEGER,created REAL,started REAL,finished REAL,cancel INTEGER DEFAULT 0,error TEXT,payload TEXT,output TEXT);
            CREATE INDEX jobs_doc ON jobs(doc,state);
            CREATE TABLE exports(id TEXT PRIMARY KEY REFERENCES jobs ON DELETE CASCADE,filename TEXT,size INTEGER,mime TEXT);
            PRAGMA user_version=1;
            COMMIT;""")
        if version in (0, 1):
            from .recognition import MIGRATION

            c.executescript(MIGRATION)
        # Older releases can still read the unchanged processing preferences row.
        c.execute(
            """CREATE TABLE IF NOT EXISTS interface_locale(
                id INTEGER PRIMARY KEY CHECK(id=1),
                value TEXT NOT NULL CHECK(value IN ('en','fr','ar'))
            )"""
        )
        c.execute(
            "UPDATE jobs SET state='interrupted',finished=? WHERE state IN ('running','queued')",
            (time(),),
        )
        c.execute(
            "UPDATE pages SET status='interrupted' WHERE status IN ('queued','running')"
        )


class Problem(ValueError):
    def __init__(self, message: str, status: int = 400):
        self.status = status
        super().__init__(message)


def one(c: sqlite3.Connection, table: str, key: str) -> dict:
    row = c.execute(f"SELECT * FROM {table} WHERE id=?", (key,)).fetchone()
    if not row:
        raise Problem("Item not found", 404)
    return unpack(row)


def unpack(row: sqlite3.Row) -> dict:
    result = dict(row)
    for k in ("settings", "info", "meta", "payload", "result", "output"):
        if result.get(k):
            result[k] = json.loads(result[k])
    return result


def pages(c: sqlite3.Connection, doc: str) -> list[dict]:
    return [
        unpack(r)
        for r in c.execute("SELECT * FROM pages WHERE doc=? ORDER BY pos", (doc,))
    ]


def touch(c: sqlite3.Connection, doc: str) -> None:
    c.execute(
        "UPDATE documents SET revision=revision+1,modified=? WHERE id=?", (time(), doc)
    )


def usage(root: Path) -> int:
    total = 0
    for f in root.rglob("*"):
        try:
            if f.is_file():
                total += f.stat().st_size
        except FileNotFoundError:
            continue
    return total
