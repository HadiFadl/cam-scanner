import { displayDate, tr } from "../../ui/i18n";
import { Capture } from "./Capture";
import { scan } from "./scan";
import { Thumbnail } from "./Thumbnail";
import {
  maxDocumentBytes,
  maxDocumentPages,
  scanIndices,
  sessionEpoch,
} from "./model";
import { Batch } from "./Batch";
import { recognize, normalize } from "./ocr";
import { WordReview } from "./WordReview";
import { encode, exportPdf } from "./export";
import { modes, type Mode } from "./tone";
import { Crop } from "./Crop";
import { download, backup, restore } from "./model";
import { useEffect, useId, useRef, useState } from "react";
import {
  FilePlus2,
  Camera,
  UploadCloud,
  Download,
  ArrowLeft,
  FileText,
  SlidersHorizontal,
  SearchX,
} from "lucide-react";
import { ConfirmDialog, Modal, type Confirmation } from "./Modal";
import { ExportDialog, type ExportFormat } from "./ExportDialog";
import {
  list,
  save,
  read,
  raster,
  clear,
  limits,
  type Doc,
  type Page,
} from "./model";
const recognitionLanguages: Record<string, string> = {
  eng: "English",
  ara: "العربية",
  fra: "Français",
  "eng+ara+fra": "English + العربية + Français",
};

function Preview({ page }: { page: Page }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    const node = ref.current!;
    node.textContent = tr("Rendering page…");
    raster(page)
      .then((c) => {
        if (active) {
          c.setAttribute("role", "img");
          c.setAttribute("aria-label", tr("Document preview"));
          node.replaceChildren(c);
        }
      })
      .catch((error) => {
        if (active)
          node.textContent = error?.message?.startsWith("Both PDF readers")
            ? error.message
            : tr("Cannot render this page.");
      });
    return () => {
      active = false;
    };
  }, [page]);
  return <div className="preview" ref={ref} />;
}
export function Workspace({
  route,
  title,
  temporary,
}: {
  route: string;
  title: string;
  temporary: boolean;
}) {
  const [capturing, capture] = useState(false);
  const [confirmation, confirmAction] = useState<Confirmation | null>(null);
  const [renaming, rename] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [exporting, setExporting] = useState(false);
  const recognitionPanelId = useId();
  const [recognitionOpen, setRecognitionOpen] = useState<boolean | null>(null);
  const recognitionHeading = useRef<HTMLButtonElement>(null);
  const [compare, comparing] = useState(false);
  const [visible, allowVisible] = useState(false);
  const [auto, enable] = useState(true),
    [activity, status] = useState("");
  const epoch = sessionEpoch;
  const [lang, language] = useState("eng"),
    [percent, progress] = useState<number | null>(null);
  const [selected, choose] = useState<string[]>([]);
  const [items, set] = useState<Doc[]>([]),
    [pos, select] = useState(0),
    [busy, lock] = useState(false),
    [error, report] = useState(""),
    [query, search] = useState("");
  const [past, undo] = useState<Doc[]>([]),
    [future, redo] = useState<Doc[]>([]);
  const input = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null);
  const chosen = items.filter((d) => selected.includes(d.id));
  const filtered = items.filter((d) =>
    normalize([d.name, ...d.pages.map((p) => p.ocr?.text)].join(" ")).includes(
      normalize(query),
    ),
  );
  const doc = items.find((d) => route.split("/")[2] === d.id);
  const i = Math.min(pos, (doc?.pages.length ?? 1) - 1),
    p = doc?.pages[i];
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    comparing(false);
    lock(true);
    report("");
    try {
      await fn();
    } catch (e) {
      report(
        e instanceof Error && e.constructor === Error
          ? e.message
          : "Cannot complete operation. Check file format, PDF password and browser storage space.",
      );
    } finally {
      status("");
      lock(false);
    }
  }
  const [initialized, ready] = useState(false);
  const [usage, usageText] = useState("");
  async function refresh() {
    set(await list());
    if (!temporary) {
      const estimate = await navigator.storage
        ?.estimate?.()
        .catch(() => undefined);
      const { usage = 0, quota = 0 } = estimate ?? {};
      usageText(
        quota
          ? tr("{used} MB used of approximately {quota} MB for this site", {
              used: Math.ceil(usage / 1048576),
              quota: Math.floor(quota / 1048576),
            }) +
              (usage > quota * 0.8
                ? " · " + tr("Storage nearly full. Back up your documents.")
                : "")
          : tr("This browser does not provide a storage estimate."),
      );
    }
  }
  useEffect(() => {
    void run(refresh).finally(() => ready(true));
  }, []);
  useEffect(() => {
    select(Math.max(0, Number.parseInt(route.split("/")[3]) || 0));
    undo([]);
    redo([]);
    rename(false);
    setExporting(false);
    confirmAction(null);
    comparing(false);
    setRecognitionOpen(null);
  }, [route]);
  async function edit(next: Doc, history = true) {
    if (epoch !== sessionEpoch)
      throw Error("Session changed. Retry in the current library.");
    limits(
      next.pages.length,
      Array.from(new Set(next.pages.map((v) => v.source))).reduce(
        (n, b) => n + b.size,
        0,
      ),
    );
    const saved = await save(next);
    if (saved) set((old) => [saved, ...old.filter((d) => d.id !== saved.id)]);
    if (doc && history) {
      undo([...past.slice(-9), doc]);
      redo([]);
    }
  }
  function add(files: File[]) {
    if (!files.length) return;
    void run(async () => {
      const pages = await read(files, doc?.pages);
      const eligible = new Map<Blob, Set<number>>();
      if (auto)
        for (let n = doc?.pages.length ?? 0; n < pages.length; n++) {
          if (epoch !== sessionEpoch) return;
          status(
            tr("Scanning page {number} of {total}…", {
              number: n + 1,
              total: pages.length,
            }),
          );
          try {
            const { source, index } = pages[n];
            if (source.type === "application/pdf") {
              if (!eligible.has(source))
                eligible.set(source, await scanIndices(source));
              if (!eligible.get(source)?.has(index)) continue;
            }
            pages[n] = await scan(pages[n], false, visible);
          } catch {
            report("Automatic scan unavailable. Original kept.");
          }
        }
      const next = doc ?? {
        id: crypto.randomUUID(),
        name: files[0].name,
        updated: 0,
        pages,
      };
      await edit({ ...next, pages });
      if (epoch !== sessionEpoch) return;
      location.hash = "/editor/" + next.id;
      select(doc?.pages.length ?? 0);
    });
  }
  const capturePages = maxDocumentPages - (doc?.pages.length ?? 0);
  const captureBytes = Math.min(
    90 * 1024 ** 2,
    maxDocumentBytes -
      [...new Set(doc?.pages.map((page) => page.source))].reduce(
        (size, source) => size + source.size,
        0,
      ),
  );
  const upload = (
    <>
      <input
        hidden
        ref={input}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,application/pdf"
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <input
        hidden
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <button
        className={doc ? "" : "primary"}
        onClick={() => input.current?.click()}
      >
        <FilePlus2 size={18} />
        {doc ? tr("Add pages") : tr("Import files")}
      </button>
      {capturing && (
        <Capture
          maxPages={capturePages}
          maxBytes={captureBytes}
          finish={(files) => {
            capture(false);
            add(files);
          }}
          fallback={() => {
            capture(false);
            camera.current?.click();
          }}
        />
      )}
      <button
        disabled={busy || capturePages <= 0 || captureBytes <= 0}
        onClick={() => capture(true)}
      >
        <Camera size={18} />
        {tr("Camera")}
      </button>
    </>
  );
  const importOptions = (
    <details className="import-options">
      <summary>
        <SlidersHorizontal size={16} aria-hidden="true" />{" "}
        {tr("Import options")}
      </summary>
      <div className="row">
        {" "}
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => enable(e.target.checked)}
          />{" "}
          {tr("Auto Enhance")}
        </label>
        <label
          title={tr(
            "Use a supported visible outline even if a corner reaches the frame",
          )}
        >
          <input
            type="checkbox"
            checked={visible}
            onChange={(e) => allowVisible(e.target.checked)}
          />{" "}
          {tr("Crop visible page edges")}
        </label>
      </div>
    </details>
  );
  function startRecognition(allPages: boolean) {
    if (!doc) return;
    void run(async () => {
      const pages = [...doc.pages];
      const targets = allPages ? pages.map((_, index) => index) : [i];
      try {
        for (const index of targets) {
          if (epoch !== sessionEpoch) return;
          status(
            tr("Recognizing page {number} of {total}…", {
              number: index + 1,
              total: pages.length,
            }),
          );
          progress(0);
          const ocr = await recognize(pages[index], lang, progress);
          pages[index] = { ...pages[index], ocr };
        }
        await edit({ ...doc, pages });
      } finally {
        progress(null);
      }
    });
  }

  function goToPage(index: number) {
    select(index);
    comparing(false);
  }

  function change(pages: Page[], at = i) {
    if (doc)
      void run(async () => {
        await edit({
          ...doc,
          pages: pages.map((v) =>
            v.id === p?.id && v !== p ? { ...v, ocr: undefined } : v,
          ),
        });
        select(at);
      });
  }
  if (!initialized) return <p role="status">{tr("Opening library…")}</p>;
  function move(to: number) {
    if (!doc || !p) return;
    const pages = [...doc.pages];
    pages.splice(i, 1);
    pages.splice(to, 0, p);
    change(pages, to);
  }
  return (
    <fieldset
      disabled={busy}
      onKeyDown={(e) => {
        if (
          !doc ||
          busy ||
          e.defaultPrevented ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          (e.target as HTMLElement).closest("input,select,textarea,dialog") ||
          !["ArrowRight", "ArrowLeft"].includes(e.key)
        )
          return;
        const forward =
          e.key ===
          (document.documentElement.dir === "rtl" ? "ArrowLeft" : "ArrowRight");
        const next = i + (forward ? 1 : -1);
        if (next >= 0 && next < doc.pages.length) {
          e.preventDefault();
          goToPage(next);
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (
          !busy &&
          !capturing &&
          !renaming &&
          !exporting &&
          !confirmation &&
          !document.querySelector("dialog[open]")
        )
          add(Array.from(e.dataTransfer.files));
      }}
    >
      {busy && <p role="status">{activity || tr("Working…")}</p>}
      {error && <p role="alert">{tr(error)}</p>}
      {doc && p ? (
        <>
          <a className="back-library" href="#/library">
            <ArrowLeft size={16} /> {tr("Back to library")}
          </a>
          <div className="editor-heading">
            <div className="document-title">
              <h1>{doc.name}</h1>
              <button
                onClick={() => {
                  setDraftName(doc.name);
                  rename(true);
                }}
              >
                {tr("Rename")}
              </button>
            </div>
            <div className="editor-primary-actions">
              {upload}
              <button className="primary" onClick={() => setExporting(true)}>
                <Download size={18} /> {tr("Export")}
              </button>
            </div>
          </div>
          {importOptions}
          <div className="editor-layout">
            <section className="review" aria-label={tr("Page preview")}>
              <div className="preview-heading">
                <h2>{tr("Page preview")}</h2>
                <div
                  className="preview-pagination"
                  role="group"
                  aria-label={tr("Page navigation")}
                >
                  <button
                    disabled={i === 0}
                    aria-label={tr("Previous page")}
                    onClick={() => goToPage(i - 1)}
                  >
                    ‹
                  </button>
                  <span aria-live="polite">
                    {tr("Page {number} of {total}", {
                      number: i + 1,
                      total: doc.pages.length,
                    })}
                  </span>
                  <button
                    disabled={i === doc.pages.length - 1}
                    aria-label={tr("Next page")}
                    onClick={() => goToPage(i + 1)}
                  >
                    ›
                  </button>
                </div>
              </div>
              <div
                className="preview-toolbar row"
                role="group"
                aria-label={tr("Preview controls")}
              >
                <button
                  disabled={!past.length}
                  onClick={() =>
                    run(async () => {
                      await edit(
                        { ...past.at(-1)!, updated: doc.updated },
                        false,
                      );
                      undo(past.slice(0, -1));
                      redo([...future, doc]);
                    })
                  }
                >
                  {tr("Undo")}
                </button>
                <button
                  disabled={!future.length}
                  onClick={() =>
                    run(async () => {
                      await edit(
                        { ...future.at(-1)!, updated: doc.updated },
                        false,
                      );
                      redo(future.slice(0, -1));
                      undo([...past, doc]);
                    })
                  }
                >
                  {tr("Redo")}
                </button>

                <button
                  aria-pressed={!compare}
                  onClick={() => comparing(false)}
                >
                  {tr("Edited")}
                </button>
                <button aria-pressed={compare} onClick={() => comparing(true)}>
                  {tr("View original")}
                </button>
                {compare && (
                  <span>{tr("Preview only · export uses edits")}</span>
                )}
              </div>
              <p className="page-status" role="status">
                {p.corners
                  ? tr("Perspective corrected")
                  : p.skew
                    ? tr("Straightened {angle}°", { angle: p.skew })
                    : p.source.type === "application/pdf" && !p.mode
                      ? tr("Native PDF")
                      : tr("Full image · review edges")}
              </p>
              <Preview
                page={
                  compare
                    ? {
                        id: p.id,
                        index: p.index,
                        source: p.source,
                        rotation: 0,
                      }
                    : p
                }
              />
            </section>
            <aside className="page-panel" aria-label={tr("Pages")}>
              <h2>
                {tr("Pages") + " "}
                <small>({doc.pages.length})</small>
              </h2>
              <div className="pages" aria-label={tr("Document pages")}>
                {doc.pages.map((v, j) => (
                  <button
                    key={v.id}
                    aria-pressed={i === j}
                    onClick={() => goToPage(j)}
                  >
                    <Thumbnail page={v} />
                    <span>{tr("Page {number}", { number: j + 1 })}</span>
                  </button>
                ))}
              </div>
              <div
                className="page-operations"
                role="group"
                aria-label={tr("Manage page {number}", { number: i + 1 })}
              >
                <button disabled={i === 0} onClick={() => move(i - 1)}>
                  {tr("Move earlier")}
                </button>
                <button
                  disabled={i === doc.pages.length - 1}
                  onClick={() => move(i + 1)}
                >
                  {tr("Move later")}
                </button>
                <button
                  onClick={() => {
                    const pages = [...doc.pages];
                    pages.splice(i + 1, 0, { ...p, id: crypto.randomUUID() });
                    change(pages, i + 1);
                  }}
                >
                  {tr("Duplicate")}
                </button>
                <button
                  disabled={doc.pages.length === 1}
                  onClick={() => {
                    confirmAction({
                      title: "Remove page?",
                      message:
                        "Remove page " +
                        (i + 1) +
                        " from this document? You can undo this edit.",
                      action: "Remove page",
                      proceed: () =>
                        change(
                          doc.pages.filter((v) => v !== p),
                          Math.max(i - 1, 0),
                        ),
                    });
                  }}
                >
                  {tr("Remove page")}
                </button>
              </div>
            </aside>
            <aside className="tool-panel" aria-label={tr("Editing tools")}>
              <h2>
                {tr("Edit page") + " "}
                {i + 1}
              </h2>
              <details className="tool-group" open>
                <summary>{tr("Crop & rotate")}</summary>
                <div className="tool-content">
                  <button
                    onClick={() =>
                      change(
                        doc.pages.map((v) =>
                          v === p
                            ? { ...p, rotation: (p.rotation + 90) % 360 }
                            : v,
                        ),
                      )
                    }
                  >
                    {tr("Rotate")}
                  </button>
                  <label>
                    {tr("Fine rotation")}
                    <input
                      aria-label={tr("Fine rotation")}
                      className="fine-rotation-input"
                      type="number"
                      step="0.1"
                      min="-10"
                      max="10"
                      key={p.id + doc.updated}
                      defaultValue={p.skew ?? 0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      onBlur={(e) => {
                        const angle = e.currentTarget.valueAsNumber;
                        if (!Number.isFinite(angle) || Math.abs(angle) > 10) {
                          e.currentTarget.value = String(p.skew ?? 0);
                          return;
                        }
                        if (angle !== (p.skew ?? 0))
                          change(
                            doc.pages.map((v) =>
                              v === p ? { ...p, skew: angle } : v,
                            ),
                          );
                      }}
                    />{" "}
                    °
                  </label>
                  <Crop
                    key={p.id + doc.updated}
                    run={run}
                    page={p}
                    apply={(next) =>
                      change(doc.pages.map((v) => (v === p ? next : v)))
                    }
                  />
                  <button
                    onClick={() =>
                      change(
                        doc.pages.map((v) =>
                          v === p
                            ? {
                                id: p.id,
                                source: p.source,
                                index: p.index,
                                rotation: 0,
                              }
                            : v,
                        ),
                      )
                    }
                  >
                    {tr("Restore original")}
                  </button>
                </div>
              </details>
              <details className="tool-group" open>
                <summary>{tr("Enhance")}</summary>
                <div className="tool-content">
                  <label>
                    {tr("Enhancement")}{" "}
                    <select
                      value={p.mode ?? "Original"}
                      onChange={(e) =>
                        change(
                          doc.pages.map((v) =>
                            v === p
                              ? { ...v, mode: e.target.value as Mode }
                              : v,
                          ),
                        )
                      }
                    >
                      {modes.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                  <p>
                    {tr(
                      "Review fine text and signatures before export. Black & White discards color.",
                    )}
                  </p>
                  <button
                    onClick={() =>
                      run(async () => {
                        const result = await scan(p, true, visible);
                        await edit({
                          ...doc,
                          pages: doc.pages.map((v) => (v === p ? result : v)),
                        });
                        if (!result.corners)
                          report(
                            "No reliable page boundary detected. Optical enhancement applied without cropping; use Detect & crop for manual adjustment.",
                          );
                      })
                    }
                  >
                    {tr("Auto Enhance page")}
                  </button>
                </div>
              </details>
              <div className="tool-group">
                <button
                  className="tool-toggle"
                  aria-label={tr("Text recognition")}
                  ref={recognitionHeading}
                  aria-expanded={recognitionOpen ?? !!p.ocr}
                  aria-controls={recognitionPanelId}
                  onClick={() =>
                    setRecognitionOpen(!(recognitionOpen ?? !!p.ocr))
                  }
                >
                  {tr("Text recognition")}
                </button>
                <div
                  id={recognitionPanelId}
                  className="tool-content"
                  hidden={!(recognitionOpen ?? !!p.ocr)}
                >
                  {(recognitionOpen ?? !!p.ocr) && (
                    <fieldset className="recognition-setup">
                      <legend>{tr("Recognition setup")}</legend>
                      <label>
                        {tr("OCR language")}{" "}
                        <select
                          value={lang}
                          onChange={(e) => language(e.target.value)}
                        >
                          {Object.entries(recognitionLanguages).map(
                            ([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <div
                        className="recognition-actions"
                        role="group"
                        aria-label={tr("Recognition scope")}
                      >
                        <button
                          className="primary"
                          onClick={() => startRecognition(false)}
                        >
                          {tr("Recognize page")}
                        </button>
                        <button onClick={() => startRecognition(true)}>
                          {tr("Recognize all")}
                        </button>
                      </div>
                      {percent !== null && (
                        <progress
                          aria-label={tr("Current page recognition progress")}
                          value={percent}
                          max={100}
                        />
                      )}
                    </fieldset>
                  )}
                  {(recognitionOpen ?? !!p.ocr) && p.ocr && (
                    <div
                      className="recognition-review"
                      role="group"
                      aria-label={tr("Recognition review")}
                    >
                      <strong>{tr("Recognized text")}</strong>
                      <small>
                        {tr("Page") + " "}
                        {i + 1} ·{" "}
                        {recognitionLanguages[p.ocr.lang] ?? p.ocr.lang}{" "}
                        {tr("· Confidence") + " "}
                        {p.ocr.confidence}%
                      </small>
                      {!p.ocr.words.length && (
                        <p>
                          {tr(
                            "No words recognized. Check the image and recognition language.",
                          )}
                        </p>
                      )}
                      <textarea
                        dir="auto"
                        readOnly
                        aria-label={tr("Recognized text")}
                        value={p.ocr.text}
                      />
                      <WordReview
                        key={p.id + ":" + (p.ocr.raw ?? p.ocr.text)}
                        result={p.ocr}
                        save={(ocr) =>
                          void run(() =>
                            edit({
                              ...doc,
                              pages: doc.pages.map((candidate) =>
                                candidate.id === p.id
                                  ? { ...p, ocr }
                                  : candidate,
                              ),
                            }),
                          )
                        }
                      />
                      <button
                        onClick={() =>
                          download(new Blob([p.ocr!.text]), "text.txt")
                        }
                      >
                        {tr("Save TXT")}
                      </button>
                      <button
                        onClick={() =>
                          download(
                            new Blob([JSON.stringify(p.ocr)]),
                            "ocr.json",
                          )
                        }
                      >
                        {tr("Save JSON")}
                      </button>
                    </div>
                  )}
                </div>
                <small className="ocr-summary" role="status">
                  {doc.pages.filter((v) => v.ocr?.words.length).length}{" "}
                  {tr("of")} {doc.pages.length} {tr("pages recognized")}
                </small>
              </div>
              <div className="tool-group export-shortcut">
                <button onClick={() => setExporting(true)}>
                  <Download size={16} /> {tr("Export document")}
                </button>
                <button
                  onClick={() => download(backup(doc), doc.name + ".smartscan")}
                >
                  {tr("Back up document")}
                </button>
              </div>
            </aside>
          </div>
          {renaming && (
            <Modal title={tr("Rename document")} close={() => rename(false)}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = draftName.trim().slice(0, 180);
                  if (!name) return;
                  rename(false);
                  if (name !== doc.name) void run(() => edit({ ...doc, name }));
                }}
              >
                <label className="rename-label">
                  {tr("Document name")}
                  <input
                    autoFocus
                    value={draftName}
                    maxLength={180}
                    onChange={(e) => setDraftName(e.target.value)}
                    required
                  />
                </label>
                <div className="dialog-actions">
                  <button type="button" onClick={() => rename(false)}>
                    {tr("Cancel")}
                  </button>
                  <button
                    className="primary"
                    type="submit"
                    disabled={!draftName.trim()}
                  >
                    {tr("Save name")}
                  </button>
                </div>
              </form>
            </Modal>
          )}
          {exporting && (
            <ExportDialog
              doc={doc}
              pageIndex={i}
              close={() => setExporting(false)}
              execute={(format) => {
                setExporting(false);
                void run(() => exportDocument(doc, p, i, format));
              }}
              openRecognition={() => {
                setExporting(false);
                setRecognitionOpen(true);
                requestAnimationFrame(() => {
                  recognitionHeading.current?.focus();
                  recognitionHeading.current?.scrollIntoView({
                    block: "nearest",
                  });
                });
              }}
            />
          )}
        </>
      ) : (
        <>
          <h1>{title}</h1>
          <section className={"drop" + (items.length ? " drop-compact" : "")}>
            <div className="import-intro">
              <UploadCloud size={36} aria-hidden="true" />
              <div>
                <h2>{tr("Start a new scan")}</h2>
                <p>{tr("Drop files here or use your camera.")}</p>
                <small>{tr("JPEG, PNG, WebP or PDF · 50 MB per file")}</small>
              </div>
            </div>
            <div className="import-actions">{upload}</div>
            {importOptions}
          </section>
          <div className="row">
            <h2>
              {tr("Documents ·") + " "}
              {items.length}
            </h2>
            <input
              disabled={!items.length}
              type="search"
              placeholder={tr("Find a document")}
              aria-label={tr("Search")}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          {chosen.length > 0 && <Batch docs={chosen} />}
          {!items.length && (
            <div className="library-empty">
              <FileText size={30} aria-hidden="true" />
              <strong>{tr("No documents yet")}</strong>
              <p>
                {tr(
                  "Import a file or take a photo to create your first document.",
                )}
              </p>
            </div>
          )}
          {items.length > 0 && !filtered.length && (
            <div className="library-empty">
              <SearchX size={30} aria-hidden="true" />
              <strong>{tr("No matching documents")}</strong>
              <button onClick={() => search("")}>{tr("Clear search")}</button>
            </div>
          )}
          {filtered.map((d) => (
            <section className="item" key={d.id}>
              <Thumbnail page={d.pages[0]} />
              <input
                type="checkbox"
                aria-label={tr("Select {name}", { name: d.name })}
                checked={selected.includes(d.id)}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...selected, d.id]
                      : selected.filter((id) => id !== d.id),
                  )
                }
              />
              <div className="item-info">
                <a href={"#/editor/" + d.id}>
                  <bdi>{d.name}</bdi>
                </a>
                <small>
                  {d.pages.length}{" "}
                  {d.pages.length === 1 ? tr("page") : tr("pages")} ·{" "}
                  {displayDate(d.updated)}
                </small>
                {normalize(query) &&
                  d.pages.map((v, j) =>
                    normalize(v.ocr?.text ?? "").includes(normalize(query)) ? (
                      <a key={v.id} href={"#/editor/" + d.id + "/" + j}>
                        {tr("Match on page") + " "}
                        {j + 1}
                      </a>
                    ) : null,
                  )}
              </div>
              <button
                onClick={() => {
                  confirmAction({
                    title: "Delete document?",
                    message: tr(
                      "Permanently delete {name} from this browser? This cannot be undone.",
                      { name: d.name },
                    ),
                    action: "Delete document",
                    proceed: () =>
                      void run(async () => {
                        await save(d, true);
                        choose((old) => old.filter((id) => id !== d.id));
                        await refresh();
                      }),
                  });
                }}
              >
                {tr("Delete")}
              </button>
            </section>
          ))}
          <details>
            <summary>{tr("Storage and restore")}</summary>
            <p>
              {temporary
                ? tr(
                    "Restored documents stay in this tab and are discarded when the session ends.",
                  )
                : usage}
            </p>
            <label>
              {tr("Restore backup as a new document")}{" "}
              <input
                type="file"
                accept=".smartscan"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f)
                    void run(async () => {
                      await edit(await restore(f));
                    });
                }}
              />
            </label>
            {items.length > 0 && (
              <button
                className="storage-clear"
                onClick={() =>
                  confirmAction({
                    title: "Clear library?",
                    message:
                      "Permanently erase all SmartScan documents in this browser session? Back up important documents first. This cannot be undone.",
                    action: "Clear library",
                    proceed: () =>
                      void run(async () => {
                        await clear();
                        choose([]);
                        await refresh();
                      }),
                  })
                }
              >
                {tr("Clear library")}
              </button>
            )}
          </details>
        </>
      )}
      {confirmation && (
        <ConfirmDialog
          confirmation={confirmation}
          close={() => confirmAction(null)}
        />
      )}
    </fieldset>
  );
}

async function exportDocument(
  doc: Doc,
  page: Page,
  index: number,
  format: ExportFormat,
) {
  const base = doc.name.replace(/\.[^.]+$/, "") || "document";
  if (format === "png" || format === "jpeg") {
    download(
      await encode(await raster(page, 4500), "image/" + format),
      base + "-" + (index + 1) + "." + format,
    );
    return;
  }
  if (format === "match") {
    const { matchLetterhead } = await import("./match");
    download(await matchLetterhead(doc.pages[0], page), "matched-page.pdf");
    return;
  }
  if (format === "zip") {
    const { zipSync } = await import("fflate");
    const files: Record<string, Uint8Array> = {};
    let total = 0;
    for (const [j, v] of doc.pages.entries()) {
      const blob = await exportPdf([v]);
      total += blob.size;
      if (total > 104857600) throw Error("ZIP too large. Export fewer pages.");
      files[j + 1 + ".pdf"] = new Uint8Array(await blob.arrayBuffer());
    }
    download(
      new Blob([new Uint8Array(zipSync(files, { level: 0 }))]),
      base + ".zip",
    );
    return;
  }
  download(
    await exportPdf(
      format === "page" ? [page] : doc.pages,
      format === "searchable",
    ),
    base +
      (format === "page"
        ? "-" + (index + 1)
        : format === "searchable"
          ? "-searchable"
          : "") +
      ".pdf",
  );
}
