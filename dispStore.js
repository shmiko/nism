const fs = require('fs');
const path = require('path');

const DISP_FILE = path.join(__dirname, 'data', 'disp', 'disp_requirements.json');

function loadDispStore() {
  if (!fs.existsSync(DISP_FILE)) {
    return { metadata: { total: 0 }, requirements: [], byId: new Map() };
  }

  const raw = JSON.parse(fs.readFileSync(DISP_FILE, 'utf8'));
  const pillars = raw.pillars || [];
  const requirements = [];
  const byId = new Map();

  for (const p of pillars) {
    for (const r of (r_list = p.requirements || [])) {
      const item = {
        id: r.id.toUpperCase(),
        pillarCode: p.code,
        pillarName: p.name,
        level: r.level, // Entry, Level 1, Level 2, Level 3
        title: r.title,
        description: r.description,
      };
      requirements.push(item);
      byId.set(item.id, item);
    }
  }

  return {
    metadata: {
      release: raw.release || '2024',
      title: raw.title || 'Defence Industry Security Program (DISP)',
      totalPillars: pillars.length,
      totalRequirements: requirements.length,
    },
    pillars,
    requirements,
    byId,
    search: function (filters) {
      const opts = filters || {};
      const pillar = (opts.pillar || '').trim().toUpperCase();
      const lvl = (opts.level || '').trim();
      const q = (opts.q || '').trim().toLowerCase();

      return requirements.filter((r) => {
        if (pillar && r.pillarCode !== pillar && r.pillarName.toUpperCase().indexOf(pillar) === -1) return false;
        if (lvl && r.level.toLowerCase() !== lvl.toLowerCase()) return false;
        if (q) {
          const hay = [r.id, r.pillarName, r.level, r.title, r.description].join(' ').toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });
    },
  };
}

module.exports = { loadDispStore };