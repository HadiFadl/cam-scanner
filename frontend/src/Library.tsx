import { displayDate, locales, parseLocale, tr } from "../../ui/i18n";
import { Finder, Options, initial } from "./Recognition";
import { useEffect, useState } from "react";
import {
  UploadCloud,
  Search,
  ArrowDownWideNarrow,
  Pencil,
  Trash2,
  FolderOpen,
  Plus,
  Files,
  HardDrive,
} from "lucide-react";
import {
  api,
  base,
  type Card,
  type Prefs,
  profiles,
  presets,
  bytes,
} from "./api";
import { Choice, ErrorBox, Modal, Toggle } from "./ui";

export function Library({
  refresh,
  choose,
  create,
  fail,
}: {
  refresh: number;
  choose: () => void;
  create: () => void;
  fail: (s: string) => void;
}) {
  const [items, set] = useState<Card[] | null>(null),
    [query, search] = useState(""),
    [sort, order] = useState("recent"),
    [offset, move] = useState(0),
    [version, update] = useState(0);
  useEffect(() => {
    let live = true;
    api<Card[]>(
      "/documents?limit=24&offset=" +
        offset +
        "&sort=" +
        sort +
        "&q=" +
        encodeURIComponent(query),
    )
      .then((rows) => {
        if (live) set(rows);
      })
      .catch((e) => {
        if (live) {
          fail(e.message);
          set([]);
        }
      });
    return () => {
      live = false;
    };
  }, [refresh, query, sort, version, offset, fail]);
  const [action, selectAction] = useState<{
    item: Card;
    delete: boolean;
  } | null>(null);
  const [draft, rename] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function openAction(item: Card, remove = false) {
    rename(item.name);
    setError("");
    selectAction({ item, delete: remove });
  }
  async function change() {
    if (!action || busy || (!action.delete && !draft.trim())) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/documents/" + action.item.id,
        action.delete ? "DELETE" : "PATCH",
        action.delete ? undefined : { name: draft.trim() },
      );
      selectAction(null);
      update((v) => v + 1);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const closeAction = () => selectAction(null);
  return (
    <>
      <main id="main-content" tabIndex={-1} className="library">
        <div className="row heading">
          <div>
            <h1>{tr("Document library")}</h1>
            <p>{tr("Scan, enhance and organize your documents.")}</p>
          </div>
          <button className="outline" onClick={create}>
            <Plus />
            {tr("New document")}
          </button>
        </div>
        <Finder />
        <section className="drop" aria-label={tr("Import files")}>
          <div className="import-intro">
            <UploadCloud aria-hidden="true" />
            <div>
              <h2>{tr("Start a new scan")}</h2>
              <p>{tr("Drop files here to import.")}</p>
              <small>{tr("JPEG, PNG or PDF · 50 MB per file")}</small>
            </div>
          </div>
          <button onClick={choose} className="primary">
            <Files aria-hidden="true" />
            {tr("Import files")}
          </button>
        </section>
        <section>
          <div className="row recent">
            <h2>{tr("Recent documents")}</h2>
            <span className="grow" />
            <label className="search">
              <Search />
              <input
                type="search"
                aria-label={tr("Search documents")}
                placeholder={tr("Search documents")}
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  move(0);
                }}
              />
            </label>
            <label className="sort">
              <ArrowDownWideNarrow />
              <select
                aria-label={tr("Sort documents")}
                value={sort}
                onChange={(e) => {
                  order(e.target.value);
                  move(0);
                }}
              >
                <option value="recent">{tr("Last modified")}</option>
                <option value="name">{tr("Name")}</option>
              </select>
            </label>
          </div>
          {!items ? (
            <div role="status">{tr("Loading library…")}</div>
          ) : !items.length ? (
            <div className="empty">
              <span>
                <FolderOpen />
              </span>
              <h3>
                {query ? tr("No matching documents") : tr("No documents yet")}
              </h3>
              <p>
                {query
                  ? tr("Try another search.")
                  : tr("Import a file to start your first scan.")}
              </p>
            </div>
          ) : (
            <div className="cards">
              {items.map((item) => (
                <article key={item.id}>
                  <a href={"#/document/" + item.id}>
                    <div className="thumb">
                      {item.thumbnail ? (
                        <img
                          alt=""
                          loading="lazy"
                          src={base + "/pages/" + item.thumbnail + "/thumbnail"}
                        />
                      ) : (
                        <Files />
                      )}
                      <span>
                        {item.count} {tr("page")}
                        {item.count === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="caption">
                      <strong>
                        <bdi>{item.name}</bdi>
                      </strong>
                      <div className="card-meta">
                        <small>
                          {item.indexed_count
                            ? item.indexed_count + " indexed"
                            : "Unindexed"}
                        </small>
                        <small>{displayDate(item.modified * 1000)}</small>
                      </div>
                    </div>
                  </a>
                  <footer>
                    <button
                      aria-label={tr("Rename {name}", { name: item.name })}
                      onClick={() => openAction(item)}
                    >
                      <Pencil />
                    </button>
                    <button
                      aria-label={tr("Delete {name}", { name: item.name })}
                      onClick={() => openAction(item, true)}
                    >
                      <Trash2 />
                    </button>
                  </footer>
                </article>
              ))}
            </div>
          )}
          <div className="row">
            {offset > 0 && (
              <button onClick={() => move(offset - 24)}>
                {tr("Previous")}
              </button>
            )}
            {items?.length === 24 && (
              <button onClick={() => move(offset + 24)}>{tr("Next")}</button>
            )}
          </div>
        </section>
      </main>
      {action && (
        <Modal
          title={action.delete ? tr("Delete document?") : tr("Rename document")}
          close={closeAction}
          busy={busy}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void change();
            }}
          >
            {action.delete ? (
              <p>
                {tr("Permanently delete “{name}” and all its files?", {
                  name: action.item.name,
                })}
              </p>
            ) : (
              <label className="control">
                {tr("Document name")}
                <input
                  value={draft}
                  onChange={(event) => rename(event.target.value)}
                  maxLength={120}
                  disabled={busy}
                  data-dialog-focus
                />
              </label>
            )}
            <ErrorBox message={error} clear={() => setError("")} />
            <footer className="dialog-actions">
              <button
                type="button"
                disabled={busy}
                data-dialog-focus={action.delete || undefined}
                onClick={closeAction}
              >
                {tr("Cancel")}
              </button>
              <button
                className={action.delete ? "danger" : "primary"}
                disabled={busy || (!action.delete && !draft.trim())}
              >
                {action.delete ? tr("Delete document") : tr("Save name")}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Preferences({
  values,
  save,
  fail,
}: {
  values: Prefs;
  save: (values: Prefs) => void;
  fail: (s: string) => void;
}) {
  const [v, set] = useState(values),
    [size, space] = useState("");
  function load() {
    api<{ bytes: number; limit: number }>("/settings")
      .then((r) => space(bytes(r.bytes) + " of " + bytes(r.limit)))
      .catch((e) => fail(e.message));
  }
  useEffect(load, [fail]);
  return (
    <main id="main-content" tabIndex={-1} className="settings">
      <h1>{tr("Settings")}</h1>
      <section className="box">
        <h2>{tr("Recognition defaults")}</h2>
        <Options
          value={v.recognition || initial}
          set={(recognition) => set({ ...v, recognition })}
        />
        <h2>{tr("Workspace")}</h2>
        <label className="control">
          {tr("Interface language")}
          <select
            value={v.locale ?? "en"}
            onChange={(e) => set({ ...v, locale: parseLocale(e.target.value) })}
          >
            {Object.entries(locales).map(([code, label]) => (
              <option key={code} value={code} lang={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Toggle
          label={tr("Dark theme")}
          value={v.theme === "dark"}
          onChange={(b) => set({ ...v, theme: b ? "dark" : "light" })}
        />
        <Choice
          label={tr("Default enhancement")}
          choices={presets}
          value={v.preset}
          onChange={(preset) => set({ ...v, preset })}
        />
        <Choice
          label={tr("Export profile")}
          choices={profiles}
          value={v.profile}
          onChange={(profile) => set({ ...v, profile })}
        />
        <Choice
          label={tr("Export DPI")}
          value={String(v.dpi || "")}
          choices={{
            "": "From profile",
            150: "150",
            200: "200",
            300: "300",
            400: "400",
            600: "600",
          }}
          onChange={(n) => set({ ...v, dpi: Number(n) || null })}
        />
        <Toggle
          label={tr("Auto Scan on import (edges and deskew)")}
          value={v.automatic}
          onChange={(automatic) => set({ ...v, automatic })}
        />
        <Toggle
          label={tr("Crop visible page edges")}
          value={v.allow_clipped_crop ?? false}
          onChange={(allow_clipped_crop) => set({ ...v, allow_clipped_crop })}
        />
        <p>
          Allow Auto Scan to use a clear visible outline when a corner is
          outside the frame. The original is kept.
        </p>
        <Toggle
          label={tr("Trim whitespace on import")}
          value={v.trim}
          onChange={(trim) => set({ ...v, trim })}
        />
        <Choice
          label={tr("Preview resolution")}
          choices={{ 800: "800 px", 1200: "1200 px", 1600: "1600 px" }}
          value={String(v.edge)}
          onChange={(n) => set({ ...v, edge: Number(n) })}
        />
        <Choice
          label={tr("Workers (after restart)")}
          choices={{ 1: "1", 2: "2", 3: "3", 4: "4" }}
          value={String(v.concurrency)}
          onChange={(n) => set({ ...v, concurrency: Number(n) })}
        />
        <div className="row">
          <HardDrive />
          {size}
          <button
            className="outline"
            onClick={() =>
              api("/cleanup", "POST")
                .then(load)
                .catch((e) => fail(e.message))
            }
          >
            {tr("Clear unused previews")}
          </button>
        </div>
      </section>
      <div className="row">
        <button
          onClick={() =>
            set({
              theme: "light",
              preset: "auto",
              profile: "balanced",
              dpi: null,
              automatic: true,
              trim: false,
              concurrency: 2,
              edge: 1200,
            })
          }
        >
          {tr("Reset defaults")}
        </button>
        <button className="primary" onClick={() => save(v)}>
          {tr("Save settings")}
        </button>
      </div>
      <section className="box">
        <h2>{tr("Backup and diagnostics")}</h2>
        <p>
          {tr(
            "In the installed app, use SmartScan → Back up library or Restore library. Both actions close SmartScan. Finish processing and wait for Saved first.",
          )}
        </p>
        <p>
          {tr(
            "Use Help → Diagnostics and file verification to check the installation and export a local report.",
          )}
        </p>
      </section>
    </main>
  );
}
