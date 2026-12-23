import { Offline } from "./Offline";
import { Workspace } from "./Workspace";
import { Component, useState, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ScanLine, Settings, Library, ShieldCheck } from "lucide-react";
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
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const change = () => setRoute(location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const [dark, theme] = useState(localStorage.theme === "dark");
  const [lang, language] = useState(localStorage.language || "en");
  useEffect(() => {
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
    localStorage.language = lang;
    localStorage.theme = dark ? "dark" : "light";
    document.documentElement.dataset.theme = localStorage.theme;
  }, [dark, lang]);
  const ar = lang === "ar",
    fr = lang === "fr";
  const title = ar ? "المكتبة" : fr ? "Bibliothèque" : "Library",
    settings = ar ? "الإعدادات" : fr ? "Paramètres" : "Settings";
  return (
    <>
      <header>
        <a href="#/library" className="brand">
          <ScanLine />
          SmartScan
        </a>
        <nav>
          <a href="#/library">
            <Library size={18} />
            {title}
          </a>
          <a href="#/settings">
            <Settings size={18} />
            {settings}
          </a>
        </nav>
      </header>
      <main>
        {route === "#/settings" ? (
          <>
            <h1>{settings}</h1>
            <Offline />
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
        ) : !window.indexedDB || !window.Worker || !crypto.randomUUID ? (
          <p role="alert">
            Use a modern browser with storage enabled over HTTPS or localhost.
          </p>
        ) : (
          <Workspace route={route} title={title} />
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
