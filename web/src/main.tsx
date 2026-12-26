import { applyLocale, locales, parseLocale, tr } from "../../ui/i18n";
import { setTemporary } from "./model";
import { Editions } from "./Editions";
import { HowItWorks } from "./HowItWorks";
import { Offline } from "./Offline";
import { Workspace } from "./Workspace";
import { ConfirmDialog } from "./Modal";
import { Component, useState, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  ScanLine,
  Settings,
  Library,
  ShieldCheck,
  Monitor,
  ArrowRight,
  Star,
} from "lucide-react";
import "@fontsource-variable/inter";
import "./style.css";
import "../../ui/accessibility.css";
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main role="alert">
        {tr(
          "Unable to open SmartScan. Check browser storage permissions and reload.",
        )}
      </main>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const [temporary, toggle] = useState(false);
  const [discardSession, askDiscardSession] = useState(false);
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const change = () => setRoute(location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const [dark, theme] = useState(localStorage.smartscanTheme === "dark");
  const [lang, language] = useState(() => {
    const saved = parseLocale(localStorage.smartscanLanguage);
    applyLocale(saved);
    return saved;
  });
  useEffect(() => {
    localStorage.smartscanTheme = dark ? "dark" : "light";
    document.documentElement.dataset.theme = localStorage.smartscanTheme;
  }, [dark]);
  const title = tr("Library");
  const settings = tr("Settings");
  const inLibrary = !route || route === "#/" || route === "#/library";
  return (
    <>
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
      <header>
        <a href="#/library" className="brand">
          <span className="brand-mark" aria-hidden="true">
            <ScanLine />
          </span>
          SmartScan
        </a>
        <nav className="navlinks" aria-label={tr("Main navigation")}>
          <a href="#/library" aria-current={inLibrary ? "page" : undefined}>
            <Library size={18} />
            {title}
          </a>
          <a
            href="#/editions"
            aria-current={route === "#/editions" ? "page" : undefined}
          >
            {tr("Compare editions")}
          </a>
          <a
            href="#/how-it-works"
            aria-current={route === "#/how-it-works" ? "page" : undefined}
          >
            {tr("How it works")}
          </a>
          <a
            href="#/settings"
            aria-current={route === "#/settings" ? "page" : undefined}
          >
            <Settings size={18} />
            {settings}
          </a>
        </nav>
        <div className="github-corner">
          <a
            className="github-ribbon"
            href="https://github.com/HadiFadl/cam-scanner"
            dir="auto"
          >
            <Star size={14} aria-hidden="true" />
            {tr("Star on GitHub")}
          </a>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        {temporary && (
          <div className="row sessionBanner">
            <strong>{tr("Temporary session")}</strong>
            <span>
              {tr("Closing or reloading this tab discards its documents.")}
            </span>
            <button onClick={() => askDiscardSession(true)}>
              {tr("End session")}
            </button>
          </div>
        )}
        {discardSession && (
          <ConfirmDialog
            confirmation={{
              title: tr("End temporary session?"),
              message: tr(
                "Discard all temporary documents? Your saved library remains separate.",
              ),
              action: tr("Discard temporary documents"),
              proceed: () => {
                setTemporary(false);
                toggle(false);
                location.hash = "/library";
              },
            }}
            close={() => askDiscardSession(false)}
          />
        )}
        {route === "#/editions" ? (
          <Editions />
        ) : route === "#/how-it-works" ? (
          <HowItWorks />
        ) : route === "#/settings" ? (
          <>
            <h1>{settings}</h1>
            <Offline />
            <section>
              <label>
                <input
                  type="checkbox"
                  checked={temporary}
                  onChange={(e) => {
                    if (!e.target.checked) {
                      askDiscardSession(true);
                      return;
                    }
                    setTemporary(true);
                    toggle(true);
                  }}
                />{" "}
                {tr("Temporary session")}
              </label>
              <p>
                {tr(
                  "Keep new documents in this tab only. Existing saved documents stay separate.",
                )}
              </p>
            </section>
            <section>
              <label>
                {tr("Language")}{" "}
                <select
                  value={lang}
                  onChange={(e) => {
                    const next = parseLocale(e.target.value);
                    localStorage.smartscanLanguage = next;
                    applyLocale(next);
                    language(next);
                  }}
                >
                  {Object.entries(locales).map(([code, label]) => (
                    <option key={code} value={code} lang={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={dark}
                  onChange={() => theme(!dark)}
                />{" "}
                {tr("Dark mode")}
              </label>
            </section>
          </>
        ) : (!temporary && !window.indexedDB) ||
          !window.Worker ||
          !crypto.randomUUID ? (
          <p role="alert">
            {tr(
              "Use a modern browser with storage enabled over HTTPS or localhost.",
            )}
          </p>
        ) : (
          <>
            <Workspace
              key={String(temporary)}
              route={route}
              title={title}
              temporary={temporary}
            />
            {inLibrary && (
              <aside
                className="edition-notice"
                aria-label={tr("Desktop edition")}
              >
                <span className="edition-notice-icon">
                  <Monitor size={22} aria-hidden="true" />
                </span>
                <div>
                  <strong>
                    {tr("The desktop edition includes more features")}
                  </strong>
                  <p>
                    {tr(
                      "Get advanced batch processing and more PDF export controls.",
                    )}
                  </p>
                </div>
                <a href="#/editions">
                  {tr("Compare editions") + " "}
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
              </aside>
            )}
          </>
        )}
        <footer>
          <ShieldCheck size={17} />{" "}
          {tr(
            "Files stay in this browser. Keep your originals and back up before clearing site data.",
          )}
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <Boundary>
    <App />
  </Boundary>,
);
