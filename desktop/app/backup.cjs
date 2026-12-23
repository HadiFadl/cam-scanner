const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pipeline } = require("node:stream/promises");

async function hash(file) {
  const out = crypto.createHash("sha256");
  await pipeline(fs.createReadStream(file), out);
  return out.digest("hex");
}
function files(root, at = root) {
  const paths = [];
  for (const name of fs.readdirSync(at)) {
    const file = path.join(at, name);
    const st = fs.lstatSync(file);
    if (st.isSymbolicLink() || (!st.isDirectory() && !st.isFile()))
      throw Error("Unsupported entry");
    if (st.isDirectory()) paths.push(...files(root, file));
    else paths.push(path.relative(root, file).split(path.sep).join("/"));
  }
  return paths.sort();
}
async function snapshot(dir) {
  const entries = [];
  for (const key of files(dir))
    entries.push([key, await hash(path.join(dir, key))]);
  return JSON.stringify({ format: 1, entries });
}
function separate(root, dest) {
  const rel = path.relative(fs.realpathSync(root), fs.realpathSync(dest));
  if (!(
    path.isAbsolute(rel) ||
    rel === ".." ||
    rel.startsWith(".." + path.sep)
  ))
    throw Error("Select a separate location");
}
function checkDatabase(root) {
  const file = path.join(root, "projects.sqlite");
  const header = Buffer.alloc(64);
  if (!fs.lstatSync(file).isFile()) throw Error("Missing database");
  const fd = fs.openSync(file, "r");
  try {
    fs.readSync(fd, header, 0, 64, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (
    header.subarray(0, 16).toString() !== "SQLite format 3\0" ||
    ![1, 2].includes(header.readUInt32BE(60))
  )
    throw Error("Unsupported backup schema");
}
async function backup(root, dest) {
  checkDatabase(root);
  separate(root, dest);
  const before = await snapshot(root);
  const out = fs.mkdtempSync(path.join(dest, "SmartScan-backup-"));
  const copy = path.join(out, "library");
  fs.cpSync(root, copy, { recursive: true, errorOnExist: true, force: false });
  if ((await snapshot(copy)) !== before) throw Error("Copy mismatch");
  fs.writeFileSync(path.join(out, "backup.json"), before, {
    flag: "wx",
    mode: 0o600,
  });
  return out;
}
async function restore(root, from) {
  const source = path.join(from, "library");
  if (fs.lstatSync(source).isSymbolicLink()) throw Error("Invalid source");
  separate(root, source);
  separate(source, root);
  const check = path.join(from, "backup.json");
  if (
    !fs.lstatSync(check).isFile() ||
    fs.lstatSync(check).size > 32 * 1024 * 1024 ||
    !fs.statSync(path.join(source, "projects.sqlite")).isFile()
  )
    throw Error("Invalid backup");
  const expected = fs.readFileSync(check, "utf8");
  if ((await snapshot(source)) !== expected) throw Error("Invalid manifest");
  checkDatabase(source);
  const staging = fs.mkdtempSync(path.join(path.dirname(root), "restore-"));
  const fresh = path.join(staging, "library"),
    old = path.join(staging, "previous");
  fs.cpSync(source, fresh, { recursive: true });
  if ((await snapshot(fresh)) !== expected) throw Error("Copy mismatch");
  fs.renameSync(root, old);
  try {
    fs.renameSync(fresh, root);
  } catch (error) {
    fs.renameSync(old, root);
    throw error;
  }
  return old;
}
module.exports = { backup, restore, hash, files };
