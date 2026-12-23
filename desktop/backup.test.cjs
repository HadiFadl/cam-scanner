const { test } = require("node:test");
const assert = require("node:assert/strict");
const { backup, restore } = require("./app/backup.cjs");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

test("closed library backup, restore and rollback protection", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "SmartScan-backup-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const library = path.join(dir, "library");
  fs.mkdirSync(library);
  const db = new DatabaseSync(path.join(library, "projects.sqlite"));
  db.exec(
    "PRAGMA user_version=2; CREATE TABLE documents(id TEXT); INSERT INTO documents VALUES('doc');",
  );
  db.close();
  const file = "وثيقة école.png";
  fs.writeFileSync(path.join(library, file), "original");
  await assert.rejects(backup(library, library));
  const copy = await backup(library, dir);
  fs.writeFileSync(path.join(library, file), "later");
  const old = await restore(library, copy);
  assert.equal(fs.readFileSync(path.join(library, file), "utf8"), "original");
  assert.equal(fs.readFileSync(path.join(old, file), "utf8"), "later");
  fs.writeFileSync(path.join(copy, "library", file), "altered");
  await assert.rejects(restore(library, copy));
  assert.equal(fs.readFileSync(path.join(library, file), "utf8"), "original");
  if (process.platform !== "win32") {
    fs.symlinkSync(dir, path.join(library, "link"));
    await assert.rejects(backup(library, dir));
  }
});
