/* ═══════════════════════════════════════════════════════════════════════════
   ISM text → OSCAL catalog

   Turns the text of an Information security manual (ISM) PDF, as ASD
   publishes it, into an OSCAL catalog shaped like the ones ASD publishes in
   AustralianCyberSecurityCentre/ism-oscal (and NISM keeps in data/):

     catalog
       group  chapter   "Guidelines for system hardening"
         group  section "Operating system hardening"   ("# Context" prose in an overview part)
           group  topic "Application control"          (prose in an overview part)
             control  ism-1490   class ISM-control
                      props revision, updated, applicability (NC/OS/P/S/TS)
                      part  statement

   The cyber security principles become ISM-principle controls
   (ism-principle-gov-01, label GOV-01), as in ASD's catalog.

   This is string work only: nothing in the input is executed, fetched or
   rendered as HTML here. The text comes from pdfText.ts (a PDF read in the
   browser) or from a text extract with one PDF line per line.

   A PDF does not carry everything ASD's OSCAL does, so the result has no
   Essential Eight maturity levels (ASD publishes those as separate baselines,
   which NISM already joins to controls by ID), no links to back-matter
   resources, and its own UUIDs.
   ═══════════════════════════════════════════════════════════════════════════ */

import type { Catalog, Control, Group, OscalProp } from "../context/OscalContext";

export const ISM_NS = "https://cyber.gov.au/ns/ism/oscal/3.0";
export const IMPORT_NS = "https://github.com/shmiko/nism/ns/ism-pdf-import";

const CLASSIFICATIONS = ["NC", "OS", "P", "S", "TS"] as const;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Limits that keep a wrong or hostile file from tying up the tab. */
export const MAX_TEXT_CHARS = 8_000_000;
export const MAX_LINES = 200_000;

export interface IsmImportStats { chapters: number; sections: number; topics: number; controls: number; principles: number }

export interface IsmImportResult {
  catalog: Catalog;
  /** Suggested file name, in the pattern NISM's data/ folder uses. */
  fileName: string;
  stats: IsmImportStats;
  warnings: string[];
}

export class IsmParseError extends Error {}

interface PendingControl { id: string; kind: "control" | "principle"; title?: string; props: OscalProp[]; lines: string[] }

const PAGE_HEADER = /^Information security manual\s*\|\s*(.+?)\s+([0-9]+|[ivxlcdm]+)$/i;
const TOC_LINE = /^(.+?)\s*\.{4,}\s*([0-9]+)$/;
const CONTROL_LINE = /^Control:\s*(ISM-\d{3,5})\s*;\s*Revision:\s*(\d+)\s*;\s*Updated:\s*([A-Za-z]{3}-\d{2})\s*;\s*Applicable:\s*(.*)$/i;
const BULLET_CHARS = "\u2022\uF0B7\u25AA\u25CF\u2023\u2043\u25E6\u00B7";
const BULLET = new RegExp(`^[${BULLET_CHARS}]\\s*`);
const PRINCIPLE_LINE = new RegExp(`^(?:[${BULLET_CHARS}]\\s*)?([A-Z]{2,4})-(\\d{2})\\s*[\\u2013\\u2014-]\\s*([^:]{2,120}?):\\s*(.*)$`);
/** Headings inside a section that ASD's OSCAL keeps as "# Heading" in the section overview, not as topics. */
const SECTION_SUBHEADINGS = new Set(["Context", "Further information"]);
const ENDS_SENTENCE = /[.:;!?]$/;
/** A line ending on one of these words runs on to the next line. */
const DANGLING_WORD = /\b(the|of|in|and|to|a|an|for|on|with|or|by|from|as|at|is|are|be|that|which|than|into|its|their)$/i;

function uuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* eslint-disable no-control-regex -- PDF text extraction emits control characters, which these strip */
function normalise(s: string): string {
  return s
    .replace(/\u0002/g, "-") // the PDF's hyphen glyph extracts as U+0002
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .replace(/[\u00A0\u2000-\u200B\u202F\u3000]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
/* eslint-enable no-control-regex */

function sortId(path: number[], control?: number): string {
  let s = "catalog[1]";
  path.forEach((n, depth) => { s += `.group[${depth === 0 ? String(n).padStart(2, "0") : n}]`; });
  if (control !== undefined) s += `.control[${String(control).padStart(2, "0")}]`;
  return s;
}

/** "03 December 2026" → { iso: "2026-12-03", version: "2026.12.3" } (ASD's version pattern). */
export function parsePublished(text: string): { iso: string; version: string } | null {
  const m = text.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  const d = Number(m[1]);
  if (month < 0 || d < 1 || d > 31) return null;
  const y = Number(m[3]);
  return {
    iso: `${y}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    version: `${y}.${String(month + 1).padStart(2, "0")}.${d}`,
  };
}

function monthYear(iso: string): string {
  const [y, m] = iso.split("-");
  const name = MONTHS[Number(m) - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} ${y}`;
}

/** Logical lines: each is a heading, a paragraph, a bullet, a control line or a page break marker. */
interface LogicalLine { text: string; pageBreak?: boolean }

/**
 * Join the PDF's wrapped lines. A line continues on the next when it ends with a
 * space (how PDF text extraction marks a soft wrap), or when it does not end a
 * sentence and the next line starts in lower case. A wrap can cross a page break.
 */
function toLogicalLines(rawLines: string[]): { lines: LogicalLine[]; releaseLabel: string; published: { iso: string; version: string } | null } {
  const out: LogicalLine[] = [];
  let releaseLabel = "";
  let published: { iso: string; version: string } | null = null;
  let current = "";
  let continues = false;
  let pendingBreak = false;

  const push = () => {
    if (current) out.push({ text: current });
    current = "";
    continues = false;
  };

  for (const raw of rawLines) {
    // eslint-disable-next-line no-control-regex -- U+0002 is the PDF's hyphen glyph
    const wraps = /[ \t\u00A0\u0002]$/.test(raw);
    // pdfText.ts marks each new page with a form feed; a text extract has the running header instead.
    const formFeed = raw.includes("\f");
    const line = normalise(raw);
    const header = line.match(PAGE_HEADER);
    if (header || formFeed) {
      if (header) releaseLabel ||= header[1];
      if (!continues) { push(); out.push({ text: header?.[2] ?? "", pageBreak: true }); }
      else pendingBreak = true; // the paragraph runs on to the next page
      continue;
    }
    if (!line) continue;
    if (!published) {
      const fp = line.match(/^First published:\s*(.+)$/i);
      if (fp) published = parsePublished(fp[1]);
    }
    const startsNew = BULLET.test(line) || CONTROL_LINE.test(line) || TOC_LINE.test(line);
    const lowerStart = /^[a-z(]/.test(line);
    const dangling = (DANGLING_WORD.test(current) || /[\u2013\u2014]$/.test(current)) && !ENDS_SENTENCE.test(current);
    // A soft wrap right after a full stop cannot be told from a new paragraph or heading, so it is
    // taken as a break: a paragraph split in two is harmless, a statement swallowing a heading is not.
    const softWrap = continues && !(/[.:]$/.test(current) && /^[A-Z]/.test(line));
    const complete = CONTROL_LINE.test(current) || TOC_LINE.test(current);
    if (current && !startsNew && !complete && (softWrap || dangling || (lowerStart && !ENDS_SENTENCE.test(current)))) {
      current = /[A-Za-z]-$/.test(current) && /^[a-z]/.test(line) ? current + line : `${current} ${line}`;
    } else {
      push();
      if (pendingBreak) { out.push({ text: "", pageBreak: true }); pendingBreak = false; }
      current = line;
    }
    continues = wraps;
    if (current.length > 20000) push(); // no real paragraph is this long
  }
  push();
  return { lines: out, releaseLabel, published };
}

/** Bullets of one list are joined by single newlines, paragraphs by blank lines, as in ASD's OSCAL. */
function toProse(blocks: string[]): string {
  return joinBlocks(blocks).replace(/[[\]]/g, (c) => "\\" + c);
}

function joinBlocks(blocks: string[]): string {
  let out = "";
  for (let i = 0; i < blocks.length; i++) {
    const b = BULLET.test(blocks[i]) ? "- " + blocks[i].replace(BULLET, "") : blocks[i];
    if (i === 0) { out = b; continue; }
    out += (b.startsWith("- ") && BULLET.test(blocks[i - 1]) ? "\n" : "\n\n") + b;
  }
  return out;
}

function looksLikeHeading(line: string): boolean {
  if (line.length < 2 || line.length > 160) return false;
  if (!/^[A-Z0-9]/.test(line)) return false;
  if (/[.:;,!?]$/.test(line)) return false;
  if (BULLET.test(line) || CONTROL_LINE.test(line)) return false;
  // A heading does not end on a word that needs another after it.
  if (DANGLING_WORD.test(line)) return false;
  return true;
}

/**
 * Parse ISM text into an OSCAL catalog.
 * Throws IsmParseError when the text is not an ISM (no table of contents, no controls).
 */
export function ismTextToOscal(text: string, opts: { sourceName?: string } = {}): IsmImportResult {
  if (typeof text !== "string" || !text.trim()) throw new IsmParseError("The document has no text to read.");
  if (text.length > MAX_TEXT_CHARS) throw new IsmParseError("The document's text is larger than an ISM should be.");
  const rawLines = text.replace(/\r\n?/g, "\n").split("\n");
  if (rawLines.length > MAX_LINES) throw new IsmParseError("The document has more lines than an ISM should have.");

  const warnings: string[] = [];
  const { lines, published, releaseLabel: headerLabel } = toLogicalLines(rawLines);
  const releaseLabel = headerLabel || (published ? monthYear(published.iso) : "");

  // ── The table of contents gives chapter and section titles, in order ──
  const tocStart = lines.findIndex((l) => !l.pageBreak && /^Table of contents$/i.test(l.text));
  if (tocStart < 0) throw new IsmParseError("This doesn't look like an ISM: no table of contents was found.");
  const toc: string[] = [];
  let bodyStart = -1;
  for (let i = tocStart + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l.pageBreak) continue;
    const m = l.text.match(TOC_LINE);
    if (m) { toc.push(normalise(m[1])); continue; }
    if (toc.length && l.text === toc[0]) { bodyStart = i; break; } // the body starts at the first chapter's heading
  }
  if (toc.length < 5 || bodyStart < 0) throw new IsmParseError("This doesn't look like an ISM: its table of contents could not be read.");

  // ── Walk the body ──
  const chapters: Group[] = [];
  let chapter: Group | null = null;
  let section: Group | null = null;
  let topic: Group | null = null;
  let overview: string[] = [];
  let ctrl: PendingControl | null = null;
  let tocPtr = 0;
  const path = [0, 0, 0];
  let controlNo = 0;
  const stats: IsmImportStats = { chapters: 0, sections: 0, topics: 0, controls: 0, principles: 0 };
  const seen = new Set<string>();

  const holder = (): Group | null => topic ?? section ?? chapter;
  const inTerminology = () => !!chapter && /terminology|glossary/i.test(chapter.title);
  const inPrinciples = () => !!chapter && /principles/i.test(chapter.title);

  const flushOverview = () => {
    const g = holder();
    if (g && overview.length) {
      const prose = toProse(overview);
      const existing = g.parts?.find((p) => p.name === "overview");
      if (existing) existing.prose = `${existing.prose}\n\n${prose}`;
      else (g.parts ||= []).push({ name: "overview", prose });
    }
    overview = [];
  };

  const flushControl = () => {
    if (!ctrl) return;
    const c = ctrl;
    ctrl = null;
    const g = holder();
    if (!g) { warnings.push(`${c.id.toUpperCase()} appears before any chapter and was skipped.`); return; }
    const prose = toProse(c.lines);
    if (!prose) warnings.push(`${c.id.toUpperCase()} has no statement text.`);
    controlNo += 1;
    const level = topic ? 3 : section ? 2 : 1;
    (g.controls ||= []).push({
      id: c.id,
      class: c.kind === "principle" ? "ISM-principle" : "ISM-control",
      title: c.kind === "principle" ? (c.title || c.id) : `Control: ${c.id}`,
      props: [{ name: "sort-id", value: sortId(path.slice(0, level), controlNo) }, ...c.props],
      parts: [{ id: `${c.id}_smt`, name: "statement", prose }],
    } satisfies Control);
    if (c.kind === "principle") stats.principles++; else stats.controls++;
  };

  const closeTopic = () => { flushControl(); flushOverview(); topic = null; controlNo = 0; };

  const nextText = (j: number): string | null => {
    let n = j + 1;
    while (n < lines.length && lines[n].pageBreak) n++;
    return n < lines.length ? lines[n].text : null;
  };

  const matchToc = (j: number): number => {
    // Allow a few skipped entries so one heading the parser misses does not derail the rest.
    // A skip is only trusted for a chapter heading, which is followed by its first section's heading,
    // since a topic can share a later section's title.
    if (tocPtr < toc.length && lines[j].text === toc[tocPtr]) return tocPtr;
    for (let k = tocPtr + 1; k < Math.min(toc.length, tocPtr + 6); k++) {
      if (lines[j].text === toc[k] && k + 1 < toc.length && nextText(j) === toc[k + 1]) return k;
    }
    return -1;
  };

  for (let j = bodyStart; j < lines.length; j++) {
    const l = lines[j];
    if (l.pageBreak) continue;
    const line = l.text;
    const next = nextText(j);

    // Chapter and section headings come from the table of contents.
    const k = matchToc(j);
    if (k >= 0) {
      closeTopic();
      // A chapter heading is followed straight away by its first section's heading.
      const isChapter = (next !== null && k + 1 < toc.length && next === toc[k + 1]) || /^Guidelines for /.test(line);
      if (k > tocPtr) warnings.push(`Not found in the body: ${toc.slice(tocPtr, k).map((t) => `"${t}"`).join(", ")}.`);
      if (isChapter || !chapter) {
        flushOverview();
        path[0] += 1; path[1] = 0; path[2] = 0;
        chapter = { title: isChapter ? line : "Untitled", props: [{ name: "sort-id", value: sortId([path[0]]) }], groups: [] };
        chapters.push(chapter);
        section = null;
        stats.chapters++;
      }
      if (!isChapter) {
        path[1] += 1; path[2] = 0;
        section = { title: line, props: [{ name: "sort-id", value: sortId([path[0], path[1]]) }] };
        chapter.groups!.push(section);
        stats.sections++;
      }
      tocPtr = k + 1;
      continue;
    }

    const cm = line.match(CONTROL_LINE);
    if (cm) {
      flushControl();
      flushOverview();
      const label = cm[1].toUpperCase();
      const id = cm[1].toLowerCase();
      if (seen.has(id)) warnings.push(`${label} appears more than once.`);
      seen.add(id);
      const app: OscalProp[] = [];
      const unknown: string[] = [];
      for (const v of cm[4].split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean)) {
        if ((CLASSIFICATIONS as readonly string[]).includes(v)) app.push({ name: "applicability", ns: ISM_NS, value: v });
        else unknown.push(v);
      }
      if (unknown.length) warnings.push(`${label} has applicability the parser does not know: ${unknown.join(", ")}.`);
      if (!app.length) warnings.push(`${label} has no applicability.`);
      const upd = cm[3];
      ctrl = {
        id,
        kind: "control",
        props: [
          { name: "revision", ns: ISM_NS, value: cm[2] },
          { name: "updated", ns: ISM_NS, value: upd[0].toUpperCase() + upd.slice(1).toLowerCase() },
          ...app,
        ],
        lines: [],
      };
      continue;
    }

    if (inPrinciples()) {
      const pm = line.match(PRINCIPLE_LINE);
      if (pm) {
        flushControl();
        flushOverview();
        const label = `${pm[1]}-${pm[2]}`;
        const id = `ism-principle-${pm[1].toLowerCase()}-${pm[2]}`;
        if (seen.has(id)) warnings.push(`${label} appears more than once.`);
        seen.add(id);
        ctrl = {
          id,
          kind: "principle",
          title: normalise(pm[3]),
          props: [{ name: "label", value: label }, ...CLASSIFICATIONS.map((c) => ({ name: "applicability", ns: ISM_NS, value: c }))],
          lines: [pm[4]],
        };
        continue;
      }
    }

    // A control line is always followed by its statement, and a statement runs on until a sentence ends.
    if (ctrl && !BULLET.test(line)) {
      const last = ctrl.lines[ctrl.lines.length - 1];
      if (last === undefined || (!BULLET.test(last) && !ENDS_SENTENCE.test(last))) {
        if (last === undefined) ctrl.lines.push(line);
        else ctrl.lines[ctrl.lines.length - 1] = `${last} ${line}`;
        continue;
      }
    }

    if (section && !inTerminology() && looksLikeHeading(line)) {
      if (SECTION_SUBHEADINGS.has(line)) {
        // "Context" and "Further information" belong to the section, as in ASD's OSCAL.
        closeTopic();
        overview.push(`# ${line}`);
        continue;
      }
      closeTopic();
      path[2] += 1;
      topic = { title: line, props: [{ name: "sort-id", value: sortId([path[0], path[1], path[2]]) }] };
      (section.groups ||= []).push(topic);
      stats.topics++;
      continue;
    }

    if (ctrl) {
      const last = ctrl.lines[ctrl.lines.length - 1] ?? "";
      const listOpen = /:$/.test(last) || (BULLET.test(last) && !/\.$/.test(last));
      if (ctrl.kind === "principle" ? !BULLET.test(line) || listOpen && !PRINCIPLE_LINE.test(line) : (!last || listOpen && BULLET.test(line))) {
        ctrl.lines.push(line);
        continue;
      }
      // The statement has ended: what follows is prose of the topic.
      flushControl();
    }
    overview.push(line);
  }
  closeTopic();
  flushOverview();

  if (tocPtr < toc.length) warnings.push(`Not found in the body: ${toc.slice(tocPtr).map((t) => `"${t}"`).join(", ")}.`);
  if (stats.controls === 0) throw new IsmParseError("No ISM controls were found. Is this the Information security manual?");

  const version = published?.version ?? (releaseLabel ? releaseLabel.replace(/[^A-Za-z0-9]+/g, "-") : "imported");
  const now = new Date().toISOString();
  const partyUuid = uuid();
  const props: OscalProp[] = [{ name: "source", ns: IMPORT_NS, value: "pdf-import" }];
  if (releaseLabel) props.push({ name: "release", ns: IMPORT_NS, value: releaseLabel });
  if (opts.sourceName) props.push({ name: "source-file", ns: IMPORT_NS, value: opts.sourceName.slice(0, 200) });

  const catalog: Catalog = {
    uuid: uuid(),
    metadata: {
      title: "Information security manual",
      published: published ? `${published.iso}T00:00:00Z` : now,
      "last-modified": now,
      version,
      "oscal-version": "1.1.2",
      props,
      remarks:
        "Generated from the published ISM PDF by NISM's OSCAL viewer, not by ASD. " +
        "Essential Eight maturity levels, links to resources and ASD's UUIDs are not in the PDF, so they are not here. " +
        "Replace it with ASD's OSCAL release once that is published.",
      roles: [{ id: "prepared-by", title: "Document creator" }],
      parties: [{
        uuid: partyUuid,
        type: "organization",
        name: "Australian Signals Directorate",
        "short-name": "ASD",
        links: [{ href: "https://www.cyber.gov.au", rel: "homepage" }],
      }],
      "responsible-parties": [{ "role-id": "prepared-by", "party-uuids": [partyUuid] }],
    },
    groups: chapters,
  };

  return { catalog, fileName: `ISM_catalog_v${version}.json`, stats, warnings: warnings.slice(0, 200) };
}

/** Every control in a catalog, depth first. Used by tests and the import summary. */
export function flattenControls(groups: Group[] | undefined, trail: string[] = [], out: { control: Control; trail: string[] }[] = []) {
  for (const g of groups || []) {
    const t = trail.concat(g.title);
    for (const c of g.controls || []) out.push({ control: c, trail: t });
    flattenControls(g.groups, t, out);
  }
  return out;
}


