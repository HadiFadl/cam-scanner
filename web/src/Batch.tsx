import { useRef, useState } from "react";
import { type Doc, download } from "./model";
import { exportPdf } from "./export";
export function Batch({ docs }: { docs: Doc[] }) {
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
        Searchable (requires OCR)
      </label>
      <button
        disabled={busy}
        onClick={() => {
          if (
            docs.some((d) =>
              d.pages.some(
                (p) =>
                  p.source.type === "application/pdf" &&
                  (searchable ||
                    p.corners ||
                    p.skew ||
                    (p.mode && p.mode !== "Original")),
              ),
            ) &&
            !confirm(
              "Some PDFs will be flattened, losing text and vectors. Continue?",
            )
          )
            return;
          void execute();
        }}
      >
        Export {docs.length} selected as ZIP
      </button>
      {busy && (
        <button onClick={() => (stop.current = true)}>
          Stop after document
        </button>
      )}
      <small role="status">{status}</small>
    </section>
  );
}
