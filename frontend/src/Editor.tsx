import { tr } from "../../ui/i18n";
import { Recognition, initial } from "./Recognition";
import { ScanText } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import {
  ArrowLeft,
  FilePlus2,
  ScanLine,
  Crop,
  RotateCw,
  SlidersHorizontal,
  Columns2,
  Undo2,
  Redo2,
  Download,
  Copy,
  Trash2,
  ChevronUp,
  ChevronDown,
  PanelLeft,
  Check,
  AlertTriangle,
  Pencil,
  Sparkles,
} from "lucide-react";
import {
  api,
  asset,
  defaults,
  poll,
  type Project,
  type Job,
  type Settings,
  type Point,
  type Prefs,
  type Page,
} from "./api";
import { ErrorBox, Progress } from "./ui";
import { Controls } from "./Controls";
import { Viewer, full, type Mode } from "./Viewer";
import { ExportDialog } from "./ExportDialog";

export function Editor({
  id,
  choose,
  prefs,
  refresh,
  focus,
}: {
  id: string;
  choose: () => void;
  prefs: Prefs;
  refresh: number;
  focus?: string;
}) {
  const [doc, setDoc] = useState<Project | null>(null),
    [current, select] = useState(""),
    [error, fail] = useState(""),
    [job, setJob] = useState<Job | null>(null),
    [selected, pick] = useState<string[]>([]),
    [reading, read] = useState(false),
    [ocr, setOcr] = useState(prefs.recognition || initial),
    [exporting, showExport] = useState(false),
    [mode, view] = useState<Mode>("Enhanced"),
    [points, plot] = useState<Point[] | null>(null),
    [margin, trim] = useState(false),
    [left, rail] = useState(window.innerWidth > 760),
    [right, panel] = useState(window.innerWidth > 950);
  const [visionStatus, setVisionStatus] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const reviewRequest = useRef<AbortController | null>(null);
  const previousCrop = useRef<Point[] | null>(null);
  const cropButton = useRef<HTMLButtonElement>(null);
  function stopReview() {
    reviewRequest.current?.abort();
    reviewRequest.current = null;
    setReviewing(false);
  }
  function updateCrop(value: Point[] | null) {
    stopReview();
    setVisionStatus("");
    previousCrop.current = null;
    plot(value);
  }
  useEffect(() => () => reviewRequest.current?.abort(), []);

  const [draft, display] = useState<Settings>(defaults),
    [saved, status] = useState(true),
    [busy, working] = useState(false);
  useEffect(() => {
    const collapse = () => {
      if (window.innerWidth <= 950) panel(false);
      if (window.innerWidth <= 760) rail(false);
    };
    window.addEventListener("resize", collapse);
    return () => window.removeEventListener("resize", collapse);
  }, []);
  const index = Math.max(0, doc?.pages.findIndex((p) => p.id === current) ?? 0),
    page = doc?.pages[index];
  const history = useRef<{ past: Settings[]; future: Settings[] }>({
    past: [],
    future: [],
  });
  const timer = useRef<number | undefined>(undefined),
    serial = useRef(0),
    pageRef = useRef<Page | null>(null),
    chain = useRef(Promise.resolve()),
    pending = useRef(false);
  const native = !!page?.info.native && !draft.rasterize;
  const base = "/documents/" + id;
  function setPage(p: Page) {
    pageRef.current = p;
    display(p.settings);
    select(p.id);
    history.current = { past: [], future: [] };
    updateCrop(null);
    trim(false);
    view("Enhanced");
    status(true);
    working(false);
  }
  async function load(prefer?: string, process = false) {
    const project = await api<Project>(base);
    setDoc(project);
    pick((ids) => ids.filter((key) => project.pages.some((p) => p.id === key)));
    const p =
      project.pages.find((p) => p.id === (prefer || current)) ||
      project.pages[0];
    if (p) {
      setPage(p);
      if (process && !p.result) await render(p, ++serial.current);
    }
  }
  useEffect(() => {
    void load(focus, true).catch((e) => fail(e.message));
    return () => {
      window.clearTimeout(timer.current);
      serial.current++;
    };
  }, [id, refresh]);
  async function render(p: Page, token: number) {
    working(true);
    try {
      const j = await api<Job>(
        "/pages/" + p.id + "/process?revision=" + p.revision,
        "POST",
      );
      await poll(
        j,
        (task) => {
          if (serial.current === token) setJob(task);
        },
        110,
      );
      if (token !== serial.current) return;
      const updated = await api<Project>(base);
      const ready = updated.pages.find((row) => row.id === p.id);
      if (token === serial.current && ready?.revision === p.revision) {
        pageRef.current = ready;
        setDoc(updated);
      }
    } catch (e) {
      if (token === serial.current) fail(String(e));
    } finally {
      if (serial.current === token) working(false);
    }
  }
  function commit(settings: Settings, token: number) {
    clearTimeout(timer.current);
    pending.current = false;
    chain.current = chain.current
      .then(async () => {
        const p = pageRef.current!;
        const updated = await api<Page>(
          "/pages/" + p.id + "/settings",
          "PATCH",
          { revision: p.revision, settings },
        );
        pageRef.current = updated;
        if (token === serial.current) {
          setDoc(
            (doc) =>
              doc && {
                ...doc,
                pages: doc.pages.map((row) =>
                  row.id === updated.id ? updated : row,
                ),
                revision: doc.revision + 1,
              },
          );
          status(true);
          void render(updated, token);
        }
      })
      .catch((e) => {
        if (token === serial.current) {
          fail(String(e));
          working(false);
          status(false);
        }
      });
  }
  function edit(s: Settings, record = true) {
    if (record && !pending.current) {
      history.current.past.push(draft);
      history.current.future = [];
    }
    fail("");
    display(s);
    status(false);
    working(true);
    view("Enhanced");
    pending.current = true;
    const token = ++serial.current;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => commit(s, token), 320);
  }
  function undo(redo = false) {
    const h = history.current,
      from = redo ? h.future : h.past,
      to = redo ? h.past : h.future;
    const s = from.pop();
    if (s) {
      to.push(draft);
      edit(s, false);
    }
  }
  function go(i: number) {
    if (!doc?.pages[i] || !saved || points || (busy && job && job.total > 1))
      return;
    if (window.innerWidth <= 760) rail(false);
    serial.current++;
    setJob(null);
    const p = doc.pages[i];
    setPage(p);
    if (!p.result) void render(p, serial.current);
  }
  async function action(fn: () => Promise<unknown>, prefer?: string) {
    fail("");
    working(true);
    try {
      await fn();
      await load(prefer, true);
    } catch (e) {
      fail(String(e));
    } finally {
      working(false);
    }
  }
  function reorder(from: number, to: number) {
    if (!doc || to < 0 || to >= doc.pages.length || from === to) return;
    const ids = doc.pages.map((p) => p.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    void action(() =>
      api(base + "/pages/reorder", "POST", { ids, revision: doc.revision }),
    );
  }
  async function batch(all: boolean) {
    if (!doc) return;
    await action(async () => {
      await poll(
        await api<Job>(base + "/process", "POST", {
          ids: all ? null : selected,
          revision: doc.revision,
          settings: draft,
        }),
        setJob,
      );
    });
  }
  function openCrop(internal = false) {
    if (!page) return;
    const proposal = page.result?.enhancement?.proposed;
    const dimensions = page.result?.uncut;
    const r =
      draft.enhancement.relative_trim ||
      (proposal &&
        dimensions &&
        proposal.map((v, i) =>
          Math.min(1, Math.max(0, v / dimensions[i % 2])),
        ));
    plot(
      internal
        ? r
          ? [
              [r[0], r[1]],
              [r[2], r[1]],
              [r[2], r[3]],
              [r[0], r[3]],
            ]
          : full
        : draft.corners ||
            page.result?.normalized ||
            page.result?.suggestion ||
            full,
    );
    if (window.innerWidth <= 950) rail(false);
    trim(internal);
    panel(true);
  }
  async function suggestCrop() {
    if (!page || !points || busy || reviewRequest.current) return;
    const controller = new AbortController();
    reviewRequest.current = controller;
    const original = points;
    setReviewing(true);
    setVisionStatus(tr("Comparing candidate outlines on this device…"));
    try {
      const result = await api<{ points: Point[] | null }>(
        "/pages/" + page.id + "/crop-suggestion?revision=" + page.revision,
        "POST",
        {},
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (result.points) {
        previousCrop.current = original;
        plot(result.points);
        setVisionStatus(
          tr("Check all four edges before applying this suggestion."),
        );
      } else {
        setVisionStatus(
          tr("No outline was suggested. Your current crop is unchanged."),
        );
      }
    } catch (exc) {
      if (!controller.signal.aborted)
        setVisionStatus(
          exc instanceof Error
            ? exc.message
            : tr("Could not get a suggestion."),
        );
    } finally {
      if (reviewRequest.current === controller) stopReview();
    }
  }
  function cancel() {
    if (window.innerWidth <= 950) panel(false);
    updateCrop(null);
    trim(false);
  }
  function apply() {
    if (!points) return;
    if (margin)
      edit({
        ...draft,
        enhancement: {
          ...draft.enhancement,
          trim_whitespace: true,
          relative_trim: [...points[0], ...points[2]],
        },
      });
    else edit({ ...draft, corners: points, automatic: false });
    cancel();
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (exporting || !doc || !page || document.querySelector("dialog[open]"))
        return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (pending.current) commit(draft, serial.current);
        return;
      }
      if ((e.target as HTMLElement).closest("input,select,textarea")) return;
      if (ctrl && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (!points) undo(e.shiftKey);
      }
      if (ctrl && e.key.toLowerCase() === "e") {
        e.preventDefault();
        if (!busy && !points && saved) showExport(true);
      }
      if (e.key === "Escape") cancel();
      if (!points && ["ArrowRight", "ArrowLeft"].includes(e.key)) {
        const forward =
          e.key ===
          (document.documentElement.dir === "rtl" ? "ArrowLeft" : "ArrowRight");
        e.preventDefault();
        go(index + (forward ? 1 : -1));
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const err = (
    <ErrorBox
      message={error}
      clear={() => fail("")}
      retry={() => {
        fail("");
        if (page && job?.state === "failed") {
          void action(async () => {
            await poll(
              await api<Job>("/jobs/" + job.id + "/retry", "POST"),
              setJob,
            );
          });
        } else void load(undefined, true).catch((e) => fail(String(e)));
      }}
    />
  );
  if (!doc)
    return (
      <main id="main-content" tabIndex={-1} className="settings">
        <a href="#/">{tr("Back to library")}</a>
        {error ? err : tr("Opening project…")}
      </main>
    );
  const rename = () => {
    const name = prompt("Document name", doc.name)?.trim();
    if (name) void action(() => api(base, "PATCH", { name }));
  };
  const active = job && ["running", "queued"].includes(job.state);
  return (
    <main id="main-content" tabIndex={-1} className="editor">
      <header className="toolbar">
        <a
          href="#/"
          aria-label={tr("Back to library")}
          onClick={(e) => {
            if (!saved) {
              e.preventDefault();
              commit(draft, serial.current);
            }
          }}
        >
          <ArrowLeft />
        </a>
        <button className="docname" disabled={busy} onClick={rename}>
          <strong>{doc.name}</strong>
          <Pencil />
        </button>
        <small>
          {saved ? (
            <>
              <Check /> {tr("Saved")}
            </>
          ) : (
            tr("Saving…")
          )}
        </small>
        <span className="grow" />
        <button
          onClick={choose}
          disabled={busy}
          aria-label={tr("Import files")}
        >
          <FilePlus2 />
          <span>{tr("Import")}</span>
        </button>
        <button
          aria-label={tr("Undo")}
          disabled={!history.current.past.length || !!points}
          onClick={() => undo()}
        >
          <Undo2 />
        </button>
        <button
          aria-label={tr("Redo")}
          disabled={!history.current.future.length || !!points}
          onClick={() => undo(true)}
        >
          <Redo2 />
        </button>
        <button
          className="primary"
          disabled={!page || busy || !saved || !!points}
          onClick={() => showExport(true)}
        >
          <Download />
          {tr("Export")}
        </button>
      </header>
      {error && err}
      {!page ? (
        <div className="empty">
          <h2>{tr("Add your first page")}</h2>
          <button className="primary" onClick={choose}>
            {tr("Import files")}
          </button>
        </div>
      ) : (
        <>
          <div className="tools" role="group" aria-label={tr("Editing tools")}>
            <button
              aria-label={tr("Toggle pages")}
              aria-expanded={left}
              aria-controls={left ? "editor-pages" : undefined}
              disabled={!!points}
              onClick={() => {
                rail(!left);
                if (window.innerWidth <= 950) panel(false);
              }}
            >
              <PanelLeft />
            </button>
            <i />
            <div
              className="tool-cluster"
              role="group"
              aria-label={tr("Scan and geometry")}
            >
              <button
                aria-label={tr("Auto Scan")}
                disabled={native || draft.enhancement.preset === "photo"}
                onClick={() => {
                  cancel();
                  edit({
                    ...draft,
                    automatic: true,
                    allow_clipped_crop: prefs.allow_clipped_crop ?? false,
                    deskew: true,
                    corners: null,
                    enhancement: { ...draft.enhancement, preset: "auto" },
                  });
                }}
              >
                <ScanLine />
                <span>{tr("Auto Scan")}</span>
              </button>
              <button
                aria-label={tr("Crop")}
                ref={cropButton}
                disabled={draft.enhancement.preset === "photo"}
                className={points ? "active" : ""}
                onClick={() => openCrop()}
              >
                <Crop />
                <span>{tr("Crop")}</span>
              </button>
              {!points &&
                !native &&
                draft.automatic &&
                !draft.corners &&
                !!page.result?.normalized &&
                !page.result.review_required && (
                  <button
                    aria-label={tr("Remove automatic crop")}
                    title={tr("Remove automatic crop")}
                    disabled={busy}
                    onClick={() => {
                      edit({ ...draft, automatic: false, corners: null });
                      cropButton.current?.focus();
                    }}
                  >
                    <Undo2 />
                    <span>{tr("Remove automatic crop")}</span>
                  </button>
                )}
              <button
                aria-label={tr("Rotate")}
                disabled={!!points}
                onClick={() =>
                  edit({ ...draft, rotation: (draft.rotation + 90) % 360 })
                }
              >
                <RotateCw />
                <span>{tr("Rotate")}</span>
              </button>
            </div>
            <div
              className="tool-cluster"
              role="group"
              aria-label={tr("Appearance and comparison")}
            >
              <button
                aria-label={tr("Enhance")}
                aria-expanded={right && !points}
                className={right && !points ? "active" : ""}
                onClick={() => {
                  cancel();
                  panel(points ? true : !right);
                  if (window.innerWidth <= 950) rail(false);
                }}
              >
                <SlidersHorizontal />
                <span>{tr("Enhance")}</span>
              </button>
              <button
                aria-label={tr("Compare")}
                disabled={!!points || busy}
                className={
                  ["Side by side", "Divider"].includes(mode) ? "active" : ""
                }
                onClick={() =>
                  view(mode === "Side by side" ? "Enhanced" : "Side by side")
                }
              >
                <Columns2 />
                <span>{tr("Compare")}</span>
              </button>
            </div>
            <button
              aria-label={tr("Recognize text")}
              disabled={busy || !saved || !!points}
              onClick={() => read(true)}
            >
              <ScanText />
              <span>{tr("Text")}</span>
            </button>
            <span className="grow" />
            <small>
              {doc.pages.length} {tr("page")}
              {doc.pages.length === 1 ? "" : "s"}
            </small>
          </div>
          <div className="workspace">
            {left && (
              <aside
                className="rail"
                id="editor-pages"
                aria-label={tr("Pages")}
              >
                <div className="row">
                  <h3>
                    {tr("Pages") + " "}
                    <small>({doc.pages.length})</small>
                  </h3>
                  <button
                    className="text"
                    onClick={() =>
                      pick(selected.length ? [] : doc.pages.map((p) => p.id))
                    }
                  >
                    {selected.length ? tr("Clear") : tr("Select all")}
                  </button>
                </div>
                {doc.pages.map((p, i) => (
                  <div
                    className={"tile " + (i === index ? "chosen" : "")}
                    key={p.id}
                    draggable={!busy}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("text/plain", String(i))
                    }
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!e.dataTransfer.files.length && !busy)
                        reorder(+e.dataTransfer.getData("text/plain"), i);
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      aria-label={tr("Select page {number}", { number: i + 1 })}
                      onChange={(e) =>
                        pick(
                          e.target.checked
                            ? [...selected, p.id]
                            : selected.filter((x) => x !== p.id),
                        )
                      }
                    />
                    <button
                      className="mini"
                      aria-label={tr("Page {number}", { number: i + 1 })}
                      aria-pressed={i === index}
                      onClick={() => go(i)}
                    >
                      <img
                        alt=""
                        src={asset(p, "thumbnail")}
                        loading="lazy"
                        draggable={false}
                      />
                    </button>
                    <small>
                      {i + 1} · {i === index && busy ? tr("Working") : p.status}
                      {p.status === "review" && <AlertTriangle />}
                    </small>
                    {i === index && (
                      <fieldset
                        className="miniActions"
                        aria-label={tr("Manage page {number}", {
                          number: i + 1,
                        })}
                        disabled={busy || !!points}
                      >
                        <button
                          disabled={!i}
                          aria-label={tr("Move up")}
                          onClick={() => reorder(i, i - 1)}
                        >
                          <ChevronUp />
                        </button>
                        <button
                          disabled={i === doc.pages.length - 1}
                          aria-label={tr("Move down")}
                          onClick={() => reorder(i, i + 1)}
                        >
                          <ChevronDown />
                        </button>
                        <button
                          aria-label={tr("Duplicate page")}
                          onClick={() =>
                            action(() =>
                              api("/pages/" + page.id + "/duplicate", "POST"),
                            )
                          }
                        >
                          <Copy />
                        </button>
                        <button
                          aria-label={tr("Delete page")}
                          onClick={() => {
                            if (confirm("Delete page " + (i + 1) + "?"))
                              void action(() =>
                                api("/pages/" + p.id, "DELETE"),
                              );
                          }}
                        >
                          <Trash2 />
                        </button>
                      </fieldset>
                    )}
                  </div>
                ))}
              </aside>
            )}
            <Viewer
              page={page}
              index={index}
              count={doc.pages.length}
              go={go}
              mode={mode}
              setMode={view}
              points={points}
              setPoints={updateCrop}
              rect={margin || native}
              internal={margin}
              busy={busy}
            />
            {(right || points) && (
              <aside
                className={points ? "adjust cropping" : "adjust"}
                aria-label={points ? tr("Crop review") : tr("Page adjustments")}
              >
                {points ? (
                  <>
                    <h3>
                      {margin
                        ? "Trim margins"
                        : native
                          ? "PDF crop"
                          : "Crop & perspective"}
                    </h3>
                    <p>
                      {tr(
                        "Drag the handles or focus one and use the arrow keys.",
                      )}
                    </p>
                    {native && (
                      <p>{tr("CropBox hides content and cannot redact it.")}</p>
                    )}
                    {!!page.result?.review_required && (
                      <p className="notice">
                        {tr("Boundary uncertain. Check each corner.")}
                      </p>
                    )}
                    {!native &&
                      !margin &&
                      page.result?.boundaries?.map((b, i) => (
                        <button
                          className="outline"
                          key={i}
                          onClick={() => updateCrop(b.points)}
                        >
                          {tr("Boundary") + " "}
                          {i + 1} · {Math.round(b.score * 100)}
                          {tr("% score")}
                        </button>
                      ))}
                    {doc.local_crop_review &&
                      !native &&
                      !margin &&
                      page.info.kind === "image" &&
                      !!page.result?.boundaries?.length && (
                        <>
                          <button
                            className="outline"
                            onClick={() => {
                              if (reviewing) {
                                stopReview();
                                setVisionStatus(
                                  tr(
                                    "Review cancelled. Your current crop is unchanged.",
                                  ),
                                );
                              } else void suggestCrop();
                            }}
                          >
                            <Sparkles />
                            {reviewing
                              ? tr("Cancel review")
                              : tr("Compare outlines with local model")}
                          </button>
                          <p role="status">{visionStatus}</p>
                          {previousCrop.current && (
                            <button
                              className="outline"
                              onClick={() => updateCrop(previousCrop.current)}
                            >
                              {tr("Keep previous outline")}
                            </button>
                          )}
                        </>
                      )}
                    <button
                      onClick={() => updateCrop(full)}
                      className="outline"
                    >
                      {tr("Full image")}
                    </button>
                    <button
                      onClick={() => {
                        edit({
                          ...draft,
                          corners: null,
                          automatic: false,
                          enhancement: {
                            ...draft.enhancement,
                            relative_trim: null,
                          },
                        });
                        cancel();
                      }}
                    >
                      {tr("Reset crop")}
                    </button>
                    <footer>
                      <button onClick={cancel}>{tr("Cancel")}</button>
                      <button className="primary" onClick={apply}>
                        {tr("Apply crop")}
                      </button>
                    </footer>
                  </>
                ) : (
                  <>
                    <Controls
                      page={page}
                      settings={draft}
                      set={edit}
                      manual={() => openCrop(!native)}
                      apply={(all) => {
                        if (!busy) void batch(all);
                      }}
                      busy={busy}
                      selected={selected.length}
                      reset={() => edit(defaults)}
                    />
                    <details>
                      <summary>{tr("Process saved settings")}</summary>
                      {["Current page", "Selected pages", "All pages"].map(
                        (name, i) => (
                          <button
                            className="outline"
                            key={name}
                            disabled={busy || (i === 1 && !selected.length)}
                            onClick={() =>
                              void action(async () => {
                                await poll(
                                  await api<Job>(base + "/process", "POST", {
                                    revision: doc.revision,
                                    ids:
                                      i === 0
                                        ? [page.id]
                                        : i === 1
                                          ? selected
                                          : null,
                                  }),
                                  setJob,
                                );
                              })
                            }
                          >
                            {name}
                          </button>
                        ),
                      )}
                    </details>
                  </>
                )}
              </aside>
            )}
          </div>
          {active &&
            job.kind === "process" &&
            (job.total > 1 || (busy && saved)) && <Progress job={job} />}
          {reading && (
            <Recognition
              settings={ocr}
              set={setOcr}
              doc={doc}
              page={page}
              selected={selected}
              close={() => read(false)}
              go={(key) => go(doc.pages.findIndex((p) => p.id === key))}
            />
          )}
          {exporting && (
            <ExportDialog
              project={doc}
              selected={selected}
              prefs={{ ...prefs, recognition: ocr }}
              close={() => showExport(false)}
            />
          )}
        </>
      )}
    </main>
  );
}
