const CLASSIFICATION_ALIASES = {
  'NC': 'NC',
  'NON-CLASSIFIED': 'NC',
  'NON CLASSIFIED': 'NC',
  'OS': 'OS',
  'OFFICIAL': 'OS',
  'OFFICIAL: SENSITIVE': 'OS',
  'OFFICIAL SENSITIVE': 'OS',
  'P': 'P',
  'PROTECTED': 'P',
  'S': 'S',
  'SECRET': 'S',
  'TS': 'TS',
  'TOP SECRET': 'TS',
  'TOP-SECRET': 'TS',
};

const MATURITY_ALIASES = {
  '1': 'ML1', 'ML1': 'ML1', 'LEVEL 1': 'ML1', 'LEVEL ONE': 'ML1',
  '2': 'ML2', 'ML2': 'ML2', 'LEVEL 2': 'ML2', 'LEVEL TWO': 'ML2',
  '3': 'ML3', 'ML3': 'ML3', 'LEVEL 3': 'ML3', 'LEVEL THREE': 'ML3',
};

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'with', 'that', 'this', 'from', 'not', 'within',
  'their', 'they', 'when', 'where', 'which', 'will', 'all', 'any', 'can', 'has',
  'have', 'into', 'more', 'other', 'such', 'than', 'then', 'there', 'these',
  'those', 'through', 'under', 'upon', 'used', 'using', 'were', 'what', 'who',
  'been', 'being', 'both', 'but', 'each', 'only', 'over', 'should', 'must',
  'may', 'also', 'well', 'before', 'after', 'between', 'during', 'including',
]);

function normalizeClassification(input) {
  if (!input) return null;
  const key = String(input).trim().toUpperCase();
  return CLASSIFICATION_ALIASES[key] || key;
}

function normalizeMaturity(input) {
  if (!input) return null;
  const key = String(input).trim().toUpperCase();
  return MATURITY_ALIASES[key] || key;
}

function collectProse(parts) {
  const lines = [];
  for (const part of parts || []) {
    if (part.prose) lines.push(part.prose.trim());
    if (Array.isArray(part.parts) && part.parts.length > 0) {
      lines.push.apply(lines, collectProse(part.parts));
    }
  }
  return lines;
}

function parseControl(ctrl, groupTrail) {
  const propsMap = {};
  const rawProps = [];

  for (const p of ctrl.props || []) {
    if (!p || !p.name) continue;
    const key = String(p.name).toLowerCase();
    const rawVal = p.value !== undefined && p.value !== null ? p.value : '';
    const val = String(rawVal).trim();
    if (!propsMap[key]) propsMap[key] = [];
    propsMap[key].push(val);
    rawProps.push({ name: p.name, value: val });
  }

  const revRaw = (propsMap['revision'] || propsMap['rev'] || [])[0];
  const revision = revRaw !== undefined && /^\d+$/.test(revRaw) ? Number(revRaw) : (revRaw || null);
  const updated = (propsMap['updated'] || propsMap['last-modified'] || [])[0] || null;

  const appValues = []
    .concat(propsMap['applicability'] || [])
    .concat(propsMap['classification'] || [])
    .concat(propsMap['security-classification'] || [])
    .concat(propsMap['sensitivity'] || []);

  const appSet = new Set();
  for (const v of appValues) {
    for (const item of String(v).split(',')) {
      const cleaned = item.trim();
      if (cleaned) appSet.add(cleaned);
    }
  }

  const parts = ctrl.parts || [];
  const statementParts = parts.filter((p) => p.name === 'statement');
  const guidanceParts = parts.filter((p) => p.name === 'guidance');
  const descriptionLines = statementParts.length > 0 ? collectProse(statementParts) : collectProse(parts);
  const guidanceLines = collectProse(guidanceParts);

  return {
    id: String(ctrl.id || ctrl.title || '').toUpperCase(),
    title: ctrl.title || ctrl.id || '',
    revision,
    updated,
    guideline: groupTrail[0] || null,
    section: groupTrail[1] || null,
    topic: groupTrail[2] || null,
    groupPath: groupTrail,
    applicability: Array.from(appSet),
    description: descriptionLines.join('\n\n'),
    guidance: guidanceLines.join('\n\n') || null,
    props: rawProps,
  };
}

function walkGroups(groups, trail, out) {
  const list = groups || [];
  const currentTrail = trail || [];
  const results = out || [];

  for (const group of list) {
    const nextTrail = group.title ? currentTrail.concat([group.title]) : currentTrail;
    if (Array.isArray(group.controls)) {
      for (const ctrl of group.controls) {
        results.push(parseControl(ctrl, nextTrail));
        if (Array.isArray(ctrl.controls)) {
          walkGroups([{ controls: ctrl.controls }], nextTrail, results);
        }
      }
    }
    if (Array.isArray(group.groups)) {
      walkGroups(group.groups, nextTrail, results);
    }
  }
  return results;
}

function buildTaxonomy(controls) {
  const tree = new Map();
  for (const c of controls) {
    const gName = c.guideline || 'Other';
    const sName = c.section || 'General';
    const tName = c.topic || 'General';

    if (!tree.has(gName)) tree.set(gName, { guideline: gName, controlCount: 0, sections: new Map() });
    const gNode = tree.get(gName);
    gNode.controlCount += 1;

    if (!gNode.sections.has(sName)) gNode.sections.set(sName, { section: sName, controlCount: 0, topics: new Map() });
    const sNode = gNode.sections.get(sName);
    sNode.controlCount += 1;

    if (!sNode.topics.has(tName)) sNode.topics.set(tName, { topic: tName, controlCount: 0 });
    sNode.topics.get(tName).controlCount += 1;
  }

  return Array.from(tree.values()).map((g) => ({
    guideline: g.guideline,
    controlCount: g.controlCount,
    sections: Array.from(g.sections.values()).map((s) => ({
      section: s.section,
      controlCount: s.controlCount,
      topics: Array.from(s.topics.values()),
    })),
  }));
}

function deriveReleaseId(filename, meta) {
  const fileMatch = filename.match(/v?(\d{4})[-_.](\d{1,2})(?:[-_.](\d{1,2}))?/i);
  if (fileMatch) {
    const yr = fileMatch[1];
    const mo = fileMatch[2].padStart(2, '0');
    return fileMatch[3] ? `${yr}-${mo}-${fileMatch[3].padStart(2, '0')}` : `${yr}-${mo}`;
  }
  const modMatch = String(meta['last-modified'] || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (modMatch) return `${modMatch[1]}-${modMatch[2]}-${modMatch[3]}`;
  if (meta.version) return String(meta.version).trim();
  return filename.replace(/\.json$/i, '');
}

function detectE8Level(filename, title) {
  const checkStr = (String(title || '') + ' ' + String(filename || '')).toLowerCase();
  if (!/(e8|essential[\s_-]*eight|ml[\s_-]*[123]|maturity[\s_-]*level)/.test(checkStr)) return null;
  if (/level[\s_-]*(one|1)\b|ml[\s_-]*1\b/.test(checkStr)) return 'ML1';
  if (/level[\s_-]*(two|2)\b|ml[\s_-]*2\b/.test(checkStr)) return 'ML2';
  if (/level[\s_-]*(three|3)\b|ml[\s_-]*3\b/.test(checkStr)) return 'ML3';
  return null;
}

function extractIdsFromProfile(json, filename) {
  const profile = json.profile;
  const meta = profile.metadata || {};
  const level = detectE8Level(filename, meta.title);
  if (!level) return null;

  const idSet = new Set();
  for (const imp of profile.imports || []) {
    for (const inc of imp['include-controls'] || []) {
      for (const cid of inc['with-ids'] || []) {
        idSet.add(String(cid).trim().toUpperCase());
      }
    }
  }
  return { level, title: meta.title || level, filename, version: meta.version || null, controlIds: Array.from(idSet) };
}

function extractIdsFromResolvedE8Catalog(json, filename) {
  const catalog = json.catalog || json;
  const meta = catalog.metadata || {};
  const level = detectE8Level(filename, meta.title);
  if (!level) return null;

  const controls = walkGroups(catalog.groups || [], [], []);
  if (Array.isArray(catalog.controls)) {
    for (const ctrl of catalog.controls) controls.push(parseControl(ctrl, []));
  }
  const idSet = new Set();
  for (const c of controls) if (c.id) idSet.add(c.id);

  return { level, title: meta.title || level, filename, version: meta.version || null, controlIds: Array.from(idSet) };
}

function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  return '"' + String(val).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
}

function buildControlsCsv(rows) {
  const headers = ['ID', 'Revision', 'Updated', 'Guideline', 'Section', 'Topic', 'Applicability', 'MaturityLevels', 'Description'];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push([
      csvEscape(r.id), csvEscape(r.revision), csvEscape(r.updated),
      csvEscape(r.guideline), csvEscape(r.section), csvEscape(r.topic),
      csvEscape((r.applicability || []).join('; ')),
      csvEscape((r.maturityLevels || []).join('; ')),
      csvEscape(r.description),
    ].join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function buildCompareCsv(rows) {
  const headers = [
    'ID', 'Status', 'Guideline', 'Section', 'Topic',
    'NewRevision', 'NewUpdated', 'NewApplicability', 'NewDescription',
    'OldRevision', 'OldUpdated', 'OldApplicability', 'OldDescription',
  ];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push([
      csvEscape(r.id), csvEscape(r.status), csvEscape(r.guideline), csvEscape(r.section), csvEscape(r.topic),
      csvEscape(r.new ? r.new.revision : ''), csvEscape(r.new ? r.new.updated : ''),
      csvEscape(r.new ? r.new.applicability.join('; ') : ''), csvEscape(r.new ? r.new.description : ''),
      csvEscape(r.old ? r.old.revision : ''), csvEscape(r.old ? r.old.updated : ''),
      csvEscape(r.old ? r.old.applicability.join('; ') : ''), csvEscape(r.old ? r.old.description : ''),
    ].join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

module.exports = {
  STOPWORDS,
  normalizeClassification,
  normalizeMaturity,
  parseControl,
  walkGroups,
  buildTaxonomy,
  deriveReleaseId,
  extractIdsFromProfile,
  extractIdsFromResolvedE8Catalog,
  buildControlsCsv,
  buildCompareCsv,
};