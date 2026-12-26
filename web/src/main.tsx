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
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main role="alert">
        Unable to open SmartScan. Check browser storage permissions and reload.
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
  const [lang, language] = useState(localStorage.smartscanLanguage || "en");
  useEffect(() => {
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
    localStorage.smartscanLanguage = lang;
    localStorage.smartscanTheme = dark ? "dark" : "light";
    document.documentElement.dataset.theme = localStorage.smartscanTheme;
  }, [dark, lang]);
  const ar = lang === "ar",
    fr = lang === "fr";
  const title = ar ? "المكتبة" : fr ? "Bibliothèque" : "Library",
    settings = ar ? "الإعدادات" : fr ? "Paramètres" : "Settings";
  const inLibrary = !route || route === "#/" || route === "#/library";
  return (
    <>
      <header>
        <a href="#/library" className="brand">
          <span className="brand-mark" aria-hidden="true">
            <ScanLine />
          </span>
          SmartScan
        </a>
        <nav className="navlinks" aria-label="Main navigation">
          <a href="#/library" aria-current={inLibrary ? "page" : undefined}>
            <Library size={18} />
            {title}
          </a>
          <a
            href="#/editions"
            aria-current={route === "#/editions" ? "page" : undefined}
          >
            Compare editions
          </a>
          <a
            href="#/how-it-works"
            aria-current={route === "#/how-it-works" ? "page" : undefined}
          >
            How it works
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
            lang="en"
            dir="ltr"
          >
            <Star size={14} aria-hidden="true" />
            Star on GitHub
          </a>
        </div>
      </header>
      <main>
        {temporary && (
          <div className="row sessionBanner">
            <strong>Temporary session</strong>
            <span>Closing or reloading this tab discards its documents.</span>
            <button onClick={() => askDiscardSession(true)}>End session</button>
          </div>
        )}
        {discardSession && (
          <ConfirmDialog
            confirmation={{
              title: "End temporary session?",
              message:
                "Discard all temporary documents? Your saved library remains separate.",
              action: "Discard temporary documents",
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
                Temporary session
              </label>
              <p>
                Keep new documents in this tab only. Existing saved documents
                stay separate.
              </p>
            </section>
            <section>
              <label>
                Language{" "}
                <select value={lang} onChange={(e) => language(e.target.value)}>
                  <option value="en">English</option>
                  <option value="fr">Français</option>
                  <option value="ar">العربية</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={dark}
                  onChange={() => theme(!dark)}
                />{" "}
                Dark mode
              </label>
            </section>
          </>
        ) : (!temporary && !window.indexedDB) ||
          !window.Worker ||
          !crypto.randomUUID ? (
          <p role="alert">
            Use a modern browser with storage enabled over HTTPS or localhost.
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
              <aside className="edition-notice" aria-label="Desktop edition">
                <span className="edition-notice-icon">
                  <Monitor size={22} aria-hidden="true" />
                </span>
                <div>
                  <strong>The desktop edition includes more features</strong>
                  <p>
                    Get advanced batch processing and more PDF export controls.
                  </p>
                </div>
                <a href="#/editions">
                  Compare editions <ArrowRight size={16} aria-hidden="true" />
                </a>
              </aside>
            )}
          </>
        )}
        <footer>
          <ShieldCheck size={17} /> Files stay in this browser. Keep your
          originals and back up before clearing site data.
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
