function parseFramework(raw) {
  const f = String(raw || 'ISM').trim().toUpperCase();
  if (['PSPF', 'NIST', 'E8', 'DISP'].includes(f)) return f;
  return 'ISM';
}

function loadFrameworkItems(framework, releaseQuery, store, pspfStore, nistStore, e8Store, dispStore) {
  if (framework === 'PSPF') {
    const rel = pspfStore && pspfStore.getRelease(releaseQuery);
    if (!rel) return { error: 'PSPF release not found' };
    return {
      release: rel.metadata.release,
      items: rel.requirements.map((r) => ({
        id: r.id,
        label: r.id,
        title: null,
        revision: r.revision,
        updated: r.updated,
        guideline: r.domainLabel,
        section: r.section,
        topic: null,
        applicability: r.markings || ['NC', 'OS', 'P', 'S', 'TS'],
        maturityLevels: [],
        useSystemScope: true,
        description: r.description,
      })),
    };
  }

  if (framework === 'NIST') {
    const rel = nistStore && nistStore.getRelease(releaseQuery);
    if (!rel) return { error: 'NIST release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.label || c.id,
        title: c.title || null,
        revision: 5,
        updated: rel.metadata.release,
        guideline: c.family,
        section: c.isEnhancement ? 'Enhancement' : 'Base Control',
        topic: null,
        applicability: c.baselines && c.baselines.length ? c.baselines : ['ALL'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }

  if (framework === 'E8') {
    return {
      release: e8Store.metadata.release,
      items: e8Store.requirements.map(r => ({
        id: r.id, label: r.id, title: r.title, revision: 1, updated: '2024',
        guideline: r.strategyName, section: r.level, topic: null,
        applicability: ['NC', 'OS', 'P', 'S', 'TS'], maturityLevels: [r.level],
        useSystemScope: false, description: r.description
      }))
    };
  }
  if (framework === 'DISP') {
    return {
      release: dispStore.metadata.release,
      items: dispStore.requirements.map(r => ({
        id: r.id, label: r.id, title: r.title, revision: 1, updated: '2024',
        guideline: r.pillarName, section: r.level, topic: null,
        applicability: ['P', 'S', 'TS'], maturityLevels: [],
        useSystemScope: false, description: r.description
      }))
    };
  }
  
  const rel = store.getRelease(releaseQuery);
  if (!rel) return { error: 'ISM release not found' };
  return {
    release: rel.metadata.release,
    items: rel.controls.map((c) => ({
      id: c.id,
      label: c.id,
      title: null,
      revision: c.revision,
      updated: c.updated,
      guideline: c.guideline,
      section: c.section,
      topic: c.topic,
      applicability: c.applicability || [],
      maturityLevels: c.maturityLevels || [],
      useSystemScope: true,
      description: c.description,
    })),
  };
}

function findFrameworkControl(framework, releaseQuery, rawId, store, pspfStore, nistStore, e8Store, dispStore) {
  if (framework === 'PSPF') {
    const rel = pspfStore && pspfStore.getRelease(releaseQuery);
    if (!rel) return { error: 'PSPF release not found' };
    const item = rel.byId.get(String(rawId || '').trim().toUpperCase());
    return item ? { control: item } : { error: `PSPF item ${rawId} not found` };
  }

  if (framework === 'NIST') {
    const rel = nistStore && nistStore.getRelease(releaseQuery);
    if (!rel) return { error: 'NIST release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 5 }, item) } : { error: `NIST control ${rawId} not found` };
  }
  if (framework === 'E8') return { control: e8Store.byId.get(rawId.toUpperCase()) };
  if (framework === 'DISP') return { control: dispStore.byId.get(rawId.toUpperCase()) };
  
  const rel = store.getRelease(releaseQuery);
  if (!rel) return { error: 'ISM release not found' };
  const item = rel.findById(rawId);
  return item ? { control: item } : { error: `ISM control ${rawId} not found` };
}

module.exports = { parseFramework, loadFrameworkItems, findFrameworkControl };