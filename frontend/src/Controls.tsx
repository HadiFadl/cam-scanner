import { tr } from "../../ui/i18n";
import {
  BookOpen,
  Receipt,
  ShieldCheck,
  Scan,
  Type,
  Aperture,
  FileText,
  ScanLine,
  Sun,
  Contrast,
  Palette,
  RotateCcw,
  RotateCw,
  AlertTriangle,
} from "lucide-react";
import { type Settings, type Enhancement, type Page, presets } from "./api";
import { Toggle, Choice } from "./ui";
const ranges: Record<string, [string, number, number, number]> = {
  shadow_strength: ["Shadow removal", 0, 1, 0.65],
  whitening: ["Whitening", 0, 1, 0.16],
  brightness: ["Brightness", -1, 1, 0],
  contrast: ["Contrast", -0.9, 1, 0.08],
  gamma: ["Gamma", 0.2, 5, 1],
  sharpness: ["Sharpness", 0, 1, 0.15],
  denoise: ["Noise reduction", 0, 1, 0.1],
  white_balance: ["White balance", 0, 1, 0.35],
  padding: ["Padding", 0, 0.45, 0.03],
  max_trim: ["Maximum trim", 0, 0.45, 0.25],
  offset: ["Threshold offset", -64, 64, 7],
  sauvola_k: ["Sauvola k", 0, 1, 0.2],
  sauvola_r: ["Sauvola R", 1, 255, 128],
};
type Props = {
  page: Page;
  settings: Settings;
  set: (s: Settings) => void;
  manual: () => void;
  apply: (all: boolean) => void;
  selected: number;
  busy: boolean;
  reset: () => void;
};
export function Controls({
  page,
  settings: s,
  set,
  manual,
  apply,
  selected,
  busy,
  reset,
}: Props) {
  const e = s.enhancement,
    report = page.result?.enhancement,
    fixedMargins = ["book", "receipt", "official"].includes(e.preset),
    guarded = fixedMargins || ["optical", "high_contrast"].includes(e.preset),
    photo = e.preset === "photo",
    native = page.info.native && !s.rasterize;
  const update = (v: Partial<Enhancement>) =>
    set({ ...s, enhancement: { ...e, ...v } });
  const warnings = [
    ...new Set([...page.info.warnings, ...(page.result?.warnings || [])]),
  ];
  function slider(k: string) {
    const [label, min, max, initial] = ranges[k];
    const value = Number(e[k] ?? initial);
    return (
      <div key={k} className="slider">
        <label htmlFor={k}>{tr(label)}</label>
        <output>{e[k] == null ? tr("Auto") : value.toFixed(2)}</output>
        <button
          aria-label={tr("Reset {name}", { name: tr(label) })}
          onClick={() =>
            update({
              [k]: [
                "padding",
                "max_trim",
                "gamma",
                "offset",
                "sauvola_k",
                "sauvola_r",
              ].includes(k)
                ? initial
                : null,
            })
          }
        >
          <RotateCcw />
        </button>
        <input
          id={k}
          type="range"
          min={min}
          max={max}
          step={max > 10 ? 1 : 0.01}
          value={value}
          onChange={(event) =>
            update({
              [k]: Number(event.target.value),
              preset: e.preset === "original" ? "auto" : e.preset,
            })
          }
        />
      </div>
    );
  }
  return (
    <>
      {!!warnings.length && (
        <details className="review">
          <summary>
            {tr("Review page (")}
            {warnings.length})
          </summary>{" "}
          {warnings.map((w) => (
            <p key={w} className="notice">
              <AlertTriangle />
              {w}
            </p>
          ))}
        </details>
      )}
      <div className="row">
        <h3>{tr("Enhance")}</h3>
        <button className="text" onClick={reset}>
          {tr("Reset page")}
        </button>
      </div>
      {page.info.native && (
        <div className="notice">
          <strong>{page.info.kind.toUpperCase()} PDF</strong>
          <p>
            {tr(
              "Keep text and vectors with native edits. Rasterization discards text layers.",
            )}
          </p>
          <Toggle
            label={tr("Rasterize page")}
            value={s.rasterize}
            onChange={(rasterize) => {
              if (
                !rasterize ||
                confirm(
                  tr(
                    "Replace this page with pixels? Searchable text and vectors will be lost.",
                  ),
                )
              )
                set({
                  ...s,
                  rasterize,
                  corners: null,
                  enhancement: { preset: "original" },
                });
            }}
          />
        </div>
      )}
      {!native && (
        <>
          <div className="presets">
            {Object.entries(presets).map(([k, label], i) => {
              const Icon = [
                FileText,
                Sun,
                Palette,
                Aperture,
                Contrast,
                ScanLine,
                Scan,
                ShieldCheck,
                Receipt,
                BookOpen,
                Type,
              ][i];
              return (
                <button
                  className={e.preset === k ? "selected" : ""}
                  aria-pressed={e.preset === k}
                  key={k}
                  onClick={() => {
                    if (
                      k === "black_white" &&
                      !confirm(
                        tr(
                          "Binary conversion can discard color and faint details. Continue?",
                        ),
                      )
                    )
                      return;
                    set({
                      ...s,
                      ...(page.result?.review_required
                        ? { automatic: false }
                        : {}),
                      ...(k === "photo"
                        ? { corners: null, automatic: false, deskew: false }
                        : {}),
                      enhancement: {
                        ...e,
                        preset: k,
                        trim_whitespace: [
                          "photo",
                          "book",
                          "official",
                          "receipt",
                        ].includes(k)
                          ? false
                          : e.trim_whitespace,
                        relative_trim: [
                          "photo",
                          "book",
                          "official",
                          "receipt",
                        ].includes(k)
                          ? null
                          : e.relative_trim,
                      },
                    });
                  }}
                >
                  <Icon />
                  {tr(label)}
                </button>
              );
            })}
          </div>
          {guarded && (
            <section className="paper-summary" aria-label={tr("Scan quality")}>
              <strong>{presets[e.preset as keyof typeof presets]}</strong>
              <p>
                {tr("Color and fine detail checks on")}
                {fixedMargins ? " · Full margins" : ""}
              </p>
              {e.preset === "book" && (
                <p>
                  {tr(
                    "No dewarping model installed. Check curved lines and flatten the page if needed.",
                  )}
                </p>
              )}
              {report?.before && report.after && (
                <details>
                  <summary>{tr("Quality and processing")}</summary>
                  <p>
                    {tr("Route ·") + " "}
                    {report.route}
                  </p>
                  <p>{report.reasons?.join(" · ")}</p>
                  {["shadow", "contrast", "noise"].map((k) => (
                    <div key={k} className="row">
                      <span>{k}</span>
                      <span>
                        {report.before?.[k]?.toFixed(2)} →{" "}
                        {report.after?.[k]?.toFixed(2)}
                      </span>
                    </div>
                  ))}
                  <p>{tr("Local OpenCV · No AI model active")}</p>
                </details>
              )}
              {report?.fallback?.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </section>
          )}
          {photo && (
            <p>
              {tr(
                "Natural Photo protection is on. Paper whitening, automatic cropping and trimming are off.",
              )}
            </p>
          )}
          <details open>
            <summary>{tr("Adjustments")}</summary>
            {[
              "brightness",
              "contrast",
              "sharpness",
              ...(!photo ? ["shadow_strength", "whitening"] : []),
              "gamma",
              "denoise",
              "white_balance",
            ].map(slider)}
            {!guarded && (
              <Toggle
                label={tr("Preserve colors")}
                value={e.preserve_colors !== false}
                onChange={(preserve_colors) => update({ preserve_colors })}
              />
            )}
            {e.preset === "black_white" && (
              <>
                <Choice
                  label={tr("Threshold")}
                  choices={{
                    mean: "Mean",
                    gaussian: "Gaussian",
                    sauvola: "Sauvola",
                    otsu: "Otsu",
                  }}
                  value={String(e.threshold || "mean")}
                  onChange={(threshold) => update({ threshold })}
                />
                {slider("offset")}
                {e.threshold === "sauvola" && (
                  <>
                    {slider("sauvola_k")}
                    {slider("sauvola_r")}
                  </>
                )}
              </>
            )}
            <button
              className="text"
              onClick={() =>
                set({
                  ...s,
                  enhancement: {
                    preset: "original",
                    trim_whitespace: e.trim_whitespace,
                    padding: e.padding,
                    max_trim: e.max_trim,
                    relative_trim: e.relative_trim,
                  },
                })
              }
            >
              {tr("Reset enhancement")}
            </button>
          </details>
        </>
      )}
      <details open>
        <summary>{tr("Orientation")}</summary>
        <div className="row">
          <button
            aria-label={tr("Rotate left")}
            onClick={() => set({ ...s, rotation: (s.rotation + 270) % 360 })}
          >
            <RotateCcw />
          </button>
          <button
            onClick={() => set({ ...s, rotation: (s.rotation + 180) % 360 })}
          >
            180°
          </button>
          <button
            aria-label={tr("Rotate right")}
            onClick={() => set({ ...s, rotation: (s.rotation + 90) % 360 })}
          >
            <RotateCw />
          </button>
          <button onClick={() => set({ ...s, rotation: 0, deskew: false })}>
            {tr("Reset")}
          </button>
        </div>
        {!native && !photo && (
          <Toggle
            label={tr("Auto deskew")}
            value={s.deskew}
            onChange={(deskew) => set({ ...s, deskew })}
          />
        )}
      </details>
      {!photo && !fixedMargins && (
        <details open>
          <summary>{tr("Page margins")}</summary>
          <Toggle
            label={tr("Trim whitespace")}
            value={!!e.trim_whitespace}
            onChange={(trim_whitespace) =>
              update({ trim_whitespace, relative_trim: null })
            }
          />
          {e.trim_whitespace && (
            <>
              {slider("padding")}
              {slider("max_trim")}
              <button className="outline" onClick={manual}>
                {tr("Adjust margins")}
              </button>
              <button
                className="text"
                onClick={() =>
                  update({ relative_trim: null, trim_whitespace: false })
                }
              >
                {tr("Restore full margins")}
              </button>
            </>
          )}
          {native && <p>{tr("CropBox hides content. It cannot redact it.")}</p>}
        </details>
      )}
      <div className="apply">
        <button
          className="outline"
          disabled={busy || !selected}
          onClick={() => apply(false)}
        >
          {tr("Apply to selected (")}
          {selected})
        </button>
        <button className="outline" disabled={busy} onClick={() => apply(true)}>
          {tr("Apply to all")}
        </button>
      </div>
      <details>
        <summary>{tr("Processing details")}</summary>
        <pre>{JSON.stringify(page.result, null, 2)}</pre>
      </details>
    </>
  );
}
