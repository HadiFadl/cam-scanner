import { Finder, Options, initial } from "./Recognition";
import { useEffect, useState } from "react";
import {
  UploadCloud,
  Search,
  ArrowDownWideNarrow,
  Settings2,
  Pencil,
  Trash2,
  FolderOpen,
  ShieldCheck,
  Plus,
  ArrowLeft,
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
import { Brand, Choice, Toggle } from "./ui";

export function Library({
  name,
  refresh,
  choose,
  create,
  fail,
}: {
  name: string;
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
  async function change(item: Card, del = false) {
    const value = del
      ? confirm("Permanently delete “" + item.name + "” and all its files?")
      : prompt("Rename document", item.name)?.trim();
    if (value)
      try {
        await api(
          "/documents/" + item.id,
          del ? "DELETE" : "PATCH",
          del ? undefined : { name: value },
        );
        update((v) => v + 1);
      } catch (e) {
        fail(String(e));
      }
  }
  return (
    <>
      <nav>
        <div className="navinner">
          <Brand name={name} />
          <a className="navlink active" href="#/">
            <FolderOpen />
            Library
          </a>
          <a href="#/batches">Batches</a>
          <span className="grow" />
          <span className="private">
            <ShieldCheck />
            Local only
          </span>
          <a className="icon" href="#/settings" aria-label="Settings">
            <Settings2 />
          </a>
        </div>
      </nav>
      <main className="library">
        <div className="row heading">
          <div>
            <h1>Document library</h1>
            <p>Scan, enhance and organize your documents.</p>
          </div>
          <button className="primary" onClick={create}>
            <Plus />
            New document
          </button>
        </div>
        <Finder />
        <section className="drop" aria-label="Import files">
          <div className="art" aria-hidden="true">
            <div className="sheet back"></div>
            <div className="sheet front">
              <i />
              <b />
              <b />
              <b />
              <em>✓</em>
            </div>
            <div className="scanline" />
            <i className="brackets" />
          </div>
          <div>
            <h2>Drop files here to scan</h2>
            <p>
              PDF, JPG or PNG <span>·</span> Up to 50 MB per file
            </p>
          </div>
          <button onClick={choose} className="outline">
            <UploadCloud />
            Browse files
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
                  </a>
                  <footer>
                    <button
                      aria-label={"Rename " + item.name}
                      onClick={() => change(item)}
                    >
                      <Pencil />
                    </button>
                    <button
                      aria-label={"Delete " + item.name}
                      onClick={() => change(item, true)}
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
      <a href="#/">
        <ArrowLeft /> Library
      </a>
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
          label="Auto Crop visible page edges"
          value={v.allow_clipped_crop ?? false}
          onChange={(allow_clipped_crop) => set({ ...v, allow_clipped_crop })}
        />
        <p>
          Allow Auto Scan to use a clear visible outline when a corner is
          outside the frame. The original is kept.
        </p>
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
    </main>
  );
}
