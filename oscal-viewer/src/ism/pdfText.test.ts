// @vitest-environment node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { flattenControls, ismTextToOscal } from "./ismTextToOscal";
import { looksLikePdf, markWraps, pageItemsToLines, type PdfLine } from "./pdfText";

const here = dirname(fileURLToPath(import.meta.url));

/** Read a PDF's pages the way pdfToText does, with pdf.js's Node build (no worker). */
async function readPdfPages(file: string): Promise<PdfLine[][]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(readFileSync(file)),
    useWasm: false,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  const pages: PdfLine[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    pages.push(pageItemsToLines(content.items as never, page.getViewport({ scale: 1 }).height));
  }
  await task.destroy();
  return pages;
}

describe("looksLikePdf", () => {
  it("looks for the PDF header in the first kilobyte", () => {
    expect(looksLikePdf(new TextEncoder().encode("%PDF-1.7\n..."))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode("\n\n  %PDF-1.4"))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode('{"catalog": {}}'))).toBe(false);
    expect(looksLikePdf(new TextEncoder().encode("MZ\x90\x00"))).toBe(false);
  });
});

describe("pageItemsToLines", () => {
  it("joins items on one baseline, breaks lines on a new baseline and drops the header and footer bands", () => {
    const items = [
      { str: "Information security manual | December 2026", transform: [1, 0, 0, 1, 40, 820], width: 200, hasEOL: true },
      { str: "Application control is ", transform: [1, 0, 0, 1, 40, 700], width: 100 },
      { str: "implemented on", transform: [1, 0, 0, 1, 140, 700], width: 60 },
      { str: "workstations.", transform: [1, 0, 0, 1, 40, 690], width: 60, hasEOL: true },
      { str: "117", transform: [1, 0, 0, 1, 500, 20], width: 10, hasEOL: true },
    ];
    const lines = pageItemsToLines(items, 842);
    expect(lines.map((l) => l.text)).toEqual(["Application control is implemented on", "workstations."]);
    expect(lines[0].x0).toBe(40);
    expect(lines[0].x1).toBe(200);
  });
});

describe("markWraps", () => {
  it("marks a line as wrapped when the next line's first word would not have fitted", () => {
    const line = (text: string, x1: number): PdfLine => ({ text, x0: 40, x1, charWidth: 5 });
    const marked = markWraps([[
      line("Application control can be an effective way to prevent malicious code from", 548),
      line("executing on workstations.", 170),
      line("Application control", 135),
      line("Control: ISM-0843; Revision: 9; Updated: Sep-21; Applicable: NC, OS, P, S, TS", 550),
    ]]);
    expect(marked[0]).toEqual([
      "Application control can be an effective way to prevent malicious code from ",
      "executing on workstations.",
      "Application control",
      "Control: ISM-0843; Revision: 9; Updated: Sep-21; Applicable: NC, OS, P, S, TS",
    ]);
  });
});

describe("an ISM PDF read with pdf.js", () => {
  it("gives the same catalog as the text extract of the same pages", async () => {
    const pages = await readPdfPages(join(here, "__fixtures__/ism-excerpt.pdf"));
    const text = markWraps(pages).map((p) => p.join("\n")).join("\n\f\n");
    const fromPdf = ismTextToOscal(text);
    const fromText = ismTextToOscal(readFileSync(join(here, "__fixtures__/ism-excerpt.txt"), "utf8"));
    const shape = (r: typeof fromPdf) =>
      flattenControls(r.catalog.groups).map(({ control, trail }) => ({ id: control.id, trail, props: control.props, prose: control.parts![0].prose }));
    expect(shape(fromPdf)).toEqual(shape(fromText));
    expect(fromPdf.catalog.metadata.version).toBe("2026.12.3");
  });
});
