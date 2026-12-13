import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ISM_NS, IsmParseError, flattenControls, ismTextToOscal, parsePublished } from "./ismTextToOscal";

// Real ISM wording (December 2026, CC BY 4.0), cut down, with the layout a PDF text
// extract has: CRLF, a trailing space on each wrapped line, running headers and the
// PDF's U+0002 hyphen glyph.
const excerpt = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "__fixtures__/ism-excerpt.txt"), "utf8");

const props = (c: { props?: { name: string; value: string }[] }, name: string) =>
  (c.props ?? []).filter((p) => p.name === name).map((p) => p.value);

describe("ismTextToOscal", () => {
  const result = ismTextToOscal(excerpt, { sourceName: "Information security manual December 2026.pdf" });
  const controls = flattenControls(result.catalog.groups);
  const byId = new Map(controls.map((x) => [x.control.id, x]));

  it("names the release the way ASD and NISM's data folder do", () => {
    expect(result.catalog.metadata.version).toBe("2026.12.3");
    expect(result.catalog.metadata.published).toBe("2026-12-03T00:00:00Z");
    expect(result.fileName).toBe("ISM_catalog_v2026.12.3.json");
    expect(result.catalog.metadata.title).toBe("Information security manual");
    expect(result.catalog.metadata.remarks).toMatch(/not by ASD/);
  });

  it("builds chapters, sections and topics from the table of contents and headings", () => {
    expect(result.catalog.groups!.map((g) => g.title)).toEqual([
      "Cyber security principles",
      "Guidelines for cyber security roles",
      "Guidelines for system hardening",
    ]);
    const hardening = result.catalog.groups![2];
    expect(hardening.groups!.map((g) => g.title)).toEqual(["Operating system hardening", "User application hardening"]);
    expect(hardening.groups![0].groups!.map((g) => g.title)).toEqual(["Hardening operating system configurations", "Application control"]);
    expect(result.stats).toEqual({ chapters: 3, sections: 4, topics: 6, controls: 7, principles: 2 });
    expect(result.warnings).toEqual([]);
  });

  it("gives each control its ISM id, revision, update date and applicability, as ASD's OSCAL does", () => {
    const c = byId.get("ism-1490")!;
    expect(c.trail).toEqual(["Guidelines for system hardening", "Operating system hardening", "Application control"]);
    expect(c.control).toMatchObject({ id: "ism-1490", class: "ISM-control", title: "Control: ism-1490" });
    expect(props(c.control, "revision")).toEqual(["3"]);
    expect(props(c.control, "updated")).toEqual(["Sep-21"]);
    expect(props(c.control, "applicability")).toEqual(["NC", "OS", "P", "S", "TS"]);
    expect(c.control.props!.find((p) => p.name === "revision")!.ns).toBe(ISM_NS);
    expect(c.control.parts).toEqual([{ id: "ism-1490_smt", name: "statement", prose: "Application control is implemented on internet-facing servers." }]);
    expect(props(byId.get("ism-1732")!.control, "applicability")).toEqual(["S", "TS"]);
    expect(props(byId.get("ism-1671")!.control, "applicability")).toEqual(["NC", "OS", "P"]);
  });

  it("joins wrapped lines, across a page break too, and keeps bullet lists as Markdown", () => {
    expect(byId.get("ism-1657")!.control.parts![0].prose).toBe(
      "Application control restricts the execution of executables, libraries, scripts, installers, compiled HTML, HTML applications and control panel applets to an organisation-approved set.",
    );
    expect(byId.get("ism-1732")!.control.parts![0].prose).toBe(
      "Intrusion remediation activities are coordinated to minimise opportunities for re-compromise of a system.",
    );
    expect(byId.get("ism-1491")!.control.parts![0].prose).toBe(
      "Unprivileged human users are prevented from running script execution engines, including:\n\n" +
        "- Windows Script Host (cscript.exe and wscript.exe)\n" +
        "- PowerShell (powershell.exe, powershell_ise.exe and pwsh.exe)\n" +
        "- Microsoft Hypertext Markup Language (HTML) Application Host (mshta.exe).",
    );
  });

  it("puts topic prose in the topic's overview, and Context and Further information in the section's", () => {
    const appControl = result.catalog.groups![2].groups![0].groups![1];
    expect(appControl.parts![0].name).toBe("overview");
    expect(appControl.parts![0].prose).toMatch(/^Application control can be an effective way .* abuse legitimate applications\.$/);
    const ciso = result.catalog.groups![1].groups![0];
    expect(ciso.parts![0].prose).toMatch(/^# Context\n\nThe role of the chief information security officer/);
    expect(ciso.parts![0].prose).toMatch(/# Further information\n\nFurther information on responding to cyber security incidents can be found in the ‘Managing cyber security incidents’ section/);
    // The paragraph after the control is not swallowed into its statement.
    expect(byId.get("ism-0714")!.control.parts![0].prose).toBe("A CISO is appointed to provide cyber security leadership and guidance for their organisation (covering IT and OT).");
  });

  it("turns the cyber security principles into ISM-principle controls", () => {
    const p = byId.get("ism-principle-gov-08")!.control;
    expect(p).toMatchObject({ class: "ISM-principle", title: "Executive artificial intelligence accountability" });
    expect(props(p, "label")).toEqual(["GOV-08"]);
    expect(p.parts![0].prose).toBe(
      "The board of directors or executive committee is accountable for ensuring that artificial intelligence is secure, controllable, human-supervised and used in an ethical and accountable manner.",
    );
  });

  it("gives every group and control a sort-id in ASD's form", () => {
    expect(props(result.catalog.groups![2], "sort-id")).toEqual(["catalog[1].group[03]"]);
    expect(props(byId.get("ism-0843")!.control, "sort-id")).toEqual(["catalog[1].group[03].group[1].group[2].control[01]"]);
  });

  it("parses the same text without the trailing spaces a PDF reader may drop", () => {
    const stripped = excerpt.replace(/[ \t]+(\r?\n)/g, "$1");
    const again = ismTextToOscal(stripped);
    const ids = flattenControls(again.catalog.groups).map((x) => x.control.id);
    expect(ids).toEqual(controls.map((x) => x.control.id));
    for (const { control } of flattenControls(again.catalog.groups)) {
      expect(control.parts![0].prose).toBe(byId.get(control.id)!.control.parts![0].prose);
    }
  });

  it("refuses text that is not an ISM", () => {
    expect(() => ismTextToOscal("")).toThrow(IsmParseError);
    expect(() => ismTextToOscal("Quarterly report\nRevenue went up.")).toThrow(/table of contents/);
    const noControls = excerpt.replace(/^Control: .*$/gm, "");
    expect(() => ismTextToOscal(noControls)).toThrow(/No ISM controls/);
  });

  it("refuses text far larger than an ISM", () => {
    expect(() => ismTextToOscal("x".repeat(8_000_001))).toThrow(/larger than an ISM/);
  });

  it("warns about duplicate controls and applicability it does not know", () => {
    const odd = excerpt.replace(/Applicable: NC, OS, P$/m, "Applicable: NC, OS, P, XX") +
      "\r\nControl: ISM-1490; Revision: 3; Updated: Sep-21; Applicable: TS\r\nAgain.";
    const r = ismTextToOscal(odd);
    expect(r.warnings).toContain("ISM-1490 appears more than once.");
    expect(r.warnings).toContain("ISM-1671 has applicability the parser does not know: XX.");
  });

  it("treats the text as text: markup in it stays inert prose", () => {
    const hostile = excerpt.replace("Application control is implemented on workstations.", '<img src=x onerror="alert(1)"> [link](javascript:alert(1))');
    const r = ismTextToOscal(hostile);
    const prose = flattenControls(r.catalog.groups).find((x) => x.control.id === "ism-0843")!.control.parts![0].prose;
    // Brackets are escaped as ASD's OSCAL does, so the Markdown renderer shows them rather than making a link.
    expect(prose).toBe('<img src=x onerror="alert(1)"> \\[link\\](javascript:alert(1))');
  });
});

describe("parsePublished", () => {
  it("reads ASD's publication date", () => {
    expect(parsePublished("03 December 2026")).toEqual({ iso: "2026-12-03", version: "2026.12.3" });
    expect(parsePublished("18 June 2026")).toEqual({ iso: "2026-06-18", version: "2026.06.18" });
    expect(parsePublished("sometime")).toBeNull();
    expect(parsePublished("40 June 2026")).toBeNull();
  });
});
