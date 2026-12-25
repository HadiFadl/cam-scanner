import { Capture } from "./Capture";
import { scan } from "./scan";
import { Thumbnail } from "./Thumbnail";
import { scanIndices, sessionEpoch } from "./model";
import { Batch } from "./Batch";
import { recognize, normalize } from "./ocr";
import { encode, exportPdf } from "./export";
import { modes, type Mode } from "./tone";
import { Crop } from "./Crop";
import { download, backup, restore } from "./model";
import { useEffect, useRef, useState } from "react";
import { FilePlus2, Camera, UploadCloud } from "lucide-react";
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
function Preview({ page }: { page: Page }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    const node = ref.current!;
    node.textContent = "Rendering…";
    raster(page)
      .then((c) => {
        if (active) node.replaceChildren(c);
      })
      .catch((error) => {
        if (active)
          node.textContent = error?.message?.startsWith("Both PDF readers")
            ? error.message
            : "Cannot render this page.";
      });
    return () => {
      active = false;
    };
  }, [page]);
  return <div className="preview" ref={ref} />;
}
export function Workspace({ route, title }: { route: string; title: string }) {
  const [capturing, capture] = useState(false);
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
    if (navigator.storage?.estimate) {
      const { usage = 0, quota = 0 } = await navigator.storage.estimate();
      usageText(
        Math.ceil(usage / 1048576) +
          " MB used of " +
          Math.floor(quota / 1048576) +
          " MB on this origin" +
          (usage > quota * 0.8 ? " · Back up now, storage nearly full" : ""),
      );
    }
    set(await list());
  }
  useEffect(() => {
    void run(refresh).finally(() => ready(true));
  }, []);
  useEffect(() => {
    select(Math.max(0, Number.parseInt(route.split("/")[3]) || 0));
    undo([]);
    redo([]);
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
          status("Scanning page " + (n + 1) + " of " + pages.length + "…");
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
      location.hash = "/editor/" + next.id;
      select(doc?.pages.length ?? 0);
    });
  }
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
      <button className="primary" onClick={() => input.current?.click()}>
        <FilePlus2 size={18} />
        {doc ? "Add pages" : "Import files"}
      </button>
      {capturing && (
        <Capture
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
      <button onClick={() => capture(true)}>
        <Camera size={18} />
        Camera
      </button>
      <label>
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => enable(e.target.checked)}
        />{" "}
        Auto Enhance
      </label>
      <label title="Use a supported visible outline even if a corner reaches the frame">
        <input
          type="checkbox"
          checked={visible}
          onChange={(e) => allowVisible(e.target.checked)}
        />{" "}
        Crop visible page edges
      </label>
    </>
  );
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
  if (!initialized) return <p role="status">Opening library…</p>;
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
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        add(Array.from(e.dataTransfer.files));
      }}
    >
      {busy && <p role="status">{activity || "Working…"}</p>}
      {error && <p role="alert">{error}</p>}
      {doc && p ? (
        <>
          <div className="row">
            <h1>{doc.name}</h1>
            <button
              onClick={() => {
                const name = prompt("Document name", doc.name)?.trim();
                if (name)
                  void run(() => edit({ ...doc, name: name.slice(0, 180) }));
              }}
            >
              Rename
            </button>
            {upload}
          </div>
          <section>
            <button
              disabled={!past.length}
              onClick={() =>
                run(async () => {
                  await edit({ ...past.at(-1)!, updated: doc.updated }, false);
                  undo(past.slice(0, -1));
                  redo([...future, doc]);
                })
              }
            >
              Undo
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
              Redo
            </button>
            <button
              onClick={() =>
                change(
                  doc.pages.map((v) =>
                    v === p ? { ...p, rotation: (p.rotation + 90) % 360 } : v,
                  ),
                )
              }
            >
              Rotate
            </button>
            <button disabled={i === 0} onClick={() => move(i - 1)}>
              Move earlier
            </button>
            <button
              disabled={i === doc.pages.length - 1}
              onClick={() => move(i + 1)}
            >
              Move later
            </button>
            <button
              onClick={() => {
                const pages = [...doc.pages];
                pages.splice(i + 1, 0, { ...p, id: crypto.randomUUID() });
                change(pages, i + 1);
              }}
            >
              Duplicate
            </button>
            <button
              disabled={doc.pages.length === 1}
              onClick={() => {
                if (confirm("Remove this page?"))
                  change(
                    doc.pages.filter((v) => v !== p),
                    Math.max(i - 1, 0),
                  );
              }}
            >
              Remove page
            </button>
          </section>
          <div className="row pages">
            {doc.pages.map((v, j) => (
              <button
                key={v.id}
                aria-pressed={i === j}
                onClick={() => select(j)}
              >
                Page {j + 1}
              </button>
            ))}
          </div>
          <div className="row">
            <button
              onClick={() =>
                run(async () => {
                  const result = await scan(p, true, visible);
                  await edit({
                    ...doc,
                    pages: doc.pages.map((v) => (v === p ? result : v)),
                  });
                })
              }
            >
              Auto Enhance page
            </button>
            <span>
              {p.corners
                ? "Perspective corrected"
                : p.skew
                  ? "Straightened " + p.skew + "°"
                  : p.source.type === "application/pdf" && !p.mode
                    ? "Native PDF"
                    : "Full image · review edges"}
            </span>
            <label>
              Fine rotation
              <input
                aria-label="Fine rotation"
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
              Restore original
            </button>
          </div>
          <div className="actions">
            <aside>
              <label>
                Enhancement{" "}
                <select
                  value={p.mode ?? "Original"}
                  onChange={(e) =>
                    change(
                      doc.pages.map((v) =>
                        v === p ? { ...v, mode: e.target.value as Mode } : v,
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
                Review fine text and signatures before export. Black & White
                discards color.
              </p>
              <div className="row">
                {i > 0 && doc.pages[0].source.type === "application/pdf" && (
                  <button
                    onClick={() =>
                      run(async () => {
                        if (
                          !confirm(
                            "Export this page as a flattened PDF using page 1’s letterhead alignment and ink levels? Outer margins may be cropped. Review the copy before use.",
                          )
                        )
                          return;
                        const { matchLetterhead } = await import("./match");
                        download(
                          await matchLetterhead(doc.pages[0], p),
                          "matched-page.pdf",
                        );
                      })
                    }
                  >
                    Match page 1 letterhead
                  </button>
                )}
                {["Export PDF", "Extract page", "Split ZIP", "PNG", "JPEG"].map(
                  (action) => (
                    <button
                      key={action}
                      className={action === "Export PDF" ? "primary" : ""}
                      onClick={() =>
                        run(async () => {
                          const base = doc.name.replace(/\.[^.]+$/, "");
                          if (action === "PNG" || action === "JPEG") {
                            download(
                              await encode(
                                await raster(p, 4500),
                                "image/" + action.toLowerCase(),
                              ),
                              base + "-" + (i + 1) + "." + action.toLowerCase(),
                            );
                            return;
                          }
                          const chosen =
                            action === "Extract page" ? [p] : doc.pages;
                          if (
                            chosen.some(
                              (v) =>
                                v.source.type === "application/pdf" &&
                                (v.corners ||
                                  v.skew ||
                                  (v.mode && v.mode !== "Original")),
                            ) &&
                            !confirm(
                              "Edited PDF pages become images and lose selectable text and vectors. Continue?",
                            )
                          )
                            return;
                          if (action === "Split ZIP") {
                            const { zipSync } = await import("fflate");
                            const files: Record<string, Uint8Array> = {};
                            let total = 0;
                            for (const [index, v] of chosen.entries()) {
                              const blob = await exportPdf([v]);
                              total += blob.size;
                              if (total > 104857600)
                                throw Error(
                                  "ZIP too large. Export fewer pages.",
                                );
                              files[index + 1 + ".pdf"] = new Uint8Array(
                                await blob.arrayBuffer(),
                              );
                            }
                            download(
                              new Blob([
                                new Uint8Array(zipSync(files, { level: 0 })),
                              ]),
                              base + ".zip",
                            );
                          } else
                            download(
                              await exportPdf(chosen),
                              base +
                                (action === "Extract page"
                                  ? "-" + (i + 1)
                                  : "") +
                                ".pdf",
                            );
                        })
                      }
                    >
                      {action}
                    </button>
                  ),
                )}
              </div>
              <section>
                <label>
                  OCR language{" "}
                  <select
                    value={lang}
                    onChange={(e) => language(e.target.value)}
                  >
                    <option value="eng">English</option>
                    <option value="ara">العربية</option>
                    <option value="fra">Français</option>
                    <option value="eng+ara+fra">
                      English + العربية + Français
                    </option>
                  </select>
                </label>
                {["Recognize page", "Recognize all"].map((label, j) => (
                  <button
                    key={label}
                    onClick={() =>
                      run(async () => {
                        try {
                          const pages = [...doc.pages];
                          for (let k = 0; k < pages.length; k++) {
                            if (j === 0 && k !== i) continue;
                            progress(0);
                            const ocr = await recognize(
                              pages[k],
                              lang,
                              progress,
                            );
                            pages[k] = { ...pages[k], ocr };
                          }
                          await edit({ ...doc, pages });
                        } finally {
                          progress(null);
                        }
                      })
                    }
                  >
                    {label}
                  </button>
                ))}
                {percent !== null && <progress value={percent} max={100} />}
                {p.ocr && (
                  <>
                    <small>Confidence {p.ocr.confidence}%</small>
                    <textarea
                      dir="auto"
                      readOnly
                      aria-label="Recognized text"
                      value={p.ocr.text}
                    />
                    <button
                      onClick={() =>
                        download(new Blob([p.ocr!.text]), "text.txt")
                      }
                    >
                      Save TXT
                    </button>
                    <button
                      onClick={() =>
                        download(new Blob([JSON.stringify(p.ocr)]), "ocr.json")
                      }
                    >
                      Save JSON
                    </button>
                  </>
                )}
              </section>
              {doc.pages.every((v) => v.ocr?.words.length) && (
                <button
                  className="primary"
                  onClick={() =>
                    run(async () => {
                      if (
                        doc.pages.some(
                          (v) => v.source.type === "application/pdf",
                        ) &&
                        !confirm(
                          "Searchable export flattens PDF pages, replacing existing text and vectors. Use Export PDF to preserve native content. Continue?",
                        )
                      )
                        return;
                      download(
                        await exportPdf(doc.pages, true),
                        "searchable.pdf",
                      );
                    })
                  }
                >
                  Searchable PDF
                </button>
              )}
            </aside>
            <div className="review">
              <div className="row">
                <button
                  aria-pressed={!compare}
                  onClick={() => comparing(false)}
                >
                  Edited
                </button>
                <button aria-pressed={compare} onClick={() => comparing(true)}>
                  View original
                </button>
                {compare && <span>Preview only · export uses edits</span>}
              </div>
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
            </div>
          </div>
          <button
            onClick={() => download(backup(doc), doc.name + ".smartscan")}
          >
            Back up document
          </button>
        </>
      ) : (
        <>
          <h1>{title}</h1>
          <section className="drop">
            <UploadCloud size={38} />
            <h2>Drop documents here</h2>
            <span>JPEG, PNG, WebP or PDF · 50 MB per file</span>
            <div className="row">{upload}</div>
          </section>
          <div className="row">
            <h2>Documents · {items.length}</h2>
            <input
              type="search"
              placeholder="Find a document"
              aria-label="Search"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          {chosen.length > 0 && <Batch docs={chosen} />}
          {items
            .filter((d) =>
              normalize(
                [d.name, ...d.pages.map((p) => p.ocr?.text)].join(" "),
              ).includes(normalize(query)),
            )
            .map((d) => (
              <section className="item" key={d.id}>
                <Thumbnail page={d.pages[0]} />
                <input
                  type="checkbox"
                  aria-label={"Select " + d.name}
                  checked={selected.includes(d.id)}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...selected, d.id]
                        : selected.filter((id) => id !== d.id),
                    )
                  }
                />
                {normalize(query) &&
                  d.pages.map((v, j) =>
                    normalize(v.ocr?.text ?? "").includes(normalize(query)) ? (
                      <a key={v.id} href={"#/editor/" + d.id + "/" + j}>
                        Match on page {j + 1}
                      </a>
                    ) : null,
                  )}
                <a href={"#/editor/" + d.id}>{d.name}</a>
                <small>
                  {d.pages.length} pages ·{" "}
                  {new Date(d.updated).toLocaleDateString()}
                </small>
                <button
                  onClick={() => {
                    if (confirm("Delete this document permanently?"))
                      void run(async () => {
                        await save(d, true);
                        await refresh();
                      });
                  }}
                >
                  Delete
                </button>
              </section>
            ))}
          <details>
            <summary>Storage and restore</summary> <p>{usage}</p>
            <label>
              Restore backup as a new document{" "}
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
          </details>
          {items.length > 0 && (
            <button
              onClick={() => {
                if (
                  confirm(
                    "Permanently erase ALL SmartScan documents in this browser?",
                  )
                )
                  void run(async () => {
                    await clear();
                    await refresh();
                  });
              }}
            >
              Clear library
            </button>
          )}
        </>
      )}
    </fieldset>
  );
}
