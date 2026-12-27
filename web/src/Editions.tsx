import { editionNotes } from "../../ui/guide";
import { tr } from "../../ui/i18n";
import { Check, X } from "lucide-react";

const features = [
  ["Local document processing", true, true],
  ["Offline use", true, true],
  ["Install-free browser access", true, false],
  ["Full offline Windows installer", false, true],
  ["Automatic page detection and cropping", true, true],
  ["Manual crop and perspective correction", true, true],
  ["Optical Scan enhancement", true, true],
  ["Adjustable enhancement sliders", false, true],
  ["Page margin trimming", false, true],
  ["English, Arabic and French OCR", true, true],
  ["Document text search", true, true],
  ["OCR word boxes", false, true],
  ["Searchable PDF export", true, true],
  ["PDF merge, split and extraction", true, true],
  ["PDF export profiles and resolution controls", false, true],
  ["Batch export to ZIP", true, true],
  ["Saved batch processing profiles", false, true],
  ["Batch progress and retry", false, true],
  ["Library backups", true, true],
  ["Temporary browser session", true, false],
] as const;

function Availability({ available }: { available: boolean }) {
  const Icon = available ? Check : X;
  const label = available ? "Included" : "Unavailable";
  return (
    <span
      className={available ? "edition-status included" : "edition-status"}
      role="img"
      aria-label={tr(label)}
      title={tr(label)}
    >
      <Icon size={19} strokeWidth={3} aria-hidden="true" />
    </span>
  );
}

export function Editions() {
  return (
    <>
      <h1>{tr("Compare editions")}</h1>
      <div>
        {editionNotes.map((note) => (
          <p key={note}>{tr(note)}</p>
        ))}
      </div>
      <p className="edition-legend">
        <span>
          <Availability available /> {tr("Included")}
        </span>
        <span>
          <Availability available={false} /> {tr("Unavailable")}
        </span>
      </p>
      <section
        className="edition-comparison"
        aria-label={tr("Feature comparison")}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">{tr("Feature")}</th>
              <th scope="col">{tr("Web edition")}</th>
              <th scope="col">{tr("Desktop edition")}</th>
            </tr>
          </thead>
          <tbody>
            {features.map(([feature, web, desktop]) => (
              <tr key={feature}>
                <th scope="row">{tr(feature)}</th>
                <td>
                  <Availability available={web} />
                </td>
                <td>
                  <Availability available={desktop} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p>
        <a href="https://github.com/HadiFadl/cam-scanner/releases/tag/v1.0.0-rc.9">
          {tr("Download the desktop prerelease")}
        </a>
      </p>
    </>
  );
}
