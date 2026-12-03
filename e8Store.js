const fs = require('fs');
const path = require('path');

const E8_FILE = path.join(__dirname, 'data', 'e8', 'e8_requirements.json');

function loadE8Store() {
  if (!fs.existsSync(E8_FILE)) {
    return { metadata: { total: 0 }, requirements: [], byId: new Map(), getSummary: () => ({}) };
  }

  const raw = JSON.parse(fs.readFileSync(E8_FILE, 'utf8'));
  const strategies = raw.strategies || [];
  const requirements = [];
  const byId = new Map();

  for (const s of strategies) {
    for (const r of (s.requirements || [])) {
      const item = {
        id: r.id.toUpperCase(),
        strategyId: s.id,
        strategyName: s.name,
        level: r.level, // ML1, ML2, ML3
        title: `${s.name} (${r.level})`,
        description: r.text,
      };
      requirements.push(item);
      byId.set(item.id, item);
    }
  }

  return {
    metadata: {
      release: raw.release || '2024',
      title: raw.title || 'ASD Essential Eight Maturity Model',
      totalStrategies: strategies.length,
      totalRequirements: requirements.length,
    },
    strategies,
    requirements,
    byId,
    search: function (filters) {
      const opts = filters || {};
      const strat = (opts.strategy || '').trim().toUpperCase();
      const lvl = (opts.level || '').trim().toUpperCase();
      const q = (opts.q || '').trim().toLowerCase();

      return requirements.filter((r) => {
        if (strat && r.strategyId !== strat && r.strategyName.toUpperCase().indexOf(strat) === -1) return false;
        if (lvl && r.level !== lvl) return false;
        if (q) {
          const hay = [r.id, r.strategyName, r.level, r.description].join(' ').toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });
    },
  };
}

module.exports = { loadE8Store };