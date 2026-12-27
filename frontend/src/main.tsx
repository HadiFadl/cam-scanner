import { applyLocale, tr } from "../../ui/i18n";
import { Guide } from "./Guide";
import { Batches } from "./Batches";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { UploadCloud, FileText, X } from "lucide-react";
import {
  api,
  upload,
  poll,
  type Job,
  type Prefs,
  type Project,
  bytes,
} from "./api";
import { Library, Preferences } from "./Library";
import { Editor } from "./Editor";
import { LibraryNav, Modal, Progress, ErrorBox } from "./ui";
import "@fontsource-variable/inter";
import "./style.css";
import "../../ui/accessibility.css";

class Boundary extends Component<{ children: ReactNode }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <main id="main-content" tabIndex={-1} className="settings">
        <h1>{tr("Unable to display this project")}</h1>
        <button
          onClick={() => {
            location.hash = "/";
            location.reload();
          }}
        >
          {tr("Return to library")}
        </button>
      </main>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const [hash, route] = useState(location.hash),
    [prefs, settings] = useState<Prefs>(),
    [name, brand] = useState("SmartScan"),
    [error, fail] = useState(""),
    [drag, setDrag] = useState(false),
    [files, list] = useState<File[] | null>(null),
    [version, refresh] = useState(0),
    [job, setJob] = useState<Job | null>(null),
    [busy, working] = useState(false),
    [progress, percent] = useState(0),
    [focus, show] = useState(""),
    [password, unlock] = useState(""),
    [title, rename] = useState(""),
    [notice, toast] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const id = hash.match(/^#\/document\/([a-f0-9]+)(?:\?|$)/)?.[1];
  const choose = () => picker.current?.click();
  function notify(msg: string) {
    toast(msg);
    window.setTimeout(() => toast(""), 2600);
  }
  function boot() {
    fail("");
    Promise.all([
      api<{ values: Prefs }>("/settings"),
      api<{ name: string }>("/ready"),
    ])
      .then(([s, r]) => {
        applyLocale(s.values.locale);
        settings(s.values);
        brand(r.name);
        document.title = r.name;
      })
      .catch(() =>
        fail("Can't reach the local server. Check that it is running."),
      );
  }
  useEffect(() => {
    boot();
    const handle = () => {
      route(location.hash);
      show("");
      fail("");
    };
    window.addEventListener("hashchange", handle);
    return () => window.removeEventListener("hashchange", handle);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = prefs?.theme;
  }, [prefs]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o" && !busy) {
        e.preventDefault();
        choose();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy]);
  function receive(input: File[]) {
    if (!input.length || busy) return;
    fail("");
    setJob(null);
    list(input);
    percent(0);
    unlock("");
    rename(input[0].name.replace(/\.[^.]+$/, "").slice(0, 120) || "New scan");
  }
  function close() {
    if (!busy) {
      list(null);
      unlock("");
      fail("");
      setJob(null);
    }
  }
  async function create() {
    return (
      await api<Project>("/documents", "POST", {
        name: title.trim() || "Untitled document",
      })
    ).id;
  }
  async function start() {
    if (!files || busy) return;
    if (
      files.some(
        (f) =>
          !["application/pdf", "image/jpeg", "image/png"].includes(f.type) ||
          f.size > 50 * 1024 ** 2,
      )
    ) {
      fail("Choose PDF, JPEG or PNG files up to 50 MB each.");
      return;
    }
    working(true);
    fail("");
    setJob(null);
    let key = id;
    try {
      key = key || (await create());
      const j = await poll(
        await upload(key, files, percent, password || undefined),
        setJob,
        300,
      );
      list(null);
      unlock("");
      setJob(null);
      if (id) show(j.output?.pages?.[0] || "");
      location.hash = "/document/" + key;
      refresh((v) => v + 1);
      notify("Pages imported");
    } catch (e) {
      fail(String(e));
      if (!id && key) await api("/documents/" + key, "DELETE").catch(() => {});
    } finally {
      working(false);
    }
  }
  const err = (
    <ErrorBox
      message={error}
      clear={() => fail("")}
      retry={!prefs ? boot : undefined}
    />
  );
  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDrag(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        receive(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        hidden
        type="file"
        aria-label={tr("Choose files")}
        multiple
        accept="image/png,image/jpeg,application/pdf"
        ref={picker}
        onChange={(e) => {
          receive(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        {tr("Skip to content")}
      </a>
      {prefs && !id && <LibraryNav name={name} route={hash} />}
      {!files && err}
      {!prefs ? (
        !error && <div role="status">{tr("Opening library…")}</div>
      ) : id ? (
        <Editor
          key={id}
          id={id}
          choose={choose}
          refresh={version}
          focus={
            focus ||
            new URLSearchParams(hash.split("?")[1]).get("page") ||
            undefined
          }
          prefs={prefs}
        />
      ) : hash === "#/batches" ? (
        <Batches />
      ) : hash === "#/help" ? (
        <Guide />
      ) : hash === "#/settings" ? (
        <Preferences
          values={prefs}
          fail={fail}
          save={(v) =>
            api<Prefs>("/settings", "PUT", v)
              .then((s) => {
                applyLocale(s.locale);
                settings(s);
                notify("Settings saved");
                location.hash = "/";
              })
              .catch((e) => fail(e.message))
          }
        />
      ) : (
        <Library
          refresh={version}
          choose={choose}
          create={() => {
            rename("");
            list([]);
          }}
          fail={fail}
        />
      )}
      {drag && (
        <div className="drag">
          <UploadCloud /> {tr("Drop to import")}
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {files && (
        <Modal title={id ? tr("Add pages") : tr("New document")} close={close}>
          {!id && (
            <label className="control">
              {tr("Document name")}
              <input
                value={title}
                placeholder={tr("Untitled document")}
                onChange={(e) => rename(e.target.value)}
                maxLength={120}
              />
            </label>
          )}
          {!files.length ? (
            <button className="dropSmall" onClick={choose}>
              <UploadCloud />
              {tr("Choose files or drop them here")}
            </button>
          ) : (
            files.map((f, i) => (
              <div className="row file" key={i}>
                <FileText />
                <strong>{f.name}</strong>
                <small>{bytes(f.size)}</small>
                <button
                  aria-label={tr("Remove file")}
                  disabled={busy}
                  onClick={() => list(files.filter((_, j) => i !== j))}
                >
                  <X />
                </button>
              </div>
            ))
          )}
          {error.toLowerCase().includes("password") && (
            <>
              <p>
                {tr(
                  "Opening an authorized PDF stores an unencrypted working copy and previews on this device.",
                )}
              </p>
              <label className="control">
                {tr("PDF password")}
                <input
                  type="password"
                  autoComplete="off"
                  value={password}
                  onChange={(e) => unlock(e.target.value)}
                />
              </label>
            </>
          )}
          {err}
          {busy && !job && <progress max={100} value={progress} />}
          <Progress job={job} />
          <footer>
            <button disabled={busy} onClick={close}>
              {tr("Cancel")}
            </button>
            {!files.length && !id ? (
              <button
                className="primary"
                onClick={() =>
                  create()
                    .then((key) => {
                      close();
                      location.hash = "/document/" + key;
                    })
                    .catch((e) => fail(e.message))
                }
              >
                {tr("Create empty")}
              </button>
            ) : (
              <button
                className="primary"
                disabled={busy || !files.length}
                onClick={start}
              >
                {busy ? tr("Importing…") : tr("Import files")}
              </button>
            )}
          </footer>
        </Modal>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <Boundary>
    <App />
  </Boundary>,
);
