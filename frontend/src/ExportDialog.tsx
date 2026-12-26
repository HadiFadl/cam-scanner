import { tr } from "../../ui/i18n";
import { Options, initial } from "./Recognition";
import { useState } from "react";
import { Download, FileCheck2, AlertTriangle } from "lucide-react";
import {
  api,
  base,
  bytes,
  poll,
  profiles,
  type Job,
  type Project,
  type Prefs,
} from "./api";
import { Choice, Modal, Progress, ErrorBox, Toggle } from "./ui";

const formats = [
  {
    value: "pdf",
    label: "PDF",
    description: "Preserve eligible digital pages",
  },
  {
    value: "searchable",
    label: "Searchable PDF",
    description: "Add a text layer to eligible scans",
  },
  { value: "jpeg", label: "JPEG", description: "Compressed page images" },
  { value: "png", label: "PNG", description: "Lossless page images" },
  { value: "tiff", label: "TIFF", description: "TIFF page images" },
] as const;

export function ExportDialog({
  project,
  selected,
  close,
  prefs,
}: {
  project: Project;
  selected: string[];
  close: () => void;
  prefs: Prefs;
}) {
  const [name, setName] = useState(project.name),
    [includeText, bundle] = useState(false),
    [savedOcr, reuse] = useState(false),
    [recognition, setRecognition] = useState(prefs.recognition || initial),
    [choice, choose] = useState<(typeof formats)[number]["value"]>("pdf"),
    [profile, setProfile] = useState(prefs.profile),
    [dpi, resolution] = useState(prefs.dpi ? String(prefs.dpi) : ""),
    [quality, jpeg] = useState(""),
    [paper, size] = useState("original"),
    [orientation, rotate] = useState("auto"),
    [margin, pad] = useState(0),
    [color, colorize] = useState("auto"),
    [encoding, encode] = useState("auto"),
    [strip, privacy] = useState(true),
    [only, scope] = useState(false),
    [signed, sign] = useState(false),
    [ocr, loss] = useState(false),
    [features, allow] = useState(false),
    [job, setJob] = useState<Job | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [custom, setCustom] = useState([210, 297]);
  const searchable = choice === "searchable";
  const format = searchable ? "pdf" : choice;
  const pages = project.pages.filter((p) => !only || selected.includes(p.id));
  const risks = pages.some((p) => p.info.signed),
    interactive = pages.some((p) => p.info.features),
    hidden = pages.some(
      (p) =>
        (p.info.hidden || p.info.kind === "ocr") &&
        (format !== "pdf" || p.settings.rasterize),
    );
  function resetAcknowledgements() {
    sign(false);
    allow(false);
    loss(false);
  }

  async function start(retry = false) {
    wait(true);
    fail("");
    try {
      const task =
        retry && job
          ? await api<Job>("/jobs/" + job.id + "/retry", "POST")
          : await api<Job>("/documents/" + project.id + "/export", "POST", {
              filename: name,
              include_text: format === "pdf" && searchable && includeText,
              saved_ocr: savedOcr,
              ocr: format === "pdf" && searchable ? recognition : null,
              revision: project.revision,
              ids: pages.map((p) => p.id),
              config: {
                format,
                profile,
                dpi: dpi || null,
                jpeg_quality: quality ? +quality : null,
                paper,
                orientation,
                margins: Array(4).fill(margin),
                color,
                encoding,
                strip_metadata: strip,
                allow_signed: signed,
                allow_feature_loss: features,
                allow_ocr_loss: ocr,
                custom: paper === "custom" ? custom : null,
              },
            });
      await poll(task, setJob);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title={tr("Export document")} close={close}>
      {job?.output ? (
        <div className="done">
          <FileCheck2 />
          <h2>{tr("Export ready")}</h2>
          <p>
            {job.output.filename} · {bytes(job.output.size || 0)}{" "}
            {tr("· Validated")}
          </p>
          {job.output.warnings?.map((w) => (
            <p key={w}>{tr(w)}</p>
          ))}
          <a
            className="primary"
            href={base + "/exports/" + job.id + "/download"}
            download
          >
            <Download />
            {tr("Download")}
          </a>
        </div>
      ) : (
        <>
          <div className="export-body">
            <fieldset disabled={busy}>
              <fieldset className="export-options">
                <legend>{tr("Choose a format")}</legend>
                {formats.map(({ value, label, description }) => (
                  <label className="export-option" key={value}>
                    <input
                      type="radio"
                      name="desktop-export-format"
                      value={value}
                      checked={choice === value}
                      onChange={() => {
                        choose(value);
                        resetAcknowledgements();
                      }}
                    />
                    <span>
                      <strong>{tr(label)}</strong>
                      <small>{tr(description)}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <h3>{tr("Output settings")}</h3>
              <label className="control">
                {tr("Filename")}
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                />
              </label>
              {!!selected.length && (
                <Toggle
                  label={tr("Only selected pages ({count})", {
                    count: selected.length,
                  })}
                  value={only}
                  onChange={(next) => {
                    scope(next);
                    resetAcknowledgements();
                  }}
                />
              )}
              <p className="export-scope" role="status">
                {tr("{count} of {total} pages in this export", {
                  count: pages.length,
                  total: project.pages.length,
                })}
              </p>
              <div
                className="notice"
                role="group"
                aria-label={tr("Export safeguards")}
              >
                <AlertTriangle />{" "}
                {format === "pdf"
                  ? tr(
                      "Digital content stays native unless rasterization is enabled on the page. PDF cropping hides content without redacting it.",
                    )
                  : tr(
                      "Images lose digital text and links. Multiple files download as ZIP.",
                    )}
                {profile === "minimum" && (
                  <p>{tr("Small text may lose readability.")}</p>
                )}
                {risks && (
                  <Toggle
                    label={tr("Accept signature invalidation")}
                    value={signed}
                    onChange={sign}
                  />
                )}
                {interactive && (
                  <Toggle
                    label={tr("Allow loss of forms, links and bookmarks")}
                    value={features}
                    onChange={allow}
                  />
                )}
                {hidden && (
                  <Toggle
                    label={tr("Allow loss of existing OCR")}
                    value={ocr}
                    onChange={loss}
                  />
                )}
              </div>
              {searchable && (
                <fieldset className="export-recognition">
                  <legend>{tr("Text recognition")}</legend>
                  <p>
                    {tr(
                      "Preserve existing text and add an invisible layer to eligible scans. Check recognition accuracy before sharing.",
                    )}
                  </p>
                  <Options value={recognition} set={setRecognition} />
                  <Toggle
                    label={tr("Use saved page languages and layouts")}
                    value={savedOcr}
                    onChange={reuse}
                  />
                  <Toggle
                    label={tr("Include TXT in ZIP")}
                    value={includeText}
                    onChange={bundle}
                  />
                </fieldset>
              )}
              <Choice
                label={tr("Quality profile")}
                choices={profiles}
                value={profile}
                onChange={setProfile}
              />
              <Choice
                label={tr("Resolution")}
                choices={{
                  "": "From profile",
                  source: "Source",
                  150: "150 DPI",
                  200: "200 DPI",
                  300: "300 DPI",
                  400: "400 DPI",
                  600: "600 DPI",
                }}
                value={dpi}
                onChange={resolution}
              />
              <details className="export-advanced">
                <summary>{tr("Advanced layout and image options")}</summary>
                <Choice
                  label={tr("Color mode")}
                  choices={{
                    auto: "Automatic",
                    rgb: "RGB",
                    gray: "Grayscale",
                    binary: "Black & white",
                  }}
                  value={color}
                  onChange={colorize}
                />
                {format === "pdf" && (
                  <>
                    <Choice
                      label={tr("Image encoding")}
                      choices={{
                        auto: "Automatic",
                        jpeg: "JPEG",
                        flate: "Lossless",
                      }}
                      value={encoding}
                      onChange={encode}
                    />
                    <Choice
                      label={tr("Paper size")}
                      choices={{
                        original: "Original",
                        fit: "Fit content",
                        auto: "Auto",
                        A3: "A3",
                        A4: "A4",
                        A5: "A5",
                        letter: "US Letter",
                        legal: "US Legal",
                        custom: "Custom",
                      }}
                      value={paper}
                      onChange={size}
                    />
                    {paper === "custom" &&
                      custom.map((v, i) => (
                        <label className="control" key={i}>
                          {i ? "Height" : "Width"} {tr("(mm)")}
                          <input
                            type="number"
                            min="1"
                            value={v}
                            onChange={(e) =>
                              setCustom(
                                custom.map((x, j) =>
                                  i === j ? +e.target.value : x,
                                ),
                              )
                            }
                          />
                        </label>
                      ))}
                    <Choice
                      label={tr("Orientation")}
                      choices={{
                        auto: "Automatic",
                        portrait: "Portrait",
                        landscape: "Landscape",
                      }}
                      value={orientation}
                      onChange={rotate}
                    />
                    <label className="control">
                      {tr("Margins (mm)")}
                      <input
                        type="number"
                        min="0"
                        value={margin}
                        onChange={(e) => pad(+e.target.value)}
                      />
                    </label>
                    <Toggle
                      label={tr("Remove personal metadata")}
                      value={strip}
                      onChange={privacy}
                    />
                  </>
                )}
                {(format === "jpeg" ||
                  (format === "pdf" && encoding !== "flate")) && (
                  <label className="control">
                    {tr("JPEG quality")}
                    <input
                      type="number"
                      placeholder={tr("From profile")}
                      min={1}
                      max={100}
                      value={quality}
                      onChange={(e) => jpeg(e.target.value)}
                    />
                  </label>
                )}
              </details>
            </fieldset>
            <Progress job={job} label={tr("Preparing export")} />
            <ErrorBox
              message={error}
              clear={() => fail("")}
              retry={job?.state === "failed" ? () => start(true) : undefined}
            />
          </div>
          <footer className="export-actions">
            <button onClick={close} disabled={busy}>
              {tr("Cancel")}
            </button>
            <button
              disabled={busy || !name.trim()}
              className="primary"
              onClick={() => start()}
            >
              <Download />
              {tr(
                pages.length === 1
                  ? "Export {count} page"
                  : "Export {count} pages",
                { count: pages.length },
              )}
            </button>
          </footer>
        </>
      )}
    </Modal>
  );
}
