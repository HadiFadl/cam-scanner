import { tr } from "../../ui/i18n";
import { editionNotes, sampleSteps } from "../../ui/guide";
import sample from "../../desktop/fixtures/eng.png";

export function Guide() {
  return (
    <main id="main-content" tabIndex={-1} className="settings">
      <h1>{tr("Help")}</h1>
      <section className="box">
        <h2>{tr("Scan a sample")}</h2>
        <img
          className="guide-sample"
          src={sample}
          alt={tr("Synthetic document")}
        />
        <p>
          {tr(
            "Import this synthetic image to practice cropping, text recognition and PDF export with no personal information.",
          )}
        </p>
        <a href={sample} download="smartscan-sample.png">
          {tr("Download sample image")}
        </a>
        <ol>
          {sampleSteps.map((step) => (
            <li key={step}>{tr(step)}</li>
          ))}
        </ol>
      </section>
      <section className="box">
        <h2>{tr("Choose an edition")}</h2>
        {editionNotes.map((note) => (
          <p key={note}>{tr(note)}</p>
        ))}
      </section>
    </main>
  );
}
