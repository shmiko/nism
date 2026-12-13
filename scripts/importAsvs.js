#!/usr/bin/env node
/**
 * Converts the official OWASP ASVS JSON export into data/asvs/asvs_<version>.json,
 * the shape frameworks/shapes.js (standards) reads.
 *
 *   node scripts/importAsvs.js <path to OWASP_Application_Security_Verification_Standard_5.0.0_en.json>
 *
 * Source: https://github.com/OWASP/ASVS/raw/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.json
 * The ASVS is published by the OWASP Foundation under CC BY-SA 4.0; the converted
 * file keeps the requirement text unchanged and records its source and licence.
 *
 * Each requirement's "L" is the lowest level it applies at. Levels are cumulative
 * (an L1 requirement is also required at L2 and L3), so "levels" lists every level
 * the requirement belongs to.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const src = process.argv[2];
if (!src) {
  console.error('Usage: node scripts/importAsvs.js <official ASVS JSON>');
  process.exit(1);
}
const bytes = fs.readFileSync(src);
const raw = JSON.parse(bytes.toString('utf8'));
const version = String(raw.Version || '').trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Unexpected ASVS version "${raw.Version}"`);

const LEVELS = ['L1', 'L2', 'L3'];
const standards = (raw.Requirements || []).map((ch) => {
  const counts = { 1: 0, 2: 0, 3: 0 };
  const requirements = [];
  for (const sec of ch.Items || []) {
    for (const r of sec.Items || []) {
      const lowest = parseInt(r.L, 10);
      if (![1, 2, 3].includes(lowest)) throw new Error(`${r.Shortcode}: unexpected level "${r.L}"`);
      counts[lowest] += 1;
      requirements.push({
        id: String(r.Shortcode).trim(),
        category: String(sec.Name).trim(),
        section: String(sec.Shortcode).trim(),
        title: String(sec.Name).trim(),
        level: `L${lowest}`,
        levels: LEVELS.slice(lowest - 1),
        description: String(r.Description).trim(),
        references: `OWASP ASVS ${version} ${String(r.Shortcode).trim()}`,
      });
    }
  }
  const total = counts[1] + counts[2] + counts[3];
  return {
    code: String(ch.Shortcode).trim(),
    name: String(ch.Name).trim(),
    summary: `${total} requirements. Level 1: ${counts[1]}; Level 2: ${counts[1] + counts[2]}; Level 3: all ${total}.`,
    requirements,
  };
});

const out = {
  release: version,
  title: `OWASP ASVS ${version} — Application Security Verification Standard`,
  source: {
    url: `https://github.com/OWASP/ASVS/raw/v${version}/5.0/docs_en/${path.basename(src)}`,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    licence: 'CC BY-SA 4.0, OWASP Foundation (https://creativecommons.org/licenses/by-sa/4.0/)',
  },
  standards,
};
const dest = path.join(__dirname, '..', 'data', 'asvs', `asvs_${version}.json`);
fs.writeFileSync(dest, JSON.stringify(out, null, 2) + '\n');
const n = standards.reduce((s, c) => s + c.requirements.length, 0);
console.log(`Wrote ${dest}: ${standards.length} chapters, ${n} requirements.`);
