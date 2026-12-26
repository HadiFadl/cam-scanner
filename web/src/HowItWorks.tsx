import { sampleSteps } from "../../ui/guide";
import sample from "../../desktop/fixtures/eng.png";
import { tr } from "../../ui/i18n";
const steps = [
  {
    title: "Find the edges",
    description:
      "Start with a photo, a camera capture, or an image-only PDF page. For photos, SmartScan looks for a four-sided page and samples contrast along the proposed edges before applying an automatic crop. If a corner is missing or the background blends into the paper, adjust the crop handles by hand.",
  },
  {
    title: "Flatten and straighten",
    description:
      "Perspective correction maps the four selected corners to a rectangle. For fine rotation, the browser tests several angles and checks how closely dark pixels line up into text rows. It keeps the current angle when the improvement is too small.",
  },
  {
    title: "Even out the lighting",
    description:
      "Optical Scan reduces uneven lighting while retaining saturated colors. Black & White uses a threshold that adapts to the brightness and variation around each pixel. Use View original to compare faint writing, stamps and signatures before exporting.",
  },
  {
    title: "Make the PDF searchable",
    description:
      "Tesseract.js runs locally in a WebAssembly worker and finds words and their positions on the page. Searchable PDF export uses those positions to place an invisible text layer over the scan. Standard PDF export can keep unedited pages with their original digital text and vector graphics.",
  },
];

export function HowItWorks() {
  return (
    <article className="scan-guide">
      <h1>{tr("How SmartScan works")}</h1>
      <p>
        {tr(
          "SmartScan turns photos and scanned pages into flat, readable documents and searchable PDFs. The browser processes your files on your device.",
        )}
      </p>
      <ol className="scan-guide-steps">
        {steps.map(({ title, description }) => (
          <li key={title}>
            <h2>{tr(title)}</h2>
            <p>{tr(description)}</p>
          </li>
        ))}
      </ol>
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
      <h2>{tr("How the desktop engine differs")}</h2>
      <p>
        {tr(
          "The desktop app, localhost editor and CLI use a shared Python engine. OpenCV combines Canny edge detection and adaptive thresholding to find page contours, then scores possible crops using edge support, geometry and page content. It estimates fine rotation with Hough lines and uses a smoothed estimate of the paper’s lighting to reduce shadows. Uncertain crops go to review, and cleanup can be reverted if it removes ink or changes color too much.",
        )}
      </p>
      <p>
        <a href="https://github.com/HadiFadl/cam-scanner/blob/main/docs/ARCHITECTURE.md">
          {tr("Read the engine architecture")}
        </a>
      </p>
    </article>
  );
}
