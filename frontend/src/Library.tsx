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
      <main className="library">
        <div className="row heading">
          <div>
            <h1>Document library</h1>
            <p>Scan, enhance and organize your documents.</p>
          </div>
          <button className="outline" onClick={create}>
            <Plus />
            New document
          </button>
        </div>
        <Finder />
        <section className="drop" aria-label="Import files">
          <div className="import-intro">
            <UploadCloud aria-hidden="true" />
            <div>
              <h2>Start a new scan</h2>
              <p>Drop files here to import.</p>
              <small>JPEG, PNG or PDF · 50 MB per file</small>
            </div>
          </div>
          <button onClick={choose} className="primary">
            <Files aria-hidden="true" />
            Import files
          </button>
        </section>
        <section>
          <div className="row recent">
            <h2>Recent documents</h2>
            <span className="grow" />
            <label className="search">
              <Search />
              <input
                type="search"
                aria-label="Search documents"
                placeholder="Search documents"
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
                aria-label="Sort documents"
                value={sort}
                onChange={(e) => {
                  order(e.target.value);
                  move(0);
                }}
              >
                <option value="recent">Last modified</option>
                <option value="name">Name</option>
              </select>
            </label>
          </div>
          {!items ? (
            <div role="status">Loading library…</div>
          ) : !items.length ? (
            <div className="empty">
              <span>
                <FolderOpen />
              </span>
              <h3>{query ? "No matching documents" : "No documents yet"}</h3>
              <p>
                {query
                  ? "Try another search."
                  : "Import a file to start your first scan."}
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
                        {item.count} page{item.count === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="caption">
                      <strong>{item.name}</strong>
                      <div className="card-meta">
                        <small>
                          {item.indexed_count
                            ? item.indexed_count + " indexed"
                            : "Unindexed"}
                        </small>
                        <small>
                          {new Date(item.modified * 1000).toLocaleString(
                            undefined,
                            { dateStyle: "medium", timeStyle: "short" },
                          )}
                        </small>
                      </div>
                    </div>
                  </a>
                  <footer>
                    <button
                      aria-label={"Rename " + item.name}
                      onClick={() => openAction(item)}
                    >
                      <Pencil />
                    </button>
                    <button
                      aria-label={"Delete " + item.name}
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
              <button onClick={() => move(offset - 24)}>Previous</button>
            )}
            {items?.length === 24 && (
              <button onClick={() => move(offset + 24)}>Next</button>
            )}
          </div>
        </section>
      </main>
      {action && (
        <Modal
          title={action.delete ? "Delete document?" : "Rename document"}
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
              <p>Permanently delete “{action.item.name}” and all its files?</p>
            ) : (
              <label className="control">
                Document name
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
                Cancel
              </button>
              <button
                className={action.delete ? "danger" : "primary"}
                disabled={busy || (!action.delete && !draft.trim())}
              >
                {action.delete ? "Delete document" : "Save name"}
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
    <main className="settings">
      <h1>Settings</h1>
      <section className="box">
        <h2>Recognition defaults</h2>
        <Options
          value={v.recognition || initial}
          set={(recognition) => set({ ...v, recognition })}
        />
        <h2>Workspace</h2>
        <Toggle
          label="Dark theme"
          value={v.theme === "dark"}
          onChange={(b) => set({ ...v, theme: b ? "dark" : "light" })}
        />
        <Choice
          label="Default enhancement"
          choices={presets}
          value={v.preset}
          onChange={(preset) => set({ ...v, preset })}
        />
        <Choice
          label="Export profile"
          choices={profiles}
          value={v.profile}
          onChange={(profile) => set({ ...v, profile })}
        />
        <Choice
          label="Export DPI"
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
          label="Auto Scan on import (edges and deskew)"
          value={v.automatic}
          onChange={(automatic) => set({ ...v, automatic })}
        />
        <Toggle
          label="Trim whitespace on import"
          value={v.trim}
          onChange={(trim) => set({ ...v, trim })}
        />
        <Choice
          label="Preview resolution"
          choices={{ 800: "800 px", 1200: "1200 px", 1600: "1600 px" }}
          value={String(v.edge)}
          onChange={(n) => set({ ...v, edge: Number(n) })}
        />
        <Choice
          label="Workers (after restart)"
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
            Clear unused previews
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
          Reset defaults
        </button>
        <button className="primary" onClick={() => save(v)}>
          Save settings
        </button>
      </div>
      <section className="box">
        <h2>Backup and diagnostics</h2>
        <p>
          In the installed app, use SmartScan → Back up library or Restore
          library. Both actions close SmartScan. Finish processing and wait for
          Saved first.
        </p>
        <p>
          Use Help → Diagnostics and file verification to check the installation
          and export a local report.
        </p>
      </section>
    </main>
  );
}
