import { useState } from "react";
import { Modal } from "./Modal";
import { type Doc, type Page } from "./model";

export type ExportFormat =
  "pdf" | "searchable" | "page" | "zip" | "png" | "jpeg" | "match";

const formats: { value: ExportFormat; label: string; description: string }[] = [
  { value: "pdf", label: "PDF", description: "All pages in one document" },
  {
    value: "searchable",
    label: "Searchable PDF",
    description: "All pages with a recognized text layer",
  },
  {
    value: "page",
    label: "Extract page",
    description: "Current page as a PDF",
  },
  {
    value: "zip",
    label: "Split ZIP",
    description: "One PDF per page in an archive",
  },
  {
    value: "png",
    label: "PNG",
    description: "Current page as a lossless image",
  },
  {
    value: "jpeg",
    label: "JPEG",
    description: "Current page as a compressed image",
  },
  {
    value: "match",
    label: "Match page 1 letterhead",
    description: "Align the current page to the first PDF page",
  },
];

export function flattensNative(pages: Page[], searchable = false) {
  return pages.some(
    (v) =>
      v.source.type === "application/pdf" &&
      (searchable || v.corners || v.skew || (v.mode && v.mode !== "Original")),
  );
}

export function ExportDialog({
  doc,
  pageIndex,
  close,
  execute,
  openRecognition,
}: {
  doc: Doc;
  pageIndex: number;
  close: () => void;
  execute: (format: ExportFormat) => void;
  openRecognition: () => void;
}) {
  const [format, choose] = useState<ExportFormat>("pdf");
  const [acknowledged, acknowledge] = useState(false);
  const missing = doc.pages.filter((p) => !p.ocr?.words.length).length;
  const needsOCR = format === "searchable" && missing > 0;
  const warning =
    format === "match"
      ? "Letterhead alignment creates a flattened PDF. Outer margins may be cropped. Review the copy before use."
      : format === "searchable" && flattensNative(doc.pages, true)
        ? "Searchable export flattens PDF pages, replacing existing text and vectors. Choose PDF to preserve native content where possible."
        : (format === "pdf" || format === "page" || format === "zip") &&
            flattensNative(
              format === "page" ? [doc.pages[pageIndex]] : doc.pages,
            )
          ? "Edited PDF pages become images and lose selectable text and vectors."
          : "";
  return (
    <Modal title="Export document" close={close}>
      <p className="export-context">
        {doc.name} · {doc.pages.length}{" "}
        {doc.pages.length === 1 ? "page" : "pages"} · Current page{" "}
        {pageIndex + 1}
      </p>
      <fieldset className="export-options">
        <legend>Choose a format</legend>
        {formats
          .filter(
            (f) =>
              f.value !== "match" ||
              (pageIndex > 0 && doc.pages[0].source.type === "application/pdf"),
          )
          .map((f) => (
            <label
              className={
                "export-option" + (format === f.value ? " selected" : "")
              }
              key={f.value}
            >
              <input
                type="radio"
                name="export-format"
                value={f.value}
                checked={format === f.value}
                onChange={() => {
                  choose(f.value);
                  acknowledge(false);
                }}
              />
              <span>
                <strong>{f.label}</strong>
                <small>{f.description}</small>
              </span>
            </label>
          ))}
      </fieldset>
      <p className="export-scope" role="status">
        {format === "page" ||
        format === "png" ||
        format === "jpeg" ||
        format === "match"
          ? "Output: current page"
          : doc.pages.length === 1
            ? "Output: 1 page"
            : "Output: all " + doc.pages.length + " pages"}
      </p>
      {needsOCR && (
        <div className="export-note" role="status">
          <p>
            {missing} {missing === 1 ? "page needs" : "pages need"} text
            recognition before searchable export.
          </p>
          <button onClick={openRecognition}>Go to text recognition</button>
        </div>
      )}
      {warning && (
        <div className="export-note" role="group" aria-label="Export warning">
          <p>{warning}</p>
          <label>
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => acknowledge(e.target.checked)}
            />{" "}
            I understand and want to continue
          </label>
        </div>
      )}
      <div className="dialog-actions">
        <button onClick={close}>Cancel</button>
        <button
          className="primary"
          disabled={needsOCR || (!!warning && !acknowledged)}
          onClick={() => execute(format)}
        >
          Download
        </button>
      </div>
    </Modal>
  );
}
