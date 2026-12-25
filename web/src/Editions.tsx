const features = [
  [
    "Setup",
    "Open in a modern browser. Prepare offline use in Settings.",
    "Install the Windows x64 offline package.",
  ],
  [
    "Photo scanning",
    "Auto Enhance, visible-edge crops, perspective correction and Optical Scan.",
    "Auto Scan, perspective correction, margin trimming and adjustable enhancement controls.",
  ],
  [
    "OCR and search",
    "Local English, Arabic and French OCR, text search and searchable PDFs.",
    "Local English, Arabic and French OCR with word boxes, text export and indexed library search.",
  ],
  [
    "PDF export",
    "Merge, extract, split and export pages. Standard export preserves native PDF content.",
    "Native PDF editing and export with output profiles, resolution and layout controls.",
  ],
  [
    "Batch work",
    "Select library documents and download them as a ZIP.",
    "Save processing profiles, monitor batch jobs and retry unfinished items.",
  ],
  [
    "Storage",
    "Browser library, project backups and a temporary session.",
    "Local desktop library with backup and restore tools.",
  ],
];

export function Editions() {
  return (
    <>
      <h1>Compare editions</h1>
      <p>
        Both editions process documents locally. Choose the edition that fits
        your workflow.
      </p>
      <section className="edition-comparison" aria-label="Feature comparison">
        <table>
          <thead>
            <tr>
              <th scope="col">Feature</th>
              <th scope="col">Web edition</th>
              <th scope="col">Desktop edition</th>
            </tr>
          </thead>
          <tbody>
            {features.map(([feature, web, desktop]) => (
              <tr key={feature}>
                <th scope="row">{feature}</th>
                <td>{web}</td>
                <td>{desktop}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p>
        <a href="https://github.com/HadiFadl/cam-scanner/releases/tag/v1.0.0-rc.9">
          Download the desktop prerelease
        </a>
      </p>
    </>
  );
}
