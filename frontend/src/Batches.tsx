import { useEffect, useState } from "react";
import { ArrowLeft, Layers, Download, Plus, FolderUp } from "lucide-react";
import {
  api,
  base,
  upload,
  poll,
  presets,
  profiles,
  defaults,
  type Settings,
  type Card,
} from "./api";
import { Options, initial, type OCR } from "./Recognition";
import { Choice, Toggle, ErrorBox, Modal } from "./ui";

type Profile = {
  name: string;
  controls: Settings | null;
  config: {
    profile: string;
    format: string;
    dpi: number | null;
    paper: string;
    jpeg_quality: number | null;
  };
  ocr: OCR | null;
  text: string | null;
};
type Stored = Profile & { id: string; builtin?: boolean };
type Item = {
  doc: string;
  name: string;
  job: string;
  state: string;
  total: number;
  progress: number;
  error?: string;
  output?: { filename: string; warnings: string[] };
};
type Batch = {
  elapsed: number;
  id: string;
  state: string;
  items: Item[];
  profile: Profile;
  combine: boolean;
};
const active = (b: Batch) => ["running", "cancelling"].includes(b.state);
const values = (p: Profile): Profile => ({
  name: p.name,
  controls: p.controls,
  config: p.config,
  ocr: p.ocr,
  text: p.text,
});
const choices = (list: Stored[]) =>
  Object.fromEntries(list.map((p) => [p.id, p.name]));
function ProfileForm({ p, set }: { p: Profile; set: (p: Profile) => void }) {
  const change = (v: Partial<Profile>) => set({ ...p, ...v });
  const config = (v: Partial<Profile["config"]>) =>
    change({ config: { ...p.config, ...v } });
  const c = p.controls || defaults;
  const output = p.text || p.config.format;
  return (
    <>
      <Choice
        label="Enhancement"
        choices={{ saved: "Use page settings", ...presets }}
        value={p.controls?.enhancement.preset || "saved"}
        onChange={(preset) =>
          change({
            controls:
              preset === "saved"
                ? null
                : { ...defaults, enhancement: { preset } },
          })
        }
      />
      {p.controls && c.enhancement.preset !== "photo" && (
        <details>
          <summary>Image adjustments</summary>
          <Toggle
            label="Detect edges"
            value={c.automatic}
            onChange={(automatic) => change({ controls: { ...c, automatic } })}
          />
          <Toggle
            label="Deskew"
            value={c.deskew}
            onChange={(deskew) => change({ controls: { ...c, deskew } })}
          />
          <Toggle
            label="Trim whitespace"
            value={!!c.enhancement.trim_whitespace}
            onChange={(trim_whitespace) =>
              change({
                controls: {
                  ...c,
                  enhancement: { ...c.enhancement, trim_whitespace },
                },
              })
            }
          />
          <Toggle
            label="Keep colors"
            value={c.enhancement.preserve_colors ?? true}
            onChange={(preserve_colors) =>
              change({
                controls: {
                  ...c,
                  enhancement: { ...c.enhancement, preserve_colors },
                },
              })
            }
          />
          {c.enhancement.preset !== "original" &&
            [
              "shadow_strength",
              "whitening",
              "brightness",
              "contrast",
              "sharpness",
              "denoise",
            ].map((k) => (
              <label key={k} className="control">
                {k.replace("_", " ")}
                <input
                  type="number"
                  placeholder="Auto"
                  min={k === "brightness" ? -1 : k === "contrast" ? -0.9 : 0}
                  max="1"
                  step=".05"
                  value={String(c.enhancement[k] ?? "")}
                  onChange={(e) =>
                    change({
                      controls: {
                        ...c,
                        enhancement: {
                          ...c.enhancement,
                          [k]: e.target.value ? +e.target.value : null,
                        },
                      },
                    })
                  }
                />
              </label>
            ))}
        </details>
      )}
      <Choice
        label="Output format"
        value={output}
        choices={{
          pdf: "PDF",
          jpeg: "JPEG",
          png: "PNG",
          tiff: "TIFF",
          txt: "Plain text",
          tsv: "TSV",
          json: "JSON",
        }}
        onChange={(v) => {
          const text = ["txt", "json", "tsv"].includes(v);
          change({
            text: text ? v : null,
            ocr: text ? p.ocr || initial : v === "pdf" ? p.ocr : null,
            config: { ...p.config, format: text ? "pdf" : v },
          });
        }}
      />
      <Choice
        label="Quality"
        choices={profiles}
        value={p.config.profile}
        onChange={(profile) => config({ profile })}
      />
      {p.config.profile === "compact" && (
        <small>Check small print after compression.</small>
      )}
      <details>
        <summary>Output settings</summary>
        <Choice
          label="DPI"
          value={String(p.config.dpi || "")}
          choices={{ "": "From profile", 150: "150", 300: "300", 600: "600" }}
          onChange={(n) => config({ dpi: +n || null })}
        />
        {output === "pdf" && (
          <Choice
            label="Paper"
            value={p.config.paper}
            choices={{
              original: "Original",
              fit: "Fit content",
              A4: "A4",
              letter: "Letter",
            }}
            onChange={(paper) => config({ paper })}
          />
        )}
        {["pdf", "jpeg"].includes(output) && (
          <label className="control">
            JPEG quality
            <input
              type="number"
              min="1"
              max="100"
              placeholder="From profile"
              value={p.config.jpeg_quality || ""}
              onChange={(e) =>
                config({ jpeg_quality: +e.target.value || null })
              }
            />
          </label>
        )}
      </details>
      {output === "pdf" && (
        <Toggle
          label="Searchable PDF"
          value={!!p.ocr}
          onChange={(v) => change({ ocr: v ? initial : null })}
        />
      )}
      {p.ocr && <Options value={p.ocr} set={(ocr) => change({ ocr })} />}
    </>
  );
}
export function Batches() {
  const [docs, setDocs] = useState<Card[]>([]),
    [list, setList] = useState<Stored[]>([]),
    [selected, pick] = useState<string[]>([]),
    [id, choose] = useState("saved"),
    [p, set] = useState<Profile>(),
    [combine, join] = useState(false),
    [batches, show] = useState<Batch[]>([]),
    [error, fail] = useState(""),
    [editing, edit] = useState(false),
    [busy, lock] = useState(false),
    [note, say] = useState(""),
    [overrides, override] = useState<Record<string, string>>({});
  const current = list.find((v) => v.id === id);
  function select(k: string, rows = list) {
    const next = rows.find((v) => v.id === k) || rows[0];
    if (next) {
      choose(next.id);
      set(values(next));
    }
  }
  async function refresh() {
    show(await api<Batch[]>("/batches"));
  }
  async function loadProfiles(k: string) {
    const rows = await api<Stored[]>("/profiles");
    setList(rows);
    select(k, rows);
  }
  async function documents() {
    const rows: Card[] = [];
    for (;;) {
      const more = await api<Card[]>(
        "/documents?limit=100&offset=" + rows.length,
      );
      rows.push(...more);
      if (more.length < 100) break;
    }
    setDocs(rows);
  }
  useEffect(() => {
    Promise.all([
      documents(),
      loadProfiles(localStorage.getItem("defaultProfile") || "saved"),
      refresh(),
    ]).catch((e) => fail(e.message));
  }, []);
  useEffect(() => {
    if (!batches.some(active)) return;
    const t = setTimeout(() => refresh().catch((e) => fail(e.message)), 700);
    return () => clearTimeout(t);
  }, [batches]);
  async function task(fn: () => Promise<void>) {
    lock(true);
    fail("");
    say("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
      say("");
    }
  }
  function action(key: string, op: string) {
    void task(async () => {
      await api("/batches/" + key + op, op ? "POST" : "DELETE");
    });
  }
  async function add(files: File[]) {
    const errors = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      say("Importing " + (i + 1) + " of " + files.length);
      const doc = await api<Card>("/documents", "POST", {
        name: file.name.slice(0, 120),
      });
      try {
        await poll(await upload(doc.id, [file], () => {}), () => {}, 250);
        pick((prev) => [...prev, doc.id]);
      } catch (e) {
        errors.push(file.name + " " + String(e));
        await api("/documents/" + doc.id, "DELETE").catch(() => {});
      }
    }
    await documents();
    fail(errors.join(" · "));
  }
  async function create() {
    const body = Object.fromEntries(
      selected
        .filter((k) => overrides[k])
        .map((k) => [k, values(list.find((v) => v.id === overrides[k])!)]),
    );
    const b = await api<Batch>("/batches", "POST", {
      profile: p,
      combine,
      documents: selected,
      overrides: body,
    });
    await api("/batches/" + b.id + "/start", "POST");
  }
  async function save(copy: boolean) {
    if (!p) return;
    const item = await api<Stored>(
      copy ? "/profiles" : "/profiles/" + id,
      copy ? "POST" : "PATCH",
      p,
    );
    await loadProfiles(item.id);
    edit(false);
  }
  return (
    <main className="library batch">
      <div className="row heading">
        <div>
          <a href="#/">
            <ArrowLeft /> Library
          </a>
          <h1>Batch processing</h1>
        </div>
        <button
          className="outline"
          onClick={() => {
            pick([]);
            override({});
            select(localStorage.getItem("defaultProfile") || "saved");
            join(false);
          }}
        >
          <Plus />
          New batch
        </button>
      </div>
      <ErrorBox message={error} clear={() => fail("")} />
      <div className="batchGrid">
        <section className="box">
          <div className="row">
            <h2>Documents · {selected.length}</h2>
            <button
              onClick={() =>
                pick(
                  selected.length
                    ? []
                    : docs.filter((d) => d.count).map((d) => d.id),
                )
              }
            >
              {selected.length ? "Clear" : "Select all"}
            </button>
          </div>
          <label className="fileBatch">
            <FolderUp />
            {note || "Import files as separate documents"}
            <input
              aria-label="Import batch files"
              disabled={busy}
              type="file"
              multiple
              accept=".pdf,.jpeg,.jpg,.png"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                e.target.value = "";
                void task(() => add(files));
              }}
            />
          </label>
          <label className="fileBatch">
            Import a folder of PDFs and images
            <input
              aria-label="Import folder"
              disabled={busy}
              type="file"
              multiple
              {...{ webkitdirectory: "" }}
              onChange={(e) => {
                const files = Array.from(e.target.files || []).filter((f) =>
                  /\.(pdf|jpe?g|png)$/i.test(f.name),
                );
                e.target.value = "";
                if (!files.length || files.length + selected.length > 100) {
                  fail(
                    "Choose a folder with supported documents. Select up to 100 files in total.",
                  );
                  return;
                }
                if (
                  confirm(
                    "Import " +
                      files.length +
                      " documents including subfolders?",
                  )
                )
                  void task(() => add(files));
              }}
            />
          </label>
          <div className="docList">
            {docs.map((d) => (
              <div className="row" key={d.id}>
                <label>
                  <input
                    type="checkbox"
                    disabled={!d.count}
                    checked={selected.includes(d.id)}
                    onChange={(e) =>
                      pick(
                        e.target.checked
                          ? [...selected, d.id]
                          : selected.filter((k) => k !== d.id),
                      )
                    }
                  />
                  {d.name} <small>· {d.count} pages</small>
                </label>
                {selected.includes(d.id) && (
                  <select
                    aria-label={"Profile for " + d.name}
                    value={overrides[d.id] || ""}
                    onChange={(e) =>
                      override({ ...overrides, [d.id]: e.target.value })
                    }
                  >
                    <option value="">Batch defaults</option>
                    {list.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
          <small>
            Outputs follow selection order. Review signed documents, forms and
            existing text individually. Unsupported conversions stop that item.
          </small>
        </section>
        <section className="box">
          <div className="row">
            <h2>Processing profile</h2>
            <button onClick={() => edit(true)}>Manage</button>
          </div>
          {p && (
            <>
              <Choice
                label="Profile"
                choices={choices(list)}
                value={id}
                onChange={(k) => select(k)}
              />
              <ProfileForm p={p} set={set} />
              {!p.text && p.config.format === "pdf" && (
                <Toggle label="Combine PDFs" value={combine} onChange={join} />
              )}
              <button
                disabled={busy || !selected.length}
                className="primary recognize"
                onClick={() => task(create)}
              >
                <Layers />
                Start processing
              </button>
            </>
          )}
        </section>
      </div>
      <h2>Batch history</h2>
      {batches.map((b) => {
        const done = b.items.filter((i) => i.state === "completed").length;
        const path = base + "/batches/" + b.id;
        return (
          <section className="box history" key={b.id}>
            <div className="row">
              <strong>
                {b.profile.name} · {b.state}
              </strong>
              <span role="status">
                {done} / {b.items.length} complete
              </span>
              {active(b) ? (
                <button onClick={() => action(b.id, "/cancel")}>Cancel</button>
              ) : (
                <>
                  {b.state !== "completed" && (
                    <button onClick={() => action(b.id, "/retry")}>
                      Retry unfinished
                    </button>
                  )}
                  {!!done && (
                    <a href={path + "/download"} download>
                      <Download /> {b.combine ? "Combined PDF" : "Download ZIP"}
                    </a>
                  )}
                  <a href={path + "/report"} download>
                    Report
                  </a>
                  <button
                    onClick={() => {
                      if (confirm("Remove this batch from history?"))
                        action(b.id, "");
                    }}
                  >
                    Remove
                  </button>
                </>
              )}
            </div>
            <small>
              {b.items.reduce((s, i) => s + (i.progress || 0), 0)} /{" "}
              {b.items.reduce((s, i) => s + (i.total || 0), 0)} pages ·{" "}
              {b.items.filter((i) => i.state === "failed").length} failed ·{" "}
              {
                b.items.filter((i) => ["queued", "running"].includes(i.state))
                  .length
              }{" "}
              remaining · {b.elapsed}s
            </small>
            <progress value={done} max={b.items.length || 1} />
            {b.items.map((i) => (
              <div key={i.doc} className="row">
                <span>
                  {i.name} · {i.state} {i.progress}/{i.total}
                </span>
                {i.error && <strong role="alert">{i.error}</strong>}
                {i.output && (
                  <>
                    <small>{i.output.warnings.join(" ")}</small>
                    <a href={base + "/exports/" + i.job + "/download"} download>
                      {i.output.filename}
                    </a>
                  </>
                )}
              </div>
            ))}
          </section>
        );
      })}
      {editing && p && (
        <Modal title="Manage profiles" close={() => edit(false)}>
          <ErrorBox message={error} clear={() => fail("")} />
          <Choice
            label="Profile"
            choices={choices(list)}
            value={id}
            onChange={(k) => select(k)}
          />
          <label className="control">
            Profile name
            <input
              value={p.name}
              onChange={(e) => set({ ...p, name: e.target.value })}
            />
          </label>
          <ProfileForm p={p} set={set} />
          <div className="languageRow">
            <button
              onClick={() => {
                localStorage.setItem("defaultProfile", id);
                edit(false);
              }}
            >
              Set default
            </button>
            {!current?.builtin && (
              <>
                <button onClick={() => task(() => save(false))}>
                  Save changes
                </button>
                <button
                  onClick={() =>
                    task(async () => {
                      if (confirm("Delete this profile?")) {
                        await api("/profiles/" + id, "DELETE");
                        await loadProfiles("saved");
                        override({});
                        edit(false);
                      }
                    })
                  }
                >
                  Delete
                </button>
              </>
            )}
            <button className="primary" onClick={() => task(() => save(true))}>
              Save as new
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
