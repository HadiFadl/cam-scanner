import { tr } from "../../ui/i18n";
import { useState, useEffect } from "react";
import { api, base, poll, type Job, type Project, type Page } from "./api";
import { Modal, ErrorBox, Progress, Choice, Toggle } from "./ui";
import { Languages, Copy, Download, Search, ScanText } from "lucide-react";
export type OCR = {
  languages: string;
  psm: number;
  dpi: number;
  preprocess: string;
  orientation: boolean;
  photos: boolean;
};
export const initial: OCR = {
  languages: "eng",
  psm: 3,
  dpi: 300,
  preprocess: "gray",
  orientation: false,
  photos: false,
};
type Provider = {
  available: boolean;
  languages: string[];
  version: string;
  error?: string;
};
type Word = { text: string; confidence: number; box: number[] };
type Result = {
  raw: string;
  words: Word[];
  status: string;
  size: number[];
  key: string;
  confidence: number | null;
  warnings: string[];
  settings: OCR;
  low: number;
  cached: boolean;
  ms: number;
  orientation?: Record<string, string>;
};
const labels: Record<string, string> = {
  eng: "English",
  ara: "Arabic",
  fra: "French",
};
export function Options({
  value: v,
  set,
}: {
  value: OCR;
  set: (next: OCR) => void;
}) {
  const [provider, load] = useState<Provider>();
  useEffect(() => {
    api<Provider>("/ocr/status")
      .then(load)
      .catch(() =>
        load({
          available: false,
          version: "",
          languages: [],
          error: "Cannot check local provider.",
        }),
      );
  }, []);
  const selected = v.languages.split("+");
  return (
    <div className="ocrOptions">
      <small>
        <Languages />{" "}
        {provider?.version || provider?.error || "Checking Tesseract…"}
      </small>
      <div
        className="languageRow"
        role="group"
        aria-label={tr("Recognition languages")}
      >
        {Array.from(
          new Set([
            ...Object.keys(labels),
            ...(provider?.languages || []),
            ...selected,
          ]),
        )
          .filter((k) => k !== "osd")
          .map((k) => {
            const missing = provider && !provider.languages.includes(k),
              on = selected.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                disabled={!!missing && !on}
                onClick={() => {
                  const next = on
                    ? selected.filter((l) => l !== k)
                    : [...selected, k];
                  if (next.length && next.length <= 5)
                    set({ ...v, languages: next.join("+") });
                }}
              >
                {tr(labels[k] || k)}
                {missing ? " " + tr("· missing") : ""}
              </button>
            );
          })}
      </div>
      <Choice
        label={tr("Text layout")}
        choices={{
          3: "Automatic / columns",
          4: "Single column",
          6: "Text block / receipt",
          7: "Single line",
          11: "Sparse text",
          12: "Sparse + orientation",
        }}
        value={String(v.psm)}
        onChange={(x) => set({ ...v, psm: +x })}
      />
      <details>
        <summary>{tr("Recognition settings")}</summary>
        <Choice
          label={tr("OCR resolution")}
          value={String(v.dpi)}
          choices={{
            150: "150 DPI",
            300: "300 DPI",
            400: "400 DPI",
            600: "600 DPI",
          }}
          onChange={(x) => set({ ...v, dpi: +x })}
        />
        <Choice
          label={tr("Prepare text")}
          value={v.preprocess}
          choices={{
            gray: "Grayscale",
            contrast: "Contrast",
            denoise: "Reduce noise",
            original: "As exported",
          }}
          onChange={(x) => set({ ...v, preprocess: x })}
        />
        <Toggle
          label={tr("Check orientation and script")}
          value={v.orientation}
          onChange={(orientation) => set({ ...v, orientation })}
        />
        <Toggle
          label={tr("Include photos")}
          value={v.photos}
          onChange={(photos) => set({ ...v, photos })}
        />
      </details>
    </div>
  );
}
type Hit = {
  name: string;
  doc: string;
  page: string;
  pos: number;
  snippet: string;
  is_indexed: boolean;
};
export function Finder({
  doc,
  go,
}: {
  doc?: string;
  go?: (id: string) => void;
}) {
  const [q, query] = useState(""),
    [hits, show] = useState<Hit[]>([]),
    [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      if (q.trim())
        api<Hit[]>(
          "/search?q=" + encodeURIComponent(q) + (doc ? "&doc=" + doc : ""),
        )
          .then((r) => {
            if (live) {
              show(r);
              fail(r.length ? "" : "No matches in titles or indexed pages.");
            }
          })
          .catch(() => {
            if (live) fail("Search unavailable");
          });
    }, 210);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, doc]);
  return (
    <section className="finder">
      <label>
        <Search />
        <input
          aria-label={tr("Search text")}
          type="search"
          value={q}
          placeholder={tr(
            doc
              ? "Find text in this document"
              : "Search titles and recognized text",
          )}
          onChange={(e) => {
            fail("Searching…");
            show([]);
            query(e.target.value);
          }}
        />
      </label>
      {q && <small role="status">{tr(error)}</small>}
      {hits.map((h) => (
        <a
          key={h.doc + h.page}
          href={"#/document/" + h.doc + (h.page ? "?page=" + h.page : "")}
          onClick={(e) => {
            if (go) {
              e.preventDefault();
              go(h.page);
            }
          }}
        >
          <strong>
            <bdi>{h.name}</bdi> ·{" "}
            {h.page ? tr("Page {number}", { number: h.pos + 1 }) : tr("Empty")}{" "}
            {!h.is_indexed && " · " + tr("Unindexed")}
          </strong>
          <span dir="auto">
            {h.snippet
              ?.split(/【|】/)
              .map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s))}
          </span>
        </a>
      ))}
    </section>
  );
}
export function Recognition({
  doc,
  page,
  selected,
  close,
  settings,
  set,
  go,
}: {
  doc: Project;
  page: Page;
  selected: string[];
  close: () => void;
  settings: OCR;
  set: (v: OCR) => void;
  go: (id: string) => void;
}) {
  const [result, show] = useState<Result>(),
    [job, track] = useState<Job | null>(null),
    [error, fail] = useState(""),
    [scope, choose] = useState("page"),
    [low, filter] = useState(false),
    [active, select] = useState(-1),
    [zoom, scale] = useState(1),
    [busy, work] = useState(false),
    [copied, copy] = useState(false);
  const endpoint = "/pages/" + page.id + "/ocr",
    path = "/documents/" + doc.id;
  const ids = scope === "page" ? [page.id] : scope === "some" ? selected : null;
  useEffect(() => {
    let live = true;
    api<Result>(endpoint)
      .then((r) => {
        if (live) show(r);
      })
      .catch((e) => fail(e.message));
    return () => {
      live = false;
    };
  }, [endpoint]);
  async function start(retry = false) {
    work(true);
    fail("");
    select(-1);
    copy(false);
    try {
      await poll(
        retry && job
          ? await api<Job>("/jobs/" + job.id + "/retry", "POST")
          : await api<Job>(path + "/ocr", "POST", {
              ids,
              revision: doc.revision,
              ocr: settings,
            }),
        track,
        300,
      );
      show(await api<Result>(endpoint));
    } catch (e) {
      fail(String(e));
    } finally {
      work(false);
    }
  }
  async function save(format: string) {
    try {
      const r = await fetch(base + path + "/text/export", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-SmartScan": "1" },
        body: JSON.stringify({ format, ids }),
      });
      if (!r.ok) throw Error((await r.json()).message);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = "text." + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      fail(String(e));
    }
  }
  const words = result?.words || [];
  function focus(i: number) {
    select(i);
    document
      .getElementById("region-" + i)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    document.getElementById("token-" + i)?.scrollIntoView({ block: "nearest" });
  }
  return (
    <Modal
      title={tr("Text recognition · Page {number}", { number: page.pos + 1 })}
      close={close}
      busy={busy}
    >
      <div className="readGrid">
        <section>
          <div className="row">
            <strong>{tr("Document view")}</strong>
            <button onClick={() => scale(zoom === 1 ? 2 : 1)}>
              {zoom === 1 ? tr("Zoom in") : tr("Fit page")}
            </button>
          </div>
          <div className="readCanvas" dir="ltr">
            <div style={{ width: zoom * 100 + "%" }}>
              <img
                alt={tr("Recognition source")}
                src={
                  words.length
                    ? base + endpoint + "/image?key=" + result!.key
                    : base +
                      "/pages/" +
                      page.id +
                      "/" +
                      (page.result ? "preview" : "original")
                }
              />
              {words.map(({ text, box: [x, y, r, b], confidence }, i) => {
                const [w, h] = result!.size;
                return (
                  <button
                    key={i}
                    id={"region-" + i}
                    className={
                      "region " +
                      (confidence < 65 ? "uncertain " : "") +
                      (active === i ? "focused" : "")
                    }
                    aria-label={tr("{text} · Confidence {score}%", {
                      text,
                      score: confidence,
                    })}
                    onClick={() => focus(i)}
                    style={{
                      left: (x / w) * 100 + "%",
                      top: (y / h) * 100 + "%",
                      width: ((r - x) / w) * 100 + "%",
                      height: ((b - y) / h) * 100 + "%",
                    }}
                  />
                );
              })}
            </div>
          </div>
          <Finder
            doc={doc.id}
            go={(id) => {
              if (!busy) {
                close();
                go(id);
              }
            }}
          />
        </section>
        <section>
          <fieldset disabled={busy} className="recognition-setup">
            <legend>{tr("Recognition setup")}</legend>
            <Options value={settings} set={set} />
            <Choice
              label={tr("Pages")}
              choices={{
                page: "Current page",
                ...(selected.length
                  ? { some: "Selected (" + selected.length + ")" }
                  : {}),
                all: "All pages",
              }}
              value={scope}
              onChange={choose}
            />
            <button className="primary recognize" onClick={() => start()}>
              <ScanText />
              {tr("Recognize text")}
            </button>
          </fieldset>
          <Progress job={job} label={tr("Recognizing text")} />
          <ErrorBox
            message={error}
            clear={() => fail("")}
            retry={job?.state === "failed" ? () => start(true) : undefined}
          />
          {result && result.status !== "unindexed" ? (
            <>
              <div className="row">
                <h3>{tr("Recognized text")}</h3>
                <button
                  aria-label={tr("Copy text")}
                  onClick={() =>
                    navigator.clipboard
                      .writeText(result.raw)
                      .then(() => copy(true))
                      .catch(() => fail("Select the text to copy manually."))
                  }
                >
                  <Copy />
                  {tr(copied ? "Copied" : "Copy")}
                </button>
              </div>
              <div
                className="transcript"
                dir="auto"
                tabIndex={0}
                aria-label={tr("Recognized text")}
              >
                {result.raw || tr("No text extracted.")}
              </div>
              <small>
                {tr(result.status)} ·{" "}
                {result.settings.languages
                  .split("+")
                  .map((language) => tr(labels[language] ?? language))
                  .join(" + ")}{" "}
                · {result.cached ? "Cached" : Math.round(result.ms) + " ms"}{" "}
                {result.confidence != null &&
                  " · " + result.confidence + "% mean confidence"}
              </small>
              {result.warnings.map((w) => (
                <p className="notice" key={w}>
                  {w}
                </p>
              ))}
              {words.length > 0 && (
                <>
                  <Toggle
                    label={"Only low confidence (" + result.low + ")"}
                    value={low}
                    onChange={filter}
                  />
                  <div className="tokens">
                    {words.map((word, i) =>
                      low && word.confidence >= 65 ? null : (
                        <button
                          key={i}
                          id={"token-" + i}
                          onClick={() => focus(i)}
                          aria-pressed={active === i}
                        >
                          <bdi>{word.text}</bdi>{" "}
                          {word.confidence < 65 ? "⚠ " : ""}
                          {Math.round(word.confidence)}%
                        </button>
                      ),
                    )}
                  </div>
                </>
              )}
              <details>
                <summary>{tr("Recognition details")}</summary>
                <pre>
                  {JSON.stringify(
                    {
                      size: result.size,
                      orientation: result.orientation,
                      settings: result.settings,
                    },
                    null,
                    2,
                  )}
                </pre>
              </details>
              <button
                disabled={busy}
                onClick={() =>
                  api<Result>(endpoint, "DELETE")
                    .then(() => show(undefined))
                    .catch((e) => fail(e.message))
                }
              >
                {tr("Remove indexed text")}
              </button>
            </>
          ) : (
            <p>
              {tr(
                "Run recognition to index this page. Existing PDF text is read directly.",
              )}
            </p>
          )}
          <div className="languageRow">
            {["txt", "json", "tsv"].map((k) => (
              <button key={k} disabled={busy} onClick={() => save(k)}>
                <Download />
                {k.toUpperCase()}
              </button>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}
