import { PDFArray, PDFName, PDFRef, type PDFDocument } from "pdf-lib";

// A fit-page destination has no executable action. Reject all action dictionaries.
export function simple(source: PDFDocument) {
  const open = source.catalog.lookup(PDFName.of("OpenAction"));
  const fit =
    open instanceof PDFArray &&
    open.size() === 2 &&
    open.get(0) instanceof PDFRef &&
    open.get(1) === PDFName.of("Fit");
  return (
    (!open || fit) &&
    !["AcroForm", "AA", "Names", "Outlines", "StructTreeRoot", "Perms"].some(
      (key) => source.catalog.has(PDFName.of(key)),
    )
  );
}
