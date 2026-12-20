// Resolve the worker as a browser asset even when Next externalizes the PDF.js server package.
export const pdfWorkerUrl = new URL(
  "../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();
