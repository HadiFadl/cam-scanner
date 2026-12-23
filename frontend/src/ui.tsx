import { useEffect, useRef, type ReactNode } from "react";
import { X, ScanLine, LoaderCircle, AlertCircle } from "lucide-react";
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
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Progress({ job }: { job: Job | null }) {
  if (!job || !["queued", "running"].includes(job.state)) return null;
  return (
    <div role="status" className="progress">
      <LoaderCircle className="spin" />
      <span>
        {job.kind} · {job.state} · {job.progress}/{job.total}
      </span>
      <progress value={job.progress} max={job.total} />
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
