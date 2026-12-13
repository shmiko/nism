// The two JSON file shapes the catalogues use. A shape turns a parsed file into
// items and grouped metadata, says which query parameters filter the list, and
// writes the CSV export.
//
//   standards: { standards: [{ code, name, summary, requirements: [...] }] }
//              filters: standard, category (contains), level
//   domains:   { domains: [{ code, name, summary, requirements: [...] }] }   (AESCSF)
//              filters: domain, mil, profile, type

const { csvEscape } = require('../csvSafe');

const upper = (v) => (v || '').trim().toUpperCase();
const lower = (v) => (v || '').trim().toLowerCase();

function toCsv(headers, rows, cells) {
  const lines = [headers.join(',')];
  for (const r of rows) lines.push(cells(r).map(csvEscape).join(','));
  return '﻿' + lines.join('\r\n');
}

/**
 * @param {object} opts
 * @param {string[]} opts.defaultLevels levels for a requirement that lists none
 * @param {string} opts.groupHeader CSV header for the standard column (e.g. 'Standard', 'Tactic')
 * @param {string} opts.levelsHeader CSV header for the levels column (e.g. 'Levels', 'Attributes')
 * @param {boolean} [opts.primaryLevel] also give each item a single `level` (ASVS)
 * @param {boolean} [opts.sortLevels] sort metadata.levels (ASVS)
 */
function standards(opts) {
  return {
    metadataRoute: 'standards',
    metadataKeys: ['standards', 'categories', 'levels'],
    filters: [
      { param: 'standard', read: upper, test: (c, v) => c.standard.toUpperCase() === v },
      { param: 'category', read: lower, test: (c, v) => c.category.toLowerCase().indexOf(v) !== -1 },
      { param: 'level', read: lower, test: (c, v) => c.levels.some((l) => l.toLowerCase() === v) },
    ],

    parse(raw) {
      const list = Array.isArray(raw.standards) ? raw.standards : [];
      const standardCounts = new Map();
      const categoryCounts = new Map();
      const levelSet = new Set();
      const items = [];

      for (const s of list) {
        const stdCode = String(s.code || '').trim();
        const stdName = String(s.name || stdCode).trim();
        const stdSummary = String(s.summary || '').trim();
        if (!standardCounts.has(stdCode)) {
          standardCounts.set(stdCode, { code: stdCode, name: stdName, summary: stdSummary, count: 0 });
        }

        for (const r of s.requirements || []) {
          const levels = Array.isArray(r.levels) && r.levels.length ? r.levels.map((l) => String(l).trim()) : opts.defaultLevels.slice();
          const item = {
            id: String(r.id || '').trim().toUpperCase(),
            standard: stdCode,
            standardName: stdName,
            category: String(r.category || 'General').trim(),
            section: String(r.section || '').trim(),
            title: String(r.title || '').trim(),
          };
          if (opts.primaryLevel) item.level = r.level ? String(r.level).trim() : levels[0];
          item.levels = levels;
          item.description = String(r.description || '').trim();
          item.guidance = r.guidance ? String(r.guidance).trim() : null;
          item.references = r.references ? String(r.references).trim() : null;
          if (!item.id) continue;
          items.push(item);
        }
      }

      return {
        items,
        count(item) {
          standardCounts.get(item.standard).count += 1;
          if (!categoryCounts.has(item.category)) {
            categoryCounts.set(item.category, { category: item.category, standard: item.standard, count: 0 });
          }
          categoryCounts.get(item.category).count += 1;
          for (const lvl of item.levels) levelSet.add(lvl);
        },
        metadata() {
          const levels = Array.from(levelSet);
          return {
            standards: Array.from(standardCounts.values()),
            categories: Array.from(categoryCounts.values()),
            levels: opts.sortLevels ? levels.sort() : levels,
          };
        },
      };
    },

    searchFields: (item) => [item.id, item.standard, item.standardName, item.category, item.section, item.title, item.description, item.guidance, item.references],

    csv(rows) {
      return toCsv(
        ['ID', opts.groupHeader, 'Category', 'Section', opts.levelsHeader, 'Title', 'Description', 'Guidance', 'References'],
        rows,
        (r) => [r.id, r.standard, r.category, r.section, (r.levels || []).join('; '), r.title, r.description, r.guidance, r.references]
      );
    },
  };
}

/** AESCSF: domains with maturity indicator levels (MIL) and security profiles. */
function domains() {
  return {
    metadataRoute: 'domains',
    metadataKeys: ['domains', 'mils', 'profiles'],
    filters: [
      { param: 'domain', read: upper, test: (c, v) => c.domain.toUpperCase() === v },
      { param: 'mil', read: upper, test: (c, v) => c.mil.toUpperCase() === v },
      { param: 'profile', read: upper, test: (c, v) => c.profiles.some((p) => p.toUpperCase() === v) },
      { param: 'type', read: lower, test: (c, v) => c.type.toLowerCase() === v },
    ],

    parse(raw) {
      const list = Array.isArray(raw.domains) ? raw.domains : [];
      const domainCounts = new Map();
      const milSet = new Set();
      const profileSet = new Set();
      const items = [];

      for (const d of list) {
        const domCode = String(d.code || '').trim().toUpperCase();
        const domName = String(d.name || domCode).trim();
        const domSummary = String(d.summary || '').trim();
        if (!domainCounts.has(domCode)) {
          domainCounts.set(domCode, { code: domCode, name: domName, summary: domSummary, count: 0 });
        }

        for (const r of d.requirements || []) {
          const profiles = Array.isArray(r.profiles) && r.profiles.length ? r.profiles.map((p) => String(p).trim().toUpperCase()) : ['SP-1'];
          const item = {
            id: String(r.id || '').trim().toUpperCase(),
            domain: domCode,
            domainName: domName,
            type: String(r.type || 'Practice').trim(),
            objective: String(r.objective || '').trim(),
            mil: String(r.mil || 'MIL-1').trim().toUpperCase(),
            profiles,
            title: String(r.title || '').trim(),
            description: String(r.description || '').trim(),
            guidance: r.guidance ? String(r.guidance).trim() : null,
            references: r.references ? String(r.references).trim() : null,
          };
          if (!item.id) continue;
          items.push(item);
        }
      }

      return {
        items,
        count(item) {
          domainCounts.get(item.domain).count += 1;
          milSet.add(item.mil);
          for (const p of item.profiles) profileSet.add(p);
        },
        metadata() {
          return {
            domains: Array.from(domainCounts.values()),
            mils: Array.from(milSet).sort(),
            profiles: Array.from(profileSet).sort(),
          };
        },
      };
    },

    searchFields: (item) => [item.id, item.domain, item.domainName, item.type, item.objective, item.mil, item.profiles.join(' '), item.title, item.description, item.guidance, item.references],

    csv(rows) {
      return toCsv(
        ['ID', 'Domain', 'DomainName', 'Type', 'Objective', 'MIL', 'SecurityProfiles', 'Title', 'Description', 'Guidance', 'References'],
        rows,
        (r) => [r.id, r.domain, r.domainName, r.type, r.objective, r.mil, (r.profiles || []).join('; '), r.title, r.description, r.guidance, r.references]
      );
    },
  };
}

module.exports = { standards, domains };
