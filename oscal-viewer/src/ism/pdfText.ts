/* ═══════════════════════════════════════════════════════════════════════════
   PDF → text, in the browser

   Reads a PDF with pdf.js and returns its text with one PDF line per line,
   a form feed at each new page, and a trailing space on a line that ends in
   one (how a soft wrap shows), which is what ismTextToOscal expects.

   The PDF never leaves the browser and nothing in it runs:
     • pdf.js runs in a Web Worker served from this origin;
     • isEvalSupported: false, so pdf.js never compiles code from the file;
     • no fonts are loaded (disableFontFace) and nothing is rendered;
     • scripts, forms and XFA in the PDF are ignored (enableXfa: false, no
       scripting sandbox is loaded);
     • size, page count and time are capped.
   pdf.js is loaded on first use, so the viewer's main bundle does not grow.
   ═══════════════════════════════════════════════════════════════════════════ */

export const MAX_PDF_BYTES = 40 * 1024 * 1024;
export const MAX_PDF_PAGES = 1500;
export const PDF_TIMEOUT_MS = 120_000;

export class PdfReadError extends Error {}

/** Running headers and footers sit in these top and bottom bands of a page. */
const MARGIN_BAND = 0.06;

interface TextItemLike { str: string; hasEOL?: boolean; transform: number[]; width?: number; height?: number }

/** One line as laid out on the page: where it starts and ends, and how wide its characters are. */
export interface PdfLine { text: string; x0: number; x1: number; charWidth: number }

/** "%PDF-" within the first 1 KB, as PDF readers accept. */
export function looksLikePdf(head: Uint8Array): boolean {
  let s = "";
  for (let i = 0; i < Math.min(1024, head.length); i++) s += String.fromCharCode(head[i]);
  return s.includes("%PDF-");
}

/** Lines of one page from pdf.js text items, dropping the header and footer bands. */
export function pageItemsToLines(items: TextItemLike[], pageHeight: number): PdfLine[] {
  const lines: PdfLine[] = [];
  let text = "";
  let lineY: number | null = null;
  let x0 = Infinity;
  let x1 = -Infinity;
  let chars = 0;
  let width = 0;
  const top = pageHeight * (1 - MARGIN_BAND);
  const bottom = pageHeight * MARGIN_BAND;
  const end = () => {
    if (text.trim()) lines.push({ text: text.trim(), x0, x1, charWidth: chars ? width / chars : 0 });
    text = ""; lineY = null; x0 = Infinity; x1 = -Infinity; chars = 0; width = 0;
  };
  for (const it of items) {
    if (typeof it.str !== "string" || !Array.isArray(it.transform)) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    if (pageHeight > 0 && (y > top || y < bottom)) { if (it.hasEOL) end(); continue; }
    // A new baseline starts a new line, even where pdf.js did not mark the end of the last.
    if (lineY !== null && it.str && Math.abs(y - lineY) > Math.max(2, (it.height || 10) * 0.5)) end();
    if (it.str) {
      if (lineY === null) lineY = y;
      text += it.str;
      const w = it.width || 0;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x + w);
      if (it.str.trim()) { chars += it.str.length; width += w; }
    }
    if (it.hasEOL) end();
  }
  end();
  return lines;
}

/**
 * Mark soft wraps with a trailing space, as ismTextToOscal expects. pdf.js drops the
 * spaces at line ends, so tell a wrap from the layout instead: a line was wrapped when
 * the next line's first word would not have fitted after it, before the right margin.
 */
export function markWraps(pages: PdfLine[][]): string[][] {
  const ends = pages.flat().map((l) => l.x1).filter(Number.isFinite).sort((a, b) => a - b);
  const margin = ends.length ? ends[Math.floor(ends.length * 0.98)] : 0;
  const flat = pages.flat();
  let k = 0;
  return pages.map((page) => page.map((line) => {
    const next = flat[++k];
    if (!next || !margin || !line.charWidth) return line.text;
    const firstWord = next.text.split(/\s/, 1)[0] || "";
    const needed = line.charWidth * (firstWord.length + 1);
    return line.x1 + needed > margin ? `${line.text} ` : line.text;
  }));
}

/** Read a PDF file's text. Rejects files that are too big, not PDFs, encrypted or too slow. */
export async function pdfToText(data: ArrayBuffer, opts: { signal?: AbortSignal; onProgress?: (page: number, pages: number) => void } = {}): Promise<string> {
  if (data.byteLength > MAX_PDF_BYTES) throw new PdfReadError(`The PDF is larger than ${MAX_PDF_BYTES / 1024 / 1024} MB.`);
  if (!looksLikePdf(new Uint8Array(data, 0, Math.min(1024, data.byteLength)))) throw new PdfReadError("This file is not a PDF.");

  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const task = pdfjs.getDocument({
    data: new Uint8Array(data),
    useWasm: false,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    disableAutoFetch: true,
    disableStream: true,
    stopAtErrors: false,
  });
  const timer = setTimeout(() => { void task.destroy(); }, PDF_TIMEOUT_MS);
  const onAbort = () => { void task.destroy(); };
  opts.signal?.addEventListener("abort", onAbort);
  try {
    let doc;
    try {
      doc = await task.promise;
    } catch (err) {
      const name = (err as { name?: string })?.name;
      if (name === "PasswordException") throw new PdfReadError("The PDF is password protected.");
      if (opts.signal?.aborted) throw new PdfReadError("Reading the PDF was cancelled.");
      throw new PdfReadError("The PDF could not be read.");
    }
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfReadError(`The PDF has more than ${MAX_PDF_PAGES} pages.`);
    const pages: PdfLine[][] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      if (opts.signal?.aborted) throw new PdfReadError("Reading the PDF was cancelled.");
      const page = await doc.getPage(p);
      const { height } = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      pages.push(pageItemsToLines(content.items as TextItemLike[], height));
      page.cleanup();
      opts.onProgress?.(p, doc.numPages);
    }
    return markWraps(pages).map((lines) => lines.join("\n")).join("\n\f\n");
  } catch (err) {
    if (err instanceof PdfReadError) throw err;
    throw new PdfReadError(opts.signal?.aborted ? "Reading the PDF was cancelled." : "Reading the PDF took too long or failed.");
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
    void task.destroy();
  }
}
