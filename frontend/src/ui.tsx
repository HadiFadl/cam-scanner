import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  X,
  ScanLine,
  LoaderCircle,
  AlertCircle,
  FolderOpen,
  Layers,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { api, type Job } from "./api";
export function Brand({ name }: { name: string }) {
  return (
    <div className="brand">
      <span>
        <ScanLine size={24} />
      </span>
      {name}
    </div>
  );
}
export function LibraryNav({ name, route }: { name: string; route: string }) {
  return (
    <nav className="library-nav" aria-label="Main navigation">
      <div className="navinner">
        <Brand name={name} />
        <div className="navlinks">
          <a
            href="#/"
            aria-current={
              route !== "#/batches" && route !== "#/settings"
                ? "page"
                : undefined
            }
          >
            <FolderOpen aria-hidden="true" /> Library
          </a>
          <a
            href="#/batches"
            aria-current={route === "#/batches" ? "page" : undefined}
          >
            <Layers aria-hidden="true" /> Batches
          </a>
          <a
            href="#/settings"
            aria-current={route === "#/settings" ? "page" : undefined}
          >
            <Settings2 aria-hidden="true" /> Settings
          </a>
        </div>
        <span className="grow" />
        <span className="private">
          <ShieldCheck aria-hidden="true" /> Local only
        </span>
      </div>
    </nav>
  );
}
export function Modal({
  title,
  close,
  children,
  busy = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-dialog-focus]")?.focus();
    return () => {
      dialog.close();
      // React can remove the dialog before native focus restoration completes.
      queueMicrotask(() => {
        if (
          opener instanceof HTMLElement &&
          opener.isConnected &&
          document.activeElement === document.body &&
          !document.querySelector("dialog[open]")
        ) {
          opener.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      aria-labelledby={heading}
      aria-busy={busy || undefined}
    >
      <header>
        <h2 id={heading}>{title}</h2>
        <button aria-label="Close" onClick={close} disabled={busy}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Progress({ job, label }: { job: Job | null; label?: string }) {
  if (!job || !["queued", "running"].includes(job.state)) return null;
  return (
    <div role="status" className="progress">
      <LoaderCircle className="spin" />
      <span>
        {label ?? job.kind} · {job.state} · {job.progress}/{job.total}
      </span>
      <progress
        aria-label={label ?? job.kind}
        value={job.progress}
        max={job.total}
      />
      <button
        onClick={() =>
          void api("/jobs/" + job.id + "/cancel", "POST").catch(() =>
            alert("Unable to cancel"),
          )
        }
      >
        Cancel
      </button>
    </div>
  );
}
export function ErrorBox({
  message,
  clear,
  retry,
}: {
  message: string;
  clear: () => void;
  retry?: () => void;
}) {
  return message ? (
    <div role="alert" className="error">
      <AlertCircle />
      {message}
      {retry && <button onClick={retry}>Retry</button>}
      <button aria-label="Dismiss error" onClick={clear}>
        <X />
      </button>
    </div>
  ) : null;
}
export function Choice({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: Record<string, string>;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="control">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(choices).map(([k, v]) => (
          <option value={k} key={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="toggle">
      {label}
      <input
        type="checkbox"
        role="switch"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
