function buildParamMap(params, parentMap) {
  const map = new Map(parentMap || []);
  for (const p of params || []) {
    if (!p || !p.id) continue;
    let text = '';
    if (Array.isArray(p.values) && p.values.length) {
      text = p.values.join(', ');
    } else if (p.select && Array.isArray(p.select.choice) && p.select.choice.length) {
      const howMany = p.select['how-many'] === 'one-or-more' ? 'one or more' : 'one';
      text = `[Selection (${howMany}): ${p.select.choice.join('; ')}]`;
    } else if (p.label) {
      text = `[Assignment: ${p.label}]`;
    } else {
      text = `[${p.id}]`;
    }
    map.set(String(p.id).toLowerCase(), text);
  }
  return map;
}

function resolveParams(text, paramMap) {
  return String(text || '').replace(/\{\{\s*insert:\s*param,\s*([^}\s]+)\s*\}\}/gi, (_, pid) => {
    return paramMap.get(String(pid).toLowerCase()) || `[${pid}]`;
  });
}

function collectStatementLines(parts, paramMap, depth) {
  const lines = [];
  const indent = depth > 0 ? '  '.repeat(depth) : '';
  for (const part of parts || []) {
    let label = '';
    for (const pr of part.props || []) {
      if (pr && String(pr.name).toLowerCase() === 'label' && pr.value) {
        label = String(pr.value).trim() + ' ';
        break;
      }
    }
    if (part.prose) {
      lines.push(indent + label + resolveParams(part.prose.trim(), paramMap));
    }
    if (Array.isArray(part.parts) && part.parts.length) {
      lines.push.apply(lines, collectStatementLines(part.parts, paramMap, depth + 1));
    }
  }
  return lines;
}

function getProp(props, name) {
  for (const p of props || []) {
    if (p && String(p.name).toLowerCase() === name) return String(p.value || '').trim();
  }
  return '';
}

function parseNistControl(ctrl, familyTitle, parentParamMap, parentId, out) {
  const paramMap = buildParamMap(ctrl.params, parentParamMap);
  const id = String(ctrl.id || '').trim().toUpperCase();
  const label = getProp(ctrl.props, 'label') || id;
  const sortId = getProp(ctrl.props, 'sort-id') || id;
  const status = getProp(ctrl.props, 'status') || null;

  const parts = ctrl.parts || [];
  const stmtParts = parts.filter((p) => p.name === 'statement');
  const guidParts = parts.filter((p) => p.name === 'guidance');

  const description = collectStatementLines(stmtParts, paramMap, 0).join('\n');
  const guidance = collectStatementLines(guidParts, paramMap, 0).join('\n') || null;

  out.push({
    id,
    label: label.toUpperCase(),
    sortId,
    parentId: parentId || null,
    isEnhancement: Boolean(parentId),
    title: ctrl.title || label || id,
    family: familyTitle || 'General',
    status,
    baselines: [],
    description: description || (status ? `[${status}]` : ''),
    guidance,
  });

  if (Array.isArray(ctrl.controls)) {
    for (const enh of ctrl.controls) {
      parseNistControl(enh, familyTitle, paramMap, label.toUpperCase(), out);
    }
  }
}

function detectBaselineName(filename, title) {
  const s = (String(filename || '') + ' ' + String(title || '')).toLowerCase();
  if (/privacy/.test(s)) return 'PRIVACY';
  if (/high/.test(s)) return 'HIGH';
  if (/moderate/.test(s)) return 'MODERATE';
  if (/low/.test(s)) return 'LOW';
  return null;
}

function extractBaselineIds(json, filename) {
  const root = json.profile || json.catalog || json;
  const meta = root.metadata || {};
  const name = detectBaselineName(filename, meta.title);
  if (!name) return null;

  const ids = new Set();
  if (json.profile) {
    for (const imp of json.profile.imports || []) {
      for (const inc of imp['include-controls'] || []) {
        for (const cid of inc['with-ids'] || []) ids.add(String(cid).trim().toUpperCase());
      }
    }
  } else {
    const tmp = [];
    for (const g of root.groups || []) {
      for (const c of g.controls || []) parseNistControl(c, g.title, null, null, tmp);
    }
    for (const c of tmp) ids.add(c.id);
  }
  return { name, ids };
}

function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  return '"' + String(val).replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
}

function buildNistCsv(rows) {
  const headers = ['ID', 'Label', 'Title', 'Family', 'Baselines', 'Description'];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push([
      csvEscape(r.id), csvEscape(r.label), csvEscape(r.title),
      csvEscape(r.family), csvEscape((r.baselines || []).join('; ')), csvEscape(r.description),
    ].join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

module.exports = { buildParamMap, parseNistControl, extractBaselineIds, buildNistCsv };