import { tr } from "../../ui/i18n";
import { useRef, useState } from "react";
import { type Doc, download } from "./model";
import { exportPdf } from "./export";
import { Modal } from "./Modal";
import { flattensNative } from "./ExportDialog";
export function Batch({ docs }: { docs: Doc[] }) {
  const [warning, warn] = useState(false);
  const [status, say] = useState(""),
    stop = useRef(false);
  const [busy, set] = useState(false),
    [searchable, ocr] = useState(false);
  async function execute() {
    set(true);
    stop.current = false;
    const files: Record<string, Uint8Array> = {};
    let total = 0;
    const failed: number[] = [];
    try {
      const { zipSync } = await import("fflate");
      for (const [j, d] of docs.entries()) {
        if (stop.current) break;
        say("Processing " + (j + 1) + " of " + docs.length);
        try {
          const blob = await exportPdf(d.pages, searchable);
          if (total + blob.size > 100 * 1024 ** 2) throw Error();
          total += blob.size;
          files["document-" + (j + 1) + ".pdf"] = new Uint8Array(
            await blob.arrayBuffer(),
          );
        } catch {
          failed.push(j + 1);
        }
      }
      const n = Object.keys(files).length;
      if (n)
        download(
          new Blob([new Uint8Array(zipSync(files, { level: 0 }))]),
          "SmartScan.zip",
        );
      say(
        (stop.current ? "Stopped. " : "") +
          n +
          " exported." +
          (failed.length
            ? " Skipped positions " +
              failed.join(", ") +
              ". Check OCR, PDF features or 100 MB limit."
            : ""),
      );
    } catch {
      say("Could not create archive. Try fewer documents.");
    } finally {
      set(false);
    }
  }
  return (
    <section>
      <label>
        <input
          type="checkbox"
          disabled={busy}
          checked={searchable}
          onChange={(e) => ocr(e.target.checked)}
        />
        {tr("Searchable (requires OCR)")}
      </label>
      <button
        disabled={busy}
        onClick={() => {
          if (docs.some((d) => flattensNative(d.pages, searchable))) {
            warn(true);
            return;
          }
          void execute();
        }}
      >
        {tr("Export") + " "}
        {docs.length} {tr("selected as ZIP")}
      </button>
      {warning && (
        <Modal title={tr("Review batch export")} close={() => warn(false)}>
          <p>
            {tr(
              "Some PDFs will be flattened, losing text and vectors. Continue?",
            )}
          </p>
          <div className="dialog-actions">
            <button autoFocus onClick={() => warn(false)}>
              {tr("Cancel")}
            </button>
            <button
              className="primary"
              onClick={() => {
                warn(false);
                void execute();
              }}
            >
              {tr("Continue export")}
            </button>
          </div>
        </Modal>
      )}
      {busy && (
        <button onClick={() => (stop.current = true)}>
          {tr("Stop after document")}
        </button>
      )}
      <small role="status">{status}</small>
    </section>
  );
}
