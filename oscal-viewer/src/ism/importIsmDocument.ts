/* ═══════════════════════════════════════════════════════════════════════════
   Import an ISM PDF (or a text extract of one) dropped on the Catalog page.
   Everything happens in the browser; the file is not sent anywhere.
   ═══════════════════════════════════════════════════════════════════════════ */

import { ismTextToOscal, IsmParseError, MAX_TEXT_CHARS, type IsmImportResult } from "./ismTextToOscal";
import { MAX_PDF_BYTES, PdfReadError, looksLikePdf, pdfToText } from "./pdfText";

export { IsmParseError, PdfReadError };
export type { IsmImportResult };

export type IsmSourceKind = "pdf" | "text";

/** Which files the Catalog page hands to the ISM importer instead of reading as OSCAL JSON. */
export async function ismSourceKind(file: File): Promise<IsmSourceKind | null> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".json")) return null;
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  if (looksLikePdf(head)) return "pdf";
  if (name.endsWith(".pdf") || file.type === "application/pdf") return "pdf"; // rejected later with a clear message
  if (name.endsWith(".txt") || file.type === "text/plain") return "text";
  return null;
}

export async function importIsmDocument(
  file: File,
  kind: IsmSourceKind,
  opts: { signal?: AbortSignal; onProgress?: (message: string) => void } = {},
): Promise<IsmImportResult> {
  let text: string;
  if (kind === "pdf") {
    if (file.size > MAX_PDF_BYTES) throw new PdfReadError(`The PDF is larger than ${MAX_PDF_BYTES / 1024 / 1024} MB.`);
    opts.onProgress?.("Reading the PDF…");
    text = await pdfToText(await file.arrayBuffer(), {
      signal: opts.signal,
      onProgress: (page, pages) => opts.onProgress?.(`Reading page ${page} of ${pages}…`),
    });
  } else {
    // UTF-8 text is at most 4 bytes a character, so this bounds the read before decoding.
    if (file.size > MAX_TEXT_CHARS * 4) throw new IsmParseError("The text file is larger than an ISM should be.");
    text = await file.text();
  }
  opts.onProgress?.("Finding chapters, sections and controls…");
  // Let the progress message paint before the synchronous parse.
  await new Promise((r) => setTimeout(r, 0));
  return ismTextToOscal(text, { sourceName: file.name });
}

/** Save the generated catalog as a JSON file, in the {"catalog": …} form ASD publishes. */
export function downloadCatalogJson(result: Pick<IsmImportResult, "catalog" | "fileName">): void {
  const blob = new Blob([JSON.stringify({ catalog: result.catalog }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = result.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
