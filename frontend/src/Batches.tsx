import { tr } from "../../ui/i18n";
import { useEffect, useState } from "react";
import { Layers, Download, Plus, FolderUp } from "lucide-react";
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
const documentLimit = 100;
const stateLabels: Record<string, string> = {
  draft: "Ready to start",
  running: "Processing",
  cancelling: "Stopping after the current operation",
  completed: "Completed",
  partial: "Completed with errors",
  failed: "Failed",
  cancelled: "Cancelled",
  interrupted: "Interrupted",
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
  Object.fromEntries(list.map((p) => [p.id, p.builtin ? tr(p.name) : p.name]));
function ProfileForm({ p, set }: { p: Profile; set: (p: Profile) => void }) {
  const change = (v: Partial<Profile>) => set({ ...p, ...v });
  const config = (v: Partial<Profile["config"]>) =>
    change({ config: { ...p.config, ...v } });
  const c = p.controls || defaults;
  const output = p.text || p.config.format;
  return (
    <>
      <Choice
        label={tr("Enhancement")}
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
          <summary>{tr("Image adjustments")}</summary>
          <Toggle
            label={tr("Detect edges")}
            value={c.automatic}
            onChange={(automatic) => change({ controls: { ...c, automatic } })}
          />
          <Toggle
            label={tr("Deskew")}
            value={c.deskew}
            onChange={(deskew) => change({ controls: { ...c, deskew } })}
          />
          <Toggle
            label={tr("Trim whitespace")}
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
            label={tr("Keep colors")}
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
        label={tr("Output format")}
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
        label={tr("Quality")}
        choices={profiles}
        value={p.config.profile}
        onChange={(profile) => config({ profile })}
      />
      {p.config.profile === "compact" && (
        <small>{tr("Check small print after compression.")}</small>
      )}
      <details>
        <summary>{tr("Output settings")}</summary>
        <Choice
          label="DPI"
          value={String(p.config.dpi || "")}
          choices={{ "": "From profile", 150: "150", 300: "300", 600: "600" }}
          onChange={(n) => config({ dpi: +n || null })}
        />
        {output === "pdf" && (
          <Choice
            label={tr("Paper")}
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
            {tr("JPEG quality")}
            <input
              type="number"
              min="1"
              max="100"
              placeholder={tr("From profile")}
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
          label={tr("Searchable PDF")}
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
    [cancelBatch, confirmCancel] = useState<string | null>(null),
    [refreshIssue, setRefreshIssue] = useState(false),
    [overrides, override] = useState<Record<string, string>>({});
  const current = list.find((v) => v.id === id);
  const defaultId = localStorage.getItem("defaultProfile") || "saved";
  const documentIds = docs.filter((d) => d.count > 0).map((d) => d.id);
  const canCombine =
    p &&
    !p.text &&
    p.config.format === "pdf" &&
    selected.every((key) => {
      const profile = list.find((v) => v.id === overrides[key]);
      return !profile || (!profile.text && profile.config.format === "pdf");
    });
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
    void Promise.all([documents(), loadProfiles(defaultId)]).catch((e) =>
      fail(e.message),
    );
    void refresh().catch(() => setRefreshIssue(true));
  }, []);
  useEffect(() => {
    if (busy || (!refreshIssue && !batches.some(active))) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const rows = await api<Batch[]>("/batches");
        if (stopped) return;
        show(rows);
        setRefreshIssue(false);
      } catch {
        if (stopped) return;
        setRefreshIssue(true);
        timer = setTimeout(update, 1500);
      }
    }
    timer = setTimeout(update, 700);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [batches, busy, refreshIssue]);
  async function task(fn: () => Promise<void>) {
    if (busy) return;
    lock(true);
    fail("");
    say("");
    try {
      await fn();
    } catch (e) {
      fail(String(e));
    }
    try {
      await refresh();
      setRefreshIssue(false);
    } catch {
      setRefreshIssue(true);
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
    if (files.length + selected.length > documentLimit) {
      throw Error(`Select up to ${documentLimit} documents per batch.`);
    }
    const errors = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      say(
        tr("Importing {number} of {total}", {
          number: i + 1,
          total: files.length,
        }),
      );
      let key: string | undefined;
      try {
        const doc = await api<Card>("/documents", "POST", {
          name: file.name.slice(0, 120),
        });
        key = doc.id;
        await poll(await upload(doc.id, [file], () => {}), () => {}, 250);
        pick((prev) => [...prev, doc.id]);
      } catch (e) {
        errors.push(file.name + " " + String(e));
        if (key) await api("/documents/" + key, "DELETE").catch(() => {});
      }
    }
    await documents();
    fail(errors.join(" · "));
  }
  async function create() {
    const body: Record<string, Profile> = {};
    for (const key of selected) {
      const profile = list.find((v) => v.id === overrides[key]);
      if (profile) body[key] = values(profile);
    }
    const b = await api<Batch>("/batches", "POST", {
      profile: p,
      combine: !!canCombine && combine,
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
    <main id="main-content" tabIndex={-1} className="library batch">
      <div className="row heading">
        <div>
          <h1>{tr("Batch processing")}</h1>
        </div>
        <button
          className="outline"
          disabled={busy}
          onClick={() => {
            pick([]);
            override({});
            select(defaultId);
            join(false);
          }}
        >
          <Plus />
          {tr("New batch")}
        </button>
      </div>
      <ErrorBox message={error} clear={() => fail("")} />
      <div className="batchGrid">
        <section className="box">
          <div className="row">
            <h2>
              {tr("Documents ·") + " "}
              {selected.length}
            </h2>
            <div className="row">
              <button
                disabled={
                  busy ||
                  !documentIds.length ||
                  selected.length >= documentLimit
                }
                onClick={() =>
                  pick(
                    [...new Set([...selected, ...documentIds])].slice(
                      0,
                      documentLimit,
                    ),
                  )
                }
              >
                {tr(
                  documentIds.length > documentLimit
                    ? "Select up to 100"
                    : "Select all",
                )}
              </button>
              <button
                disabled={busy || !selected.length}
                onClick={() => pick([])}
              >
                {tr("Clear")}
              </button>
            </div>
          </div>
          <label className="fileBatch">
            <FolderUp />
            {note || tr("Import files as separate documents")}
            <input
              aria-label={tr("Import batch files")}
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
            {tr("Import a folder of PDFs and images")}
            <input
              aria-label={tr("Import folder")}
              disabled={busy}
              type="file"
              multiple
              {...{ webkitdirectory: "" }}
              onChange={(e) => {
                const files = Array.from(e.target.files || []).filter((f) =>
                  /\.(pdf|jpe?g|png)$/i.test(f.name),
                );
                e.target.value = "";
                if (
                  !files.length ||
                  files.length + selected.length > documentLimit
                ) {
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
                    disabled={
                      busy ||
                      !d.count ||
                      (!selected.includes(d.id) &&
                        selected.length >= documentLimit)
                    }
                    checked={selected.includes(d.id)}
                    onChange={(e) =>
                      pick(
                        e.target.checked
                          ? [...selected, d.id]
                          : selected.filter((k) => k !== d.id),
                      )
                    }
                  />
                  {d.name}{" "}
                  <small>
                    · {d.count} {tr("pages")}
                  </small>
                </label>
                {selected.includes(d.id) && (
                  <select
                    disabled={busy}
                    aria-label={tr("Profile for {name}", { name: d.name })}
                    value={overrides[d.id] || ""}
                    onChange={(e) =>
                      override({ ...overrides, [d.id]: e.target.value })
                    }
                  >
                    <option value="">{tr("Batch defaults")}</option>
                    {list.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.builtin ? tr(v.name) : v.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
          <small>
            {tr(
              "Outputs follow selection order. Review signed documents, forms and existing text individually. Unsupported conversions stop that item.",
            )}
          </small>
        </section>
        <section className="box">
          <div className="row">
            <h2>{tr("Processing profile")}</h2>
            <button disabled={busy || !p} onClick={() => edit(true)}>
              {tr("Manage")}
            </button>
          </div>
          {p && (
            <>
              <fieldset disabled={busy} className="batchFields">
                <Choice
                  label={tr("Profile")}
                  choices={choices(list)}
                  literalChoices
                  value={id}
                  onChange={(k) => select(k)}
                />
                <ProfileForm p={p} set={set} />
                {canCombine ? (
                  <Toggle
                    label={tr("Combine PDFs")}
                    value={combine}
                    onChange={join}
                  />
                ) : (
                  !p.text &&
                  p.config.format === "pdf" && (
                    <p>
                      {tr(
                        "Choose PDF profiles for every selected document to combine outputs.",
                      )}
                    </p>
                  )
                )}
              </fieldset>
              <button
                disabled={busy || !selected.length}
                className="primary recognize"
                onClick={() => task(create)}
              >
                <Layers />
                {tr("Start processing")}
              </button>
            </>
          )}
        </section>
      </div>
      <h2>{tr("Batch history")}</h2>
      {refreshIssue && (
        <p role="status">
          {tr("Progress temporarily unavailable. Reconnecting…")}
        </p>
      )}
      {!batches.length && <p>{tr("No batches yet.")}</p>}
      {batches.map((b) => {
        const done = b.items.filter((i) => i.state === "completed").length;
        const path = base + "/batches/" + b.id;
        return (
          <section className="box history" key={b.id}>
            <div className="row">
              <strong>
                {b.profile.name} · {tr(stateLabels[b.state] || b.state)}
              </strong>
              <span role="status">
                {done} / {b.items.length} {tr("complete")}
              </span>
              {active(b) ? (
                <button
                  disabled={busy || b.state === "cancelling"}
                  onClick={() => confirmCancel(b.id)}
                >
                  {b.state === "cancelling" ? tr("Stopping…") : tr("Cancel")}
                </button>
              ) : (
                <>
                  {b.state !== "completed" && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        action(b.id, b.state === "draft" ? "/start" : "/retry")
                      }
                    >
                      {b.state === "draft"
                        ? tr("Start batch")
                        : tr("Retry unfinished")}
                    </button>
                  )}
                  {!!done && (
                    <a href={path + "/download"} download>
                      <Download />{" "}
                      {b.combine ? tr("Combined PDF") : tr("Download ZIP")}
                    </a>
                  )}
                  <a href={path + "/report"} download>
                    {tr("Download batch report")}
                  </a>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (confirm(tr("Remove this batch from history?")))
                        action(b.id, "");
                    }}
                  >
                    {tr("Remove")}
                  </button>
                </>
              )}
            </div>
            <small>
              {b.items.reduce((s, i) => s + (i.progress || 0), 0)} /{" "}
              {b.items.reduce((s, i) => s + (i.total || 0), 0)} {tr("pages ·")}{" "}
              {b.items.filter((i) => i.state === "failed").length}{" "}
              {tr("failed ·")}{" "}
              {
                b.items.filter((i) => ["queued", "running"].includes(i.state))
                  .length
              }{" "}
              {tr("remaining ·") + " "}
              {b.elapsed}s
            </small>
            <progress
              aria-label={tr("Documents completed")}
              value={done}
              max={b.items.length || 1}
            />
            {b.items.map((i) => (
              <div key={i.doc} className="row">
                <span>
                  <bdi>{i.name}</bdi> · {tr(i.state)} {i.progress}/{i.total}
                </span>
                {i.error && <strong role="alert">{tr(i.error)}</strong>}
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
      {cancelBatch && (
        <Modal title={tr("Cancel batch?")} close={() => confirmCancel(null)}>
          <p>
            {tr(
              "Completed outputs are kept. You can retry unfinished documents later.",
            )}
          </p>
          <div className="languageRow">
            <button data-dialog-focus onClick={() => confirmCancel(null)}>
              {tr("Keep processing")}
            </button>
            <button
              className="primary"
              onClick={() => {
                action(cancelBatch, "/cancel");
                confirmCancel(null);
              }}
            >
              {tr("Cancel batch")}
            </button>
          </div>
        </Modal>
      )}
      {editing && p && (
        <Modal
          title={tr("Manage profiles")}
          close={() => edit(false)}
          busy={busy}
        >
          <fieldset disabled={busy} className="batchFields">
            <ErrorBox message={error} clear={() => fail("")} />
            <Choice
              label={tr("Profile")}
              choices={choices(list)}
              literalChoices
              value={id}
              onChange={(k) => select(k)}
            />
            <label className="control">
              {tr("Profile name")}
              <input
                value={p.name}
                onChange={(e) => set({ ...p, name: e.target.value })}
              />
            </label>
            <ProfileForm p={p} set={set} />
            <div className="languageRow">
              <button
                disabled={id === defaultId}
                onClick={() => {
                  localStorage.setItem("defaultProfile", id);
                  edit(false);
                }}
              >
                {id === defaultId ? tr("Current default") : tr("Set default")}
              </button>
              {!current?.builtin && (
                <>
                  <button onClick={() => task(() => save(false))}>
                    {tr("Save changes")}
                  </button>
                  <button
                    onClick={() =>
                      task(async () => {
                        if (confirm(tr("Delete this profile?"))) {
                          await api("/profiles/" + id, "DELETE");
                          await loadProfiles("saved");
                          override({});
                          edit(false);
                        }
                      })
                    }
                  >
                    {tr("Delete")}
                  </button>
                </>
              )}
              <button
                className="primary"
                onClick={() => task(() => save(true))}
              >
                {tr("Save as new")}
              </button>
            </div>
          </fieldset>
        </Modal>
      )}
    </main>
  );
}
