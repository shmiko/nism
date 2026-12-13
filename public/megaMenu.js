(function () {
  const { escapeHtml } = window.NismHelpers;

  const PILLARS = [
    {
      id: 'foundational',
      title: '1. Foundational & Governance',
      shortTitle: '1. Foundational & Governance',
      groups: [
        {
          name: 'ISO/IEC 27000 Series',
          items: [
            { id: 'iso-27001', name: 'ISO 27001 (ISMS)', kind: 'Standard', status: 'live', tab: 'iso', badge: 'Live', region: 'Global', authUrl: 'https://www.iso.org/standard/27001', desc: 'International standard specifying requirements for establishing, implementing, maintaining, and continually improving an Information Security Management System (ISMS).', relatedTabs: ['explorer', 'nist'], searchHint: 'ISMS' },
            { id: 'iso-27002', name: 'ISO 27002 (Controls)', kind: 'Standard', status: 'live', tab: 'iso', badge: 'Live', region: 'Global', authUrl: 'https://www.iso.org/standard/75652.html', desc: 'Reference set of generic information security controls and implementation guidance organized across Organisational, People, Physical, and Technological themes.', relatedTabs: ['explorer', 'nist'], searchHint: 'access control' },
            { id: 'iso-27005', name: 'ISO 27005 (InfoSec Risk)', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.iso.org/standard/80585.html', desc: 'Guidance for managing information security risks supporting ISO 27001 requirements.', relatedTabs: ['soa'], searchHint: 'risk' },
            { id: 'iso-27017', name: 'ISO 27017 / 27018 (Cloud)', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.iso.org/standard/43757.html', desc: 'Cloud service security controls (27017) and protection of Personally Identifiable Information (PII) in public clouds (27018).', relatedTabs: ['e8', 'explorer'], searchHint: 'cloud' },
            { id: 'iso-27701', name: 'ISO 27701 (Privacy/PIMS)', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.iso.org/standard/71670.html', desc: 'Privacy Information Management System (PIMS) extension to ISO 27001 and ISO 27002 for PII controllers and processors.', relatedTabs: ['nist'] },
          ],
        },
        {
          name: 'NIST Ecosystem',
          items: [
            { id: 'nist-csf', name: 'NIST CSF 2.0', kind: 'Framework', status: 'planned', region: 'US / Global', authUrl: 'https://www.nist.gov/cyberframework', desc: 'Govern, Identify, Protect, Detect, Respond, Recover cybersecurity outcomes framework.', relatedTabs: ['nist', 'e8'], searchHint: 'Govern' },
            { id: 'nist-800-53', name: 'NIST SP 800-53 (Catalog)', kind: 'Standard', status: 'live', tab: 'nist', region: 'US / Global', badge: 'Live' },
            { id: 'nist-800-171', name: 'NIST SP 800-171 (CUI)', kind: 'Standard', status: 'planned', region: 'US', authUrl: 'https://csrc.nist.gov/pubs/sp/800/171/r3/final', desc: 'Protecting Controlled Unclassified Information (CUI) in non-federal systems and organizations.', relatedTabs: ['nist', 'fips'], searchHint: 'CUI' },
            { id: 'nist-ai-rmf', name: 'NIST AI RMF 1.0', kind: 'Framework', status: 'planned', region: 'US / Global', authUrl: 'https://www.nist.gov/itl/ai-risk-management-framework', desc: 'Artificial Intelligence Risk Management Framework for trustworthy AI design, deployment, and governance.', relatedTabs: ['nist'] },
          ],
        },
        {
          name: 'Enterprise GRC & Audit',
          items: [
            { id: 'cobit-2019', name: 'COBIT 2019', kind: 'Framework', status: 'planned', region: 'Global', authUrl: 'https://www.isaca.org/resources/cobit', desc: 'ISACA framework for governance and management of enterprise information and technology.', relatedTabs: ['soa'] },
            { id: 'coso-erm', name: 'COSO ERM', kind: 'Framework', status: 'planned', region: 'Global', authUrl: 'https://www.coso.org/erm', desc: 'Enterprise Risk Management integrating strategy and performance.', relatedTabs: ['soa'] },
            { id: 'iso-31000', name: 'ISO 31000 (Risk)', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.iso.org/iso-31000-risk-management.html', desc: 'Principles, framework, and process for enterprise risk management.', relatedTabs: ['soa'], searchHint: 'risk' },
            { id: 'iso-22301', name: 'ISO 22301 (BCM)', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.iso.org/standard/75106.html', desc: 'Business Continuity Management Systems (BCMS) requirements for operational resilience and recovery.', relatedTabs: ['explorer', 'nist'], searchHint: 'backup' },
            { id: 'aicpa-soc', name: 'AICPA SOC 2 (Trust Services)', kind: 'Standard', status: 'live', tab: 'soc2', region: 'US / Global', badge: 'Live' },
            { id: 'nato-cm49', name: 'NATO C-M(2002)49 & AC/322 (CIS Security)', kind: 'Policy', status: 'live', tab: 'nato', region: 'NATO / Global', badge: 'Live' },
            { id: 'nato-cdc', name: 'NATO CDC & Cyber Defence Policy', kind: 'Policy', status: 'live', tab: 'nato', region: 'NATO / Global', badge: 'Live' },
            { id: 'nato-dcra', name: 'NATO Data Strategy & DCRA', kind: 'Framework', status: 'live', tab: 'nato', region: 'NATO / Global', badge: 'Live' },
          ],
        },
      ],
    },
    {
      id: 'technical',
      title: '2. Technical & Operational',
      shortTitle: '2. Technical & Operational',
      groups: [
        {
          name: 'Control Baselines',
          items: [
            { id: 'cis-v8', name: 'CIS Controls v8', kind: 'Framework', status: 'planned', region: 'Global', authUrl: 'https://www.cisecurity.org/controls/v8', desc: 'Prioritized 18-control technical safeguard baseline across Implementation Groups IG1–IG3.', relatedTabs: ['e8', 'explorer'], searchHint: 'MFA' },
            { id: 'asd-e8', name: 'ASD Essential Eight / Essentials', kind: 'Framework', status: 'live', tab: 'e8', region: 'AU', badge: 'Live' },
            { id: 'asd-ism', name: 'ASD ISM', kind: 'Framework', status: 'live', tab: 'explorer', region: 'AU', badge: 'Live' },
            { id: 'fips-suite', name: 'FIPS Suite (140-3 / 199 / 200 / 201-3)', kind: 'Standard', status: 'live', tab: 'fips', region: 'US / Global', badge: 'Live' },
            { id: 'csa-ccm', name: 'CSA CCM (Cloud)', kind: 'Framework', status: 'planned', region: 'Global', authUrl: 'https://cloudsecurityalliance.org/research/cloud-controls-matrix', desc: 'Cloud Security Alliance Cloud Controls Matrix spanning 17 cloud security domains.', relatedTabs: ['e8', 'nist'], searchHint: 'cloud' },
            { id: 'owasp-asvs', name: 'OWASP ASVS 5.0', kind: 'Standard', status: 'live', tab: 'asvs', region: 'Global', badge: 'Live' },
            { id: 'nato-dcs', name: 'NATO DCS (STANAG 4774 / 4778 / 5678)', kind: 'Standard', status: 'live', tab: 'nato', region: 'NATO / Global', badge: 'Live' },
            { id: 'nato-nisp', name: 'NATO NISP & FMN (STANAG 5524 / ADatP-34)', kind: 'Standard', status: 'live', tab: 'nato', region: 'NATO / Global', badge: 'Live' },
          ],
        },
        {
          name: 'Threat & Architecture',
          items: [
            { id: 'mitre-attack', name: 'MITRE ATT&CK', kind: 'Framework', status: 'live', tab: 'mitre', region: 'Global', badge: 'Live' },
            { id: 'mitre-d3fend', name: 'MITRE D3FEND', kind: 'Framework', status: 'planned', region: 'Global', authUrl: 'https://d3fend.mitre.org/', desc: 'Knowledge graph of defensive cybersecurity countermeasures mapped to ATT&CK techniques.', relatedTabs: ['explorer', 'nist'] },
            { id: 'sabsa', name: 'SABSA', kind: 'Framework', status: 'planned', region: 'Global', authUrl: 'https://sabsa.org/', desc: 'Business-driven enterprise security architecture methodology connecting business attributes to technical controls.', relatedTabs: ['soa'] },
            { id: 'togaf', name: 'TOGAF', kind: 'Framework', status: 'planned', region: 'Global', authUrl: 'https://www.opengroup.org/togaf', desc: 'The Open Group Architecture Framework for enterprise architecture design and governance.', relatedTabs: ['soa'] },
            { id: 'zero-trust', name: 'Zero Trust (NIST 800-207)', kind: 'Standard', status: 'live', tab: 'zta', region: 'US / Global', badge: 'Live' },
          ],
        },
        {
          name: 'Quantitative Risk',
          items: [
            { id: 'fair', name: 'FAIR (Factor Analysis)', kind: 'Framework', status: 'planned', region: 'Global', authUrl: 'https://www.fairinstitute.org/', desc: 'Factor Analysis of Information Risk model for quantifying cyber and operational risk in financial terms.', relatedTabs: ['soa'] },
            { id: 'octave', name: 'OCTAVE', kind: 'Framework', status: 'planned', region: 'Global', authUrl: 'https://www.sei.cmu.edu/our-work/security-risk-management/', desc: 'Operationally Critical Threat, Asset, and Vulnerability Evaluation methodology by CMU SEI.', relatedTabs: ['soa'] },
          ],
        },
      ],
    },
    {
      id: 'privacy',
      title: '3. Privacy & Data Protection',
      shortTitle: '3. Privacy & Data Protection',
      groups: [
        {
          name: 'Global Regulations',
          items: [
            { id: 'gdpr', name: 'GDPR (EU)', kind: 'Policy', status: 'planned', region: 'EU', authUrl: 'https://gdpr.eu/', desc: 'European Union General Data Protection Regulation governing personal data processing, rights, and breach notification.', relatedTabs: ['explorer', 'nist'], searchHint: 'encryption' },
            { id: 'au-privacy', name: 'Australian Privacy Act (APPs)', kind: 'Policy', status: 'planned', region: 'AU', authUrl: 'https://www.oaic.gov.au/privacy/australian-privacy-principles', desc: '13 Australian Privacy Principles (APPs) and Notifiable Data Breaches (NDB) scheme regulated by the OAIC.', relatedTabs: ['pspf', 'explorer'], searchHint: 'privacy' },
            { id: 'ccpa', name: 'CCPA / CPRA (California)', kind: 'Policy', status: 'planned', region: 'US', authUrl: 'https://cppa.ca.gov/', desc: 'California Consumer Privacy Act and California Privacy Rights Act.', relatedTabs: ['nist'] },
            { id: 'pipeda', name: 'PIPEDA (Canada)', kind: 'Policy', status: 'planned', region: 'CA', authUrl: 'https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/', desc: 'Canada Personal Information Protection and Electronic Documents Act.', relatedTabs: ['nist'] },
            { id: 'pdpa', name: 'PDPA (Singapore/Asia)', kind: 'Policy', status: 'planned', region: 'APAC', authUrl: 'https://www.pdpc.gov.sg/overview-of-pdpa/the-legislation/personal-data-protection-act', desc: 'Singapore Personal Data Protection Act regulating collection, use, and disclosure of personal data.', relatedTabs: ['explorer'] },
          ],
        },
        {
          name: 'Privacy Standards',
          items: [
            { id: 'nist-privacy', name: 'NIST Privacy Framework', kind: 'Framework', status: 'planned', region: 'US / Global', authUrl: 'https://www.nist.gov/privacy-framework', desc: 'Voluntary tool for improving privacy engineering and managing privacy risk across data lifecycles.', relatedTabs: ['nist'] },
            { id: 'iso-29100', name: 'ISO/IEC 29100', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.iso.org/standard/85938.html', desc: 'Privacy framework providing common terminology, actors, and safeguarding principles for PII.', relatedTabs: ['nist'] },
            { id: 'nato-5636', name: 'NATO NCMS Metadata (STANAG 5636)', kind: 'Standard', status: 'live', tab: 'nato', region: 'NATO / Global', badge: 'Live' },
          ],
        },
      ],
    },
    {
      id: 'industry',
      title: '4. Industry-Specific',
      shortTitle: '4. Industry-Specific',
      groups: [
        {
          name: 'Government & Defense',
          items: [
            { id: 'fedramp', name: 'FedRAMP / StateRAMP', kind: 'Policy', status: 'planned', region: 'US', authUrl: 'https://www.fedramp.gov/', desc: 'Standardized US federal and state cloud security authorization program built on NIST SP 800-53.', relatedTabs: ['nist', 'fips'], searchHint: 'cloud' },
            { id: 'cmmc', name: 'CMMC 2.0 (US DoD)', kind: 'Framework', status: 'planned', region: 'US', authUrl: 'https://dodcio.defense.gov/CMMC/', desc: 'Cybersecurity Maturity Model Certification protecting FCI and CUI across the US Defense Industrial Base.', relatedTabs: ['nist', 'fips'] },
            { id: 'fisma', name: 'FISMA / NIST RMF', kind: 'Policy', status: 'planned', region: 'US', authUrl: 'https://csrc.nist.gov/projects/risk-management/about-rmf', desc: 'Federal Information Security Modernization Act and NIST Risk Management Framework lifecycle.', relatedTabs: ['nist', 'fips'] },
            { id: 'disp', name: 'DISP (Defence Industry, AU)', kind: 'Policy', status: 'live', tab: 'disp', region: 'AU', badge: 'Live' },
            { id: 'pspf', name: 'PSPF (Gov Security, AU)', kind: 'Policy', status: 'live', tab: 'pspf', region: 'AU', badge: 'Live' },
            { id: 'irap', name: 'IRAP (Australia)', kind: 'Framework', status: 'live', tab: 'irap', region: 'AU', badge: 'Live' },
            { id: 'nato-ajp320', name: 'NATO Cyberspace Ops (STANAG 6514 / AJP-3.20)', kind: 'Standard', status: 'live', tab: 'nato', region: 'NATO / Global', badge: 'Live' },
          ],
        },
        {
          name: 'Financial & Payments',
          items: [
            { id: 'pci-dss', name: 'PCI DSS v4.0', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.pcisecuritystandards.org/', desc: 'Payment Card Industry Data Security Standard governing cardholder data environments (12 requirements).', relatedTabs: ['explorer', 'fips'], searchHint: 'cryptographic' },
            { id: 'apra-cps234', name: 'APRA CPS 234 (Australia)', kind: 'Standard', status: 'live', tab: 'cps234', region: 'AU', badge: 'Live' },
            { id: 'dora', name: 'DORA (EU Digital Resilience)', kind: 'Policy', status: 'planned', region: 'EU', authUrl: 'https://www.eiopa.europa.eu/digital-operational-resilience-act-dora_en', desc: 'EU Digital Operational Resilience Act harmonizing ICT risk, incident reporting, resilience testing, and third-party risk for financial entities.', relatedTabs: ['nist', 'explorer'] },
            { id: 'swift-csp', name: 'SWIFT CSP', kind: 'Policy', status: 'planned', region: 'Global', authUrl: 'https://www.swift.com/myswift/customer-security-programme-csp', desc: 'SWIFT Customer Security Controls Framework mandatory for financial institutions on the SWIFT network.', relatedTabs: ['e8', 'explorer'] },
            { id: 'ffiec', name: 'FFIEC / GLBA / SOX', kind: 'Policy', status: 'planned', region: 'US', authUrl: 'https://www.ffiec.gov/', desc: 'US financial examination handbooks (FFIEC), Gramm-Leach-Bliley Safeguards Rule, and Sarbanes-Oxley IT general controls.', relatedTabs: ['nist'] },
          ],
        },
        {
          name: 'Healthcare & Life Sciences',
          items: [
            { id: 'hipaa', name: 'HIPAA / HITECH (US)', kind: 'Policy', status: 'planned', region: 'US', authUrl: 'https://www.hhs.gov/hipaa/index.html', desc: 'Administrative, physical, and technical safeguards protecting electronic Protected Health Information (ePHI).', relatedTabs: ['nist', 'fips'] },
            { id: 'hitrust', name: 'HITRUST CSF', kind: 'Framework', status: 'planned', region: 'US / Global', authUrl: 'https://hitrustalliance.net/hitrust-csf/', desc: 'Certifiable framework harmonizing HIPAA, NIST, ISO, and PCI controls for healthcare and regulated industries.', relatedTabs: ['nist'] },
            { id: 'iso-27799', name: 'ISO 27799 (Health InfoSec)', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.iso.org/standard/62777.html', desc: 'Health informatics guidelines for organizational and technical security based on ISO 27002.', relatedTabs: ['explorer'] },
            { id: 'fda-cyber', name: 'FDA Medical Device Cyber', kind: 'Policy', status: 'planned', region: 'US', authUrl: 'https://www.fda.gov/medical-devices/digital-health-center-excellence/cybersecurity', desc: 'FDA premarket and postmarket cybersecurity guidance for connected medical devices and SBOMs.', relatedTabs: ['nist'] },
          ],
        },
        {
          name: 'Critical Infrastructure & OT',
          items: [
            { id: 'iec-62443', name: 'IEC 62443 (ICS/SCADA)', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.iec.ch/', desc: 'International series of standards for Industrial Automation and Control Systems (IACS) zones, conduits, and Security Levels SL-1 to SL-4.', relatedTabs: ['aescsf', 'e8'], searchHint: 'OT' },
            { id: 'nerc-cip', name: 'NERC CIP (Energy)', kind: 'Standard', status: 'planned', region: 'US / NA', authUrl: 'https://www.nerc.com/pa/Stand/Pages/CIPStandards.aspx', desc: 'Critical Infrastructure Protection reliability standards for the North American bulk electric system.', relatedTabs: ['aescsf', 'nist'], searchHint: 'OT' },
            { id: 'aescsf', name: 'SOCI Act / AESCSF (Australia)', kind: 'Framework', status: 'live', tab: 'aescsf', region: 'AU', badge: 'Live' },
            { id: 'nist-800-82', name: 'NIST SP 800-82 (OT Security)', kind: 'Standard', status: 'planned', region: 'US / Global', authUrl: 'https://csrc.nist.gov/pubs/sp/800/82/r3/final', desc: 'Guide to Operational Technology (OT) Security providing SP 800-53 overlays for ICS, SCADA, and DCS environments.', relatedTabs: ['aescsf', 'nist', 'e8'], searchHint: 'OT' },
          ],
        },
        {
          name: 'Automotive & Aviation',
          items: [
            { id: 'iso-21434', name: 'ISO/SAE 21434 (Automotive)', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.iso.org/standard/70918.html', desc: 'Road vehicles cybersecurity engineering covering TARA, concept, product development, and post-development phases.', relatedTabs: ['nist'] },
            { id: 'unece-r155', name: 'UNECE WP.29 R155', kind: 'Policy', status: 'planned', region: 'Global', authUrl: 'https://unece.org/', desc: 'UN Regulation No. 155 mandating a certified Cyber Security Management System (CSMS) for vehicle type approval.', relatedTabs: ['nist'] },
            { id: 'do-326a', name: 'DO-326A / ED-202A (Aviation)', kind: 'Standard', status: 'planned', region: 'Global', authUrl: 'https://www.rtca.org/', desc: 'Airworthiness Security Process Specification for commercial aircraft systems and avionics certification.', relatedTabs: ['nist'] },
            { id: 'drone-iso', name: 'Drone / UAS (ISO 21384-3)', kind: 'Standard', status: 'live', href: '/drone', region: 'AU / Global', badge: 'Live' },
            { id: 'nato-4586', name: 'NATO UAS Interfaces (STANAG 4586)', kind: 'Standard', status: 'live', tab: 'nato', region: 'NATO / Global', badge: 'Live' },
          ],
        },
      ],
    },
  ];

  const EXPLORER_TABS = new Set(['explorer', 'pspf', 'nist', 'e8', 'disp', 'fips', 'aescsf', 'nato', 'mitre', 'irap', 'soc2', 'cps234', 'iso', 'zta', 'asvs', 'glossary']);
  const AU_CORE_TABS = new Set(['explorer', 'e8', 'pspf', 'disp', 'aescsf', 'irap', 'cps234']);
  const AU_CORE_CONFIG = {
    live: [
      { id: 'asd-ism', title: 'ASD ISM', sub: 'Information Security Manual' },
      { id: 'irap', title: 'IRAP (Australia)', sub: 'ASD Assessment Program' },
      { id: 'apra-cps234', title: 'APRA CPS 234', sub: 'Prudential InfoSec Standard' },
      { id: 'asd-e8', title: 'ASD Essentials / E8', sub: 'IT, OT, Cloud & ML1–ML3' },
      { id: 'pspf', title: 'PSPF', sub: 'Protective Security Policy Framework' },
      { id: 'disp', title: 'DISP', sub: 'Defence Industry Security Program' },
      { id: 'aescsf', title: 'SOCI / AESCSF v2', sub: 'Energy Sector Cyber Security' },
    ],
    ref: [
      { id: 'au-privacy', title: 'Privacy Act (APPs)', sub: 'OAIC & Notifiable Breaches' },
    ],
  };
  const TAB_LABELS = {
    home: 'Snapshot',
    explorer: 'ISM',
    pspf: 'PSPF',
    nist: 'NIST 800-53',
    e8: 'ASD Essentials / E8',
    disp: 'DISP',
    fips: 'FIPS',
    aescsf: 'AESCSF v2',
    nato: 'NATO Standards',
    mitre: 'MITRE ATT&CK',
    irap: 'IRAP',
    soc2: 'SOC 2',
    cps234: 'APRA CPS 234',
    iso: 'ISO 27001 / 27002',
    zta: 'NIST 800-207 (ZTA)',
    asvs: 'OWASP ASVS 5.0',
    glossary: 'Glossary',
    soa: 'GRC Workspace',
    reports: 'Reports',
  };

  let state = {
    isOpen: false,
    auOpen: false,
    filterQuery: '',
    scopeFilter: 'all', // all | live | au | planned
    kindFilter: 'all',  // all | Framework | Standard | Policy
    activeTab: 'home',
  };

  let triggerBtn = null;
  let auTriggerBtn = null;
  let auWrapEl = null;
  let auPanelEl = null;
  let stdReturnFocusEl = null;
  let megaPanelEl = null;
  let stdModalEl = null;
  let filterInputEl = null;

  function apiBase() {
    return window.API_BASE || '';
  }

  function itemMatches(item) {
    if (state.scopeFilter === 'live' && item.status !== 'live') return false;
    if (state.scopeFilter === 'planned' && item.status !== 'planned') return false;
    if (state.scopeFilter === 'au' && !(item.region || '').includes('AU')) return false;
    if (state.kindFilter !== 'all' && item.kind !== state.kindFilter) return false;
    const q = state.filterQuery.trim().toLowerCase();
    if (!q) return true;
    const hay = [item.name, item.kind, item.region, item.desc].filter(Boolean).join(' ').toLowerCase();
    return q.split(/\s+/).every((t) => hay.includes(t));
  }

  function countStats() {
    let total = 0;
    let live = 0;
    let au = 0;
    let planned = 0;
    let frameworks = 0;
    let standards = 0;
    let policies = 0;
    for (const p of PILLARS) {
      for (const g of p.groups) {
        for (const it of g.items) {
          total++;
          if (it.status === 'live') live++;
          else planned++;
          if ((it.region || '').includes('AU')) au++;
          if (it.kind === 'Policy') policies++;
          else if (it.kind === 'Standard') standards++;
          else frameworks++;
        }
      }
    }
    return { total, live, au, planned, frameworks, standards, policies };
  }

  // Show/hide a panel for assistive tech. Hiding uses aria-hidden plus inert,
  // and first moves focus out (to returnFocusTo) if it sits inside the panel,
  // so a focused descendant is never hidden from screen reader users.
  function showPanel(el) {
    if (!el) return;
    el.removeAttribute('inert');
    el.setAttribute('aria-hidden', 'false');
  }

  function hidePanel(el, returnFocusTo) {
    if (!el) return;
    const active = document.activeElement;
    if (active && active !== document.body && el.contains(active)) {
      if (returnFocusTo && document.contains(returnFocusTo) && !el.contains(returnFocusTo)) {
        returnFocusTo.focus({ preventScroll: true });
      } else {
        active.blur();
      }
    }
    el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
  }

  function closeMegaMenu() {
    if (!state.isOpen) return;
    state.isOpen = false;
    if (megaPanelEl) {
      megaPanelEl.classList.remove('is-open');
      hidePanel(megaPanelEl, triggerBtn);
    }
    if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'false');
    const topNav = document.querySelector('.top-nav');
    if (topNav) topNav.classList.remove('mega-open');
  }

  function closeAuMenu() {
    if (!state.auOpen) return;
    state.auOpen = false;
    if (auPanelEl) {
      auPanelEl.classList.remove('is-open');
      hidePanel(auPanelEl, auTriggerBtn);
    }
    if (auTriggerBtn) auTriggerBtn.setAttribute('aria-expanded', 'false');
    if (auWrapEl) auWrapEl.classList.remove('is-open');
  }

  function renderAuMenu() {
    if (!auPanelEl) return;
    auPanelEl.innerHTML = `
      <div class="au-menu-sec">
        <div class="au-menu-sec-title">Australian Core Frameworks (Live)</div>
        ${AU_CORE_CONFIG.live.map((cfg) => {
          const found = findItemById(cfg.id);
          const item = found && found.item ? found.item : {};
          const tab = item.tab || '';
          const isActive = Boolean(tab && tab === state.activeTab);
          const kind = item.kind || 'Framework';
          return `
            <button type="button" class="au-menu-item ${isActive ? 'is-active' : ''}" data-au-id="${escapeHtml(cfg.id)}">
              <div class="au-menu-main">
                <span class="au-menu-name">${escapeHtml(cfg.title)}</span>
                <span class="au-menu-sub">${escapeHtml(cfg.sub)}</span>
              </div>
              <span class="mega-item-badges">
                <span class="mega-kind-tag kind-${escapeHtml(kind.toLowerCase())}">${escapeHtml(kind)}</span>
                <span class="mega-item-tag live">Live</span>
              </span>
            </button>
          `;
        }).join('')}
      </div>
      <div class="au-menu-sec au-menu-sec-ref">
        <div class="au-menu-sec-title">Australian Regulatory &amp; Assurance</div>
        ${AU_CORE_CONFIG.ref.map((cfg) => {
          const found = findItemById(cfg.id);
          const kind = found && found.item && found.item.kind ? found.item.kind : 'Standard';
          return `
            <button type="button" class="au-menu-item is-planned" data-au-id="${escapeHtml(cfg.id)}">
              <div class="au-menu-main">
                <span class="au-menu-name">${escapeHtml(cfg.title)}</span>
                <span class="au-menu-sub">${escapeHtml(cfg.sub)}</span>
              </div>
              <span class="mega-item-badges">
                <span class="mega-kind-tag kind-${escapeHtml(kind.toLowerCase())}">${escapeHtml(kind)}</span>
                <span class="mega-item-tag planned">Ref</span>
              </span>
            </button>
          `;
        }).join('')}
      </div>
    `;
    auPanelEl.querySelectorAll('[data-au-id]').forEach((btn) => {
      btn.addEventListener('click', () => handleItemSelect(btn.dataset.auId));
    });
  }

  function openAuMenu() {
    if (!auPanelEl) return;
    closeMegaMenu();
    state.auOpen = true;
    renderAuMenu();
    auPanelEl.classList.add('is-open');
    showPanel(auPanelEl);
    if (auTriggerBtn) auTriggerBtn.setAttribute('aria-expanded', 'true');
    if (auWrapEl) auWrapEl.classList.add('is-open');
  }

  function openMegaMenu() {
    closeAuMenu();
    ensureMegaPanel();
    state.isOpen = true;
    megaPanelEl.classList.add('is-open');
    showPanel(megaPanelEl);
    if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'true');
    const topNav = document.querySelector('.top-nav');
    if (topNav) topNav.classList.add('mega-open');
    renderMegaGrid();
    setTimeout(() => {
      if (filterInputEl && window.innerWidth > 1024) filterInputEl.focus();
    }, 20);
  }

  function findItemById(id) {
    for (const p of PILLARS) {
      for (const g of p.groups) {
        for (const it of g.items) {
          if (it.id === id) return { item: it, pillar: p, group: g };
        }
      }
    }
    return null;
  }

  function handleItemSelect(id) {
    const found = findItemById(id);
    if (!found) return;
    const { item, pillar, group } = found;
    closeMegaMenu();
    closeAuMenu();
    if (item.tab && window.switchGrcTab) {
      window.switchGrcTab(item.tab);
      return;
    }
    if (item.href) {
      window.location.href = apiBase() + item.href;
      return;
    }
    openStandardBriefModal(item, pillar, group);
  }

  function openStandardBriefModal(item, pillar, group) {
    if (!stdModalEl) {
      stdModalEl = document.createElement('div');
      stdModalEl.className = 'gs-backdrop';
      stdModalEl.id = 'stdBriefModal';
      stdModalEl.setAttribute('aria-hidden', 'true');
      stdModalEl.setAttribute('inert', '');
      document.body.appendChild(stdModalEl);
      stdModalEl.addEventListener('click', (e) => {
        if (e.target === stdModalEl) closeStandardBriefModal();
      });
    }

    const related = (item.relatedTabs || [])
      .filter((t) => TAB_LABELS[t])
      .map((t) => `<button type="button" class="btn primary" data-brief-tab="${escapeHtml(t)}">Open ${escapeHtml(TAB_LABELS[t])} &rarr;</button>`)
      .join('');

    stdModalEl.innerHTML = `
      <div class="gs-dialog std-brief-dialog" role="dialog" aria-modal="true" aria-labelledby="stdBriefTitle">
        <div class="gs-header">
          <div class="gs-title-row">
            <div>
              <div class="readiness-eyebrow">${escapeHtml(pillar.title)} &bull; ${escapeHtml(group.name)}</div>
              <h2 id="stdBriefTitle" class="gs-title">${escapeHtml(item.name)}</h2>
            </div>
            <button type="button" id="stdBriefClose" class="btn">&times; Close</button>
          </div>
        </div>
        <div class="std-brief-body">
          <div class="std-brief-badges">
            <span class="mega-kind-tag kind-${escapeHtml((item.kind || 'Framework').toLowerCase())}">${escapeHtml(item.kind || 'Framework')}</span>
            <span class="badge original">${escapeHtml(item.region || 'Global')}</span>
            <span class="badge nochange">Catalog Roadmap / Reference</span>
          </div>
          <p class="std-brief-desc">${escapeHtml(item.desc || 'Framework reference tracked in the GRC Command Center taxonomy.')}</p>
          <div class="std-brief-note">
            Full control catalog ingestion for <b>${escapeHtml(item.name)}</b> is on the framework expansion roadmap. Meanwhile, you can search mapped controls across live catalogs, jump to related explorers below, or consult the official authority.
          </div>
          <div class="std-brief-actions">
            ${related}
            ${item.searchHint && window.openGlobalSearch ? `<button type="button" class="btn" id="stdBriefSearchBtn">Search "${escapeHtml(item.searchHint)}" Across Live Catalogs</button>` : ''}
            ${item.authUrl ? `<a class="btn" href="${escapeHtml(item.authUrl)}" target="_blank" rel="noopener noreferrer">Official Standard Source &rarr;</a>` : ''}
          </div>
        </div>
      </div>
    `;

    stdModalEl.classList.add('is-open');
    const opener = document.activeElement;
    if (opener && opener !== document.body && !stdModalEl.contains(opener)) stdReturnFocusEl = opener;
    showPanel(stdModalEl);
    const closeBtn = document.getElementById('stdBriefClose');
    closeBtn.addEventListener('click', closeStandardBriefModal);
    closeBtn.focus({ preventScroll: true });
    stdModalEl.querySelectorAll('[data-brief-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.briefTab;
        closeStandardBriefModal();
        if (window.switchGrcTab) window.switchGrcTab(t);
      });
    });
    const searchBtn = document.getElementById('stdBriefSearchBtn');
    if (searchBtn) {
      searchBtn.addEventListener('click', () => {
        closeStandardBriefModal();
        if (window.openGlobalSearch) window.openGlobalSearch(item.searchHint);
      });
    }
  }

  function closeStandardBriefModal() {
    if (!stdModalEl) return;
    stdModalEl.classList.remove('is-open');
    hidePanel(stdModalEl, stdReturnFocusEl || triggerBtn);
    stdReturnFocusEl = null;
  }

  function renderMegaGrid() {
    if (!megaPanelEl) return;
    const gridEl = megaPanelEl.querySelector('#megaPillarGrid');
    const stats = countStats();

    megaPanelEl.querySelectorAll('.mega-scope-pill').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.scope === state.scopeFilter);
    });
    megaPanelEl.querySelectorAll('.mega-kind-pill').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.kind === state.kindFilter);
    });
    megaPanelEl.querySelectorAll('.mega-quick-chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.quickTab === state.activeTab);
    });

    const colsHtml = PILLARS.map((pillar) => {
      const groupsHtml = pillar.groups.map((grp) => {
        const visible = grp.items.filter(itemMatches);
        if (!visible.length) return '';
        return `
          <div class="mega-group">
            <div class="mega-group-title">${escapeHtml(grp.name)}</div>
            <div class="mega-item-list">
              ${visible.map((it) => {
                const isLive = it.status === 'live';
                const isActive = isLive && it.tab === state.activeTab;
                const kind = it.kind || 'Framework';
                return `
                  <button type="button" class="mega-item ${isLive ? 'is-live' : 'is-planned'} ${isActive ? 'is-active' : ''}" data-mega-id="${escapeHtml(it.id)}" title="${escapeHtml(it.name)} — ${escapeHtml(kind)} (${escapeHtml(it.region || 'Global')})">
                    <span class="mega-item-name">${escapeHtml(it.name)}</span>
                    <span class="mega-item-badges">
                      <span class="mega-kind-tag kind-${escapeHtml(kind.toLowerCase())}">${escapeHtml(kind)}</span>
                      <span class="mega-item-tag ${isLive ? 'live' : 'planned'}">${isLive ? 'Live' : 'Ref'}</span>
                    </span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }).filter(Boolean).join('');

      if (!groupsHtml) return '';
      return `
        <div class="mega-col">
          <div class="mega-col-head">${escapeHtml(pillar.title)}</div>
          <div class="mega-col-body">${groupsHtml}</div>
        </div>
      `;
    }).filter(Boolean).join('');

    if (!colsHtml) {
      gridEl.innerHTML = `<div class="mega-empty">No items match your current filter. <button type="button" class="btn" id="megaResetFilterBtn" style="margin-left:8px;">Show All (${stats.total})</button></div>`;
      const resetBtn = gridEl.querySelector('#megaResetFilterBtn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          state.filterQuery = '';
          state.scopeFilter = 'all';
          state.kindFilter = 'all';
          if (filterInputEl) filterInputEl.value = '';
          renderMegaGrid();
        });
      }
      return;
    }

    gridEl.innerHTML = colsHtml;
    gridEl.querySelectorAll('[data-mega-id]').forEach((btn) => {
      btn.addEventListener('click', () => handleItemSelect(btn.dataset.megaId));
    });
  }

  function ensureMegaPanel() {
    if (megaPanelEl) return;
    const topNav = document.querySelector('.top-nav');
    if (!topNav) return;

    const stats = countStats();
    megaPanelEl = document.createElement('div');
    megaPanelEl.id = 'fwMegaPanel';
    megaPanelEl.className = 'mega-panel';
    megaPanelEl.setAttribute('aria-hidden', 'true');
    megaPanelEl.setAttribute('inert', '');
    megaPanelEl.innerHTML = `
      <div class="mega-panel-inner">
        <div class="mega-toolbar">
          <div class="mega-filter-wrap">
            <input type="text" id="megaFilterInput" class="mega-filter-input" placeholder="Filter ${stats.total} items by name or type (e.g. ISO 27001, Policy, Standard, OT, APRA)..." autocomplete="off" />
          </div>
          <div class="mega-scope-pills">
            <button type="button" class="mega-scope-pill active" data-scope="all">All (${stats.total})</button>
            <button type="button" class="mega-scope-pill" data-scope="live">Live Explorers (${stats.live})</button>
            <button type="button" class="mega-scope-pill" data-scope="au">Australia (${stats.au})</button>
            <button type="button" class="mega-scope-pill" data-scope="planned">Roadmap (${stats.planned})</button>
          </div>
          <div class="mega-kind-pills">
            <button type="button" class="mega-kind-pill active" data-kind="all">All Types</button>
            <button type="button" class="mega-kind-pill" data-kind="Framework">Framework (${stats.frameworks})</button>
            <button type="button" class="mega-kind-pill" data-kind="Standard">Standard (${stats.standards})</button>
            <button type="button" class="mega-kind-pill" data-kind="Policy">Policy (${stats.policies})</button>
          </div>
          <button type="button" id="megaCloseBtn" class="btn" aria-label="Close Frameworks Menu">&times;</button>
        </div>

        <div class="mega-quick-bar">
          <span class="mega-quick-lbl">Live Workspaces:</span>
          <button type="button" class="mega-quick-chip guide-cta" id="megaGuideQuickBtn">Guided Setup &rarr;</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="explorer">ISM</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="pspf">PSPF</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="nist">NIST 800-53</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="e8">ASD Essentials / E8</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="disp">DISP</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="fips">FIPS</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="aescsf">AESCSF v2</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="nato">NATO Standards</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="mitre">MITRE ATT&CK</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="irap">IRAP</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="soc2">SOC 2</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="cps234">APRA CPS 234</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="iso">ISO 27001 / 27002</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="zta">NIST 800-207 (ZTA)</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="asvs">OWASP ASVS 5.0</button>
          <button type="button" class="mega-quick-chip" data-quick-tab="glossary">AI Glossary</button>
          <a id="megaDroneQuickLink" class="mega-quick-chip ext" href="${escapeHtml(apiBase() + '/drone')}">Drone Fleet &rarr;</a>
        </div>

        <div id="megaPillarGrid" class="mega-grid"></div>
      </div>
    `;

    topNav.appendChild(megaPanelEl);
    filterInputEl = megaPanelEl.querySelector('#megaFilterInput');

    filterInputEl.addEventListener('input', (e) => {
      state.filterQuery = e.target.value;
      renderMegaGrid();
    });
    megaPanelEl.querySelector('#megaCloseBtn').addEventListener('click', closeMegaMenu);
    megaPanelEl.querySelectorAll('.mega-scope-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.scopeFilter = pill.dataset.scope;
        renderMegaGrid();
      });
    });
    megaPanelEl.querySelectorAll('.mega-kind-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.kindFilter = pill.dataset.kind;
        renderMegaGrid();
      });
    });
    megaPanelEl.querySelectorAll('.mega-quick-chip[data-quick-tab]').forEach((chip) => {
      chip.addEventListener('click', () => {
        closeMegaMenu();
        if (window.switchGrcTab) window.switchGrcTab(chip.dataset.quickTab);
      });
    });
    const guideChip = megaPanelEl.querySelector('#megaGuideQuickBtn');
    if (guideChip) {
      guideChip.addEventListener('click', () => {
        closeMegaMenu();
        if (window.openGuideWizard) window.openGuideWizard();
      });
    }
  }

  function renderMobileTaxonomy() {
    const host = document.getElementById('mobileFrameworksTaxonomy');
    if (!host) return;
    const stats = countStats();
    host.innerHTML = `
      <div class="mob-au-quick">
        <div class="mob-tax-title">Need Help Choosing?</div>
        <div class="mob-au-chips">
          <button type="button" class="mob-au-chip guide-cta" id="mobGuideQuickBtn">Guided Setup &rarr;</button>
        </div>
      </div>
      <div class="mob-au-quick">
        <div class="mob-tax-title">AU Core Quick Access</div>
        <div class="mob-au-chips">
          ${AU_CORE_CONFIG.live.map((cfg) => {
            const found = findItemById(cfg.id);
            const tab = found && found.item ? found.item.tab : '';
            const isActive = Boolean(tab && tab === state.activeTab);
            return `<button type="button" class="mob-au-chip ${isActive ? 'is-active' : ''}" data-mob-id="${escapeHtml(cfg.id)}">${escapeHtml(cfg.title)}</button>`;
          }).join('')}
        </div>
      </div>
      <div class="mob-tax-title">All Frameworks, Standards &amp; Policies (${stats.total})</div>
      ${PILLARS.map((pillar, pIdx) => {
        const hasLiveTab = pillar.groups.some((g) => g.items.some((i) => i.tab === state.activeTab));
        const openByDefault = hasLiveTab || (pIdx === 1 && state.activeTab === 'home');
        return `
          <details class="mob-pillar" ${openByDefault ? 'open' : ''}>
            <summary class="mob-pillar-sum">${escapeHtml(pillar.title)}</summary>
            <div class="mob-pillar-body">
              ${pillar.groups.map((grp) => `
                <div class="mob-group">
                  <div class="mob-group-name">${escapeHtml(grp.name)}</div>
                  <div class="mob-item-grid">
                    ${grp.items.map((it) => {
                      const isLive = it.status === 'live';
                      const isActive = isLive && it.tab === state.activeTab;
                      const kind = it.kind || 'Framework';
                      return `
                        <button type="button" class="mega-item ${isLive ? 'is-live' : 'is-planned'} ${isActive ? 'is-active' : ''}" data-mob-id="${escapeHtml(it.id)}">
                          <span class="mega-item-name">${escapeHtml(it.name)}</span>
                          <span class="mega-item-badges">
                            <span class="mega-kind-tag kind-${escapeHtml(kind.toLowerCase())}">${escapeHtml(kind)}</span>
                            <span class="mega-item-tag ${isLive ? 'live' : 'planned'}">${isLive ? 'Live' : 'Ref'}</span>
                          </span>
                        </button>
                      `;
                    }).join('')}
                  </div>
                </div>
              `).join('')}
            </div>
          </details>
        `;
      }).join('')}
    `;

    host.querySelectorAll('[data-mob-id]').forEach((btn) => {
      btn.addEventListener('click', () => handleItemSelect(btn.dataset.mobId));
    });
    const mobGuideBtn = host.querySelector('#mobGuideQuickBtn');
    if (mobGuideBtn) {
      mobGuideBtn.addEventListener('click', () => {
        const topNav = document.querySelector('.top-nav');
        const toggle = document.getElementById('navMenuToggle');
        if (topNav && topNav.classList.contains('nav-open') && toggle) toggle.click();
        if (window.openGuideWizard) window.openGuideWizard();
      });
    }
  }

  window.syncMegaMenuActive = function (tabName) {
    state.activeTab = tabName || 'home';
    const isAuCore = AU_CORE_TABS.has(state.activeTab);
    const isOtherExplorer = !isAuCore && EXPLORER_TABS.has(state.activeTab);
    if (auTriggerBtn) {
      auTriggerBtn.classList.toggle('active', isAuCore);
      const auTag = auTriggerBtn.querySelector('#auCoreActiveTag');
      if (auTag) {
        auTag.textContent = isAuCore ? (TAB_LABELS[state.activeTab] || '') : '';
        auTag.style.display = isAuCore ? 'inline-flex' : 'none';
      }
    }
    if (triggerBtn) {
      triggerBtn.classList.toggle('active', isOtherExplorer);
      const badgeEl = triggerBtn.querySelector('#fwMegaActiveTag');
      if (badgeEl) {
        badgeEl.textContent = isOtherExplorer ? (TAB_LABELS[state.activeTab] || '') : '';
        badgeEl.style.display = isOtherExplorer ? 'inline-flex' : 'none';
      }
    }
    if (auPanelEl && state.auOpen) renderAuMenu();
    if (megaPanelEl && state.isOpen) renderMegaGrid();
    renderMobileTaxonomy();
  };

  window.TAB_META_MAP = TAB_LABELS;

  function initMegaMenu() {
    triggerBtn = document.getElementById('fwMegaBtn');
    auTriggerBtn = document.getElementById('auCoreBtn');
    auWrapEl = document.getElementById('auCoreWrap');
    auPanelEl = document.getElementById('auMenuPanel');
    if (auPanelEl && !state.auOpen) auPanelEl.setAttribute('inert', '');

    if (auTriggerBtn) {
      auTriggerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.auOpen) closeAuMenu();
        else openAuMenu();
      });
    }

    if (triggerBtn) {
      triggerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.isOpen) closeMegaMenu();
        else openMegaMenu();
      });
    }

    renderMobileTaxonomy();

    document.addEventListener('click', (e) => {
      if (state.auOpen) {
        const insideAu = (auWrapEl && auWrapEl.contains(e.target));
        if (!insideAu) closeAuMenu();
      }
      if (state.isOpen) {
        const insideMega = (megaPanelEl && megaPanelEl.contains(e.target)) || (triggerBtn && triggerBtn.contains(e.target));
        if (!insideMega) closeMegaMenu();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (stdModalEl && stdModalEl.classList.contains('is-open')) {
          closeStandardBriefModal();
          return;
        }
        if (state.auOpen) {
          closeAuMenu();
          if (auTriggerBtn) auTriggerBtn.focus();
          return;
        }
        if (state.isOpen) {
          closeMegaMenu();
          if (triggerBtn) triggerBtn.focus();
        }
      }
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth <= 1024) {
        if (state.isOpen) closeMegaMenu();
        if (state.auOpen) closeAuMenu();
      }
    });
  }

  window.openFrameworksMegaMenu = function () {
    if (window.innerWidth <= 1024) {
      const topNav = document.querySelector('.top-nav');
      const toggle = document.getElementById('navMenuToggle');
      if (topNav && !topNav.classList.contains('nav-open') && toggle) {
        setTimeout(() => toggle.click(), 0);
      }
      return;
    }
    setTimeout(() => {
      openMegaMenu();
      if (megaPanelEl) megaPanelEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 0);
  };

  initMegaMenu();
})();
