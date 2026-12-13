function parseFramework(raw) {
  const f = String(raw || 'ISM').trim().toUpperCase();
  if (f === 'ISO27001' || f === 'ISO27002' || f === 'ISO/IEC27001' || f === 'ISO/IEC27002') return 'ISO';
  if (f === 'NIST800-207' || f === 'NIST-800-207' || f === 'SP800-207' || f === 'ZERO-TRUST' || f === 'ZEROTRUST' || f === '800-207') return 'ZTA';
  if (f === 'OWASP-ASVS' || f === 'OWASPASVS' || f === 'OWASP') return 'ASVS';
  if (f === 'CIS-V8' || f === 'CISV8' || f === 'CIS-CONTROLS' || f === 'CISCONTROLS') return 'CIS';
  if (['PSPF', 'NIST', 'E8', 'DISP', 'FIPS', 'AESCSF', 'NATO', 'MITRE', 'IRAP', 'SOC2', 'CPS234', 'ISO', 'ZTA', 'ASVS', 'CIS'].includes(f)) return f;
  return 'ISM';
}

function loadFrameworkItems(framework, releaseQuery, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore) {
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
    const rel = e8Store && (e8Store.getRelease ? e8Store.getRelease(releaseQuery) : e8Store);
    if (!rel || !rel.requirements || !rel.requirements.length) return { error: 'E8 / ASD Essentials release not found' };
    return {
      release: rel.metadata.release,
      items: rel.requirements.map((r) => {
        if (r.frameworkType === 'ASD_ESSENTIALS') {
          return {
            id: r.id,
            label: r.id,
            title: r.title,
            revision: 2,
            updated: rel.metadata.release,
            guideline: r.domainName,
            section: `${r.chapter} • ${r.phase}`,
            topic: `${r.function} — ${r.principle}`,
            applicability: [r.chapter],
            maturityLevels: [r.phase],
            useSystemScope: false,
            description: r.description,
          };
        }
        return {
          id: r.id,
          label: r.id,
          title: r.title,
          revision: 1,
          updated: rel.metadata.release,
          guideline: r.strategyName,
          section: r.level,
          topic: null,
          applicability: ['NC', 'OS', 'P', 'S', 'TS'],
          maturityLevels: [r.level],
          useSystemScope: false,
          description: r.description,
        };
      }),
    };
  }

  if (framework === 'DISP') {
    if (!dispStore || !dispStore.requirements || !dispStore.requirements.length) return { error: 'DISP dataset not found' };
    return {
      release: dispStore.metadata.release,
      items: dispStore.requirements.map((r) => ({
        id: r.id,
        label: r.id,
        title: r.title,
        revision: 1,
        updated: dispStore.metadata.release,
        guideline: r.pillarName,
        section: r.level,
        topic: null,
        applicability: ['P', 'S', 'TS'],
        maturityLevels: [],
        useSystemScope: false,
        description: r.description,
      })),
    };
  }

  if (framework === 'FIPS') {
    const rel = fipsStore && fipsStore.getRelease(releaseQuery);
    if (!rel) return { error: 'FIPS release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 1,
        updated: rel.metadata.release,
        guideline: c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['All'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }

  if (framework === 'AESCSF') {
    const rel = aescsfStore && aescsfStore.getRelease(releaseQuery);
    if (!rel) return { error: 'AESCSF release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 2,
        updated: rel.metadata.release,
        guideline: c.domainName,
        section: `${c.type} (${c.mil})`,
        topic: c.objective || null,
        applicability: c.profiles && c.profiles.length ? c.profiles : ['SP-1'],
        maturityLevels: [c.mil],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }

  if (framework === 'NATO') {
    const rel = natoStore && natoStore.getRelease(releaseQuery);
    if (!rel) return { error: 'NATO release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 1,
        updated: rel.metadata.release,
        guideline: c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['All Classifications'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }

  if (framework === 'MITRE') {
    const rel = mitreStore && mitreStore.getRelease(releaseQuery);
    if (!rel) return { error: 'MITRE release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 1,
        updated: rel.metadata.release,
        guideline: c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['Enterprise'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }

  if (framework === 'IRAP') {
    const rel = irapStore && irapStore.getRelease(releaseQuery);
    if (!rel) return { error: 'IRAP release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 1,
        updated: rel.metadata.release,
        guideline: c.standardName || c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['All Classifications'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }

  if (framework === 'SOC2') {
    const rel = soc2Store && soc2Store.getRelease(releaseQuery);
    if (!rel) return { error: 'SOC 2 release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 2,
        updated: rel.metadata.release,
        guideline: c.standardName || c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['Security (Common Criteria)'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }

  if (framework === 'CPS234') {
    const rel = cps234Store && cps234Store.getRelease(releaseQuery);
    if (!rel) return { error: 'APRA CPS 234 release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 1,
        updated: rel.metadata.release,
        guideline: c.standardName || c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['All APRA-Regulated Entities'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }

  if (framework === 'ISO') {
    const rel = isoStore && isoStore.getRelease(releaseQuery);
    if (!rel) return { error: 'ISO 27001 / ISO 27002 release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 1,
        updated: rel.metadata.release,
        guideline: c.standardName || c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['ISO/IEC 27001:2022'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }

  if (framework === 'ZTA') {
    const rel = ztaStore && ztaStore.getRelease(releaseQuery);
    if (!rel) return { error: 'NIST SP 800-207 (ZTA) release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 1,
        updated: rel.metadata.release,
        guideline: c.standardName || c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['Zero Trust Architecture'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }
  if (framework === 'ASVS') {
    const rel = asvsStore && asvsStore.getRelease(releaseQuery);
    if (!rel) return { error: 'OWASP ASVS release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 1,
        updated: rel.metadata.release,
        guideline: c.standardName || c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['L1', 'L2', 'L3'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
    };
  }
  if (framework === 'CIS') {
    const rel = cisStore && cisStore.getRelease(releaseQuery);
    if (!rel) return { error: 'CIS Controls v8 release not found' };
    return {
      release: rel.metadata.release,
      items: rel.controls.map((c) => ({
        id: c.id,
        label: c.id,
        title: c.title || null,
        revision: 8,
        updated: rel.metadata.release,
        guideline: c.standardName || c.standard,
        section: c.category,
        topic: c.section || null,
        applicability: c.levels && c.levels.length ? c.levels : ['IG1', 'IG2', 'IG3'],
        maturityLevels: [],
        useSystemScope: false,
        description: c.description,
      })),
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

function findFrameworkControl(framework, releaseQuery, rawId, store, pspfStore, nistStore, e8Store, dispStore, fipsStore, aescsfStore, natoStore, mitreStore, irapStore, soc2Store, cps234Store, isoStore, ztaStore, asvsStore, cisStore) {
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

  if (framework === 'E8') {
    const rel = e8Store && (e8Store.getRelease ? e8Store.getRelease(releaseQuery) : e8Store);
    let item = rel && (rel.findById ? rel.findById(rawId) : rel.byId.get(String(rawId || '').trim().toUpperCase()));
    if (!item && e8Store && e8Store.findById) {
      item = e8Store.findById(rawId);
    }
    if (!rel && !item) return { error: 'E8 / ASD Essentials release not found' };
    return item ? { control: Object.assign({ revision: item.frameworkType === 'ASD_ESSENTIALS' ? 2 : 1 }, item) } : { error: `E8 / ASD Essentials control ${rawId} not found` };
  }

  if (framework === 'DISP') {
    if (!dispStore || !dispStore.byId) return { error: 'DISP dataset not found' };
    const item = dispStore.byId.get(String(rawId || '').trim().toUpperCase());
    return item ? { control: Object.assign({ revision: 1 }, item) } : { error: `DISP control ${rawId} not found` };
  }

  if (framework === 'FIPS') {
    const rel = fipsStore && fipsStore.getRelease(releaseQuery);
    if (!rel) return { error: 'FIPS release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 1 }, item) } : { error: `FIPS control ${rawId} not found` };
  }

  if (framework === 'AESCSF') {
    const rel = aescsfStore && aescsfStore.getRelease(releaseQuery);
    if (!rel) return { error: 'AESCSF release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 2 }, item) } : { error: `AESCSF control ${rawId} not found` };
  }

  if (framework === 'NATO') {
    const rel = natoStore && natoStore.getRelease(releaseQuery);
    if (!rel) return { error: 'NATO release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 1 }, item) } : { error: `NATO control ${rawId} not found` };
  }

  if (framework === 'MITRE') {
    const rel = mitreStore && mitreStore.getRelease(releaseQuery);
    if (!rel) return { error: 'MITRE release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 1 }, item) } : { error: `MITRE control ${rawId} not found` };
  }

  if (framework === 'IRAP') {
    const rel = irapStore && irapStore.getRelease(releaseQuery);
    if (!rel) return { error: 'IRAP release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 1 }, item) } : { error: `IRAP control ${rawId} not found` };
  }

  if (framework === 'SOC2') {
    const rel = soc2Store && soc2Store.getRelease(releaseQuery);
    if (!rel) return { error: 'SOC 2 release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 2 }, item) } : { error: `SOC 2 criterion ${rawId} not found` };
  }

  if (framework === 'CPS234') {
    const rel = cps234Store && cps234Store.getRelease(releaseQuery);
    if (!rel) return { error: 'APRA CPS 234 release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 1 }, item) } : { error: `APRA CPS 234 paragraph ${rawId} not found` };
  }

  if (framework === 'ISO') {
    const rel = isoStore && isoStore.getRelease(releaseQuery);
    if (!rel) return { error: 'ISO 27001 / ISO 27002 release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 1 }, item) } : { error: `ISO 27001/27002 control ${rawId} not found` };
  }

  if (framework === 'ZTA') {
    const rel = ztaStore && ztaStore.getRelease(releaseQuery);
    if (!rel) return { error: 'NIST SP 800-207 (ZTA) release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 1 }, item) } : { error: `NIST SP 800-207 control ${rawId} not found` };
  }
  if (framework === 'ASVS') {
    const rel = asvsStore && asvsStore.getRelease(releaseQuery);
    if (!rel) return { error: 'OWASP ASVS release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 1 }, item) } : { error: `OWASP ASVS requirement ${rawId} not found` };
  }
  if (framework === 'CIS') {
    const rel = cisStore && cisStore.getRelease(releaseQuery);
    if (!rel) return { error: 'CIS Controls v8 release not found' };
    const item = rel.findById(rawId);
    return item ? { control: Object.assign({ revision: 8 }, item) } : { error: `CIS Control Safeguard ${rawId} not found` };
  }


  const rel = store.getRelease(releaseQuery);
  if (!rel) return { error: 'ISM release not found' };
  const item = rel.findById(rawId);
  return item ? { control: item } : { error: `ISM control ${rawId} not found` };
}

module.exports = { parseFramework, loadFrameworkItems, findFrameworkControl };