(function () {
  const { escapeHtml } = window.NismHelpers;

  // Curated Tier-1 Decision Matrix backed by the live frameworks, filters, and SoA workspace.
  const SCENARIOS = [
    {
      id: 'webapp',
      title: 'Website, Web App, or API',
      tag: 'AppSec',
      keywords: 'website web app api frontend backend login oauth session xss csrf injection',
      shortDesc: 'Securing a customer-facing website, web application, REST/GraphQL API, or SaaS product.',
      primaryLabel: 'OWASP ASVS 5.0',
      soaFramework: 'ASVS',
      tab: 'asvs',
      why: 'OWASP ASVS 5.0 gives you concrete, testable verification requirements for authentication, session handling, APIs, and input validation—the exact attack surface of a website or web API.',
      companionLabel: 'ASD Essentials / E8',
      companionTab: 'e8',
      listSelector: '#asvsList .control-card',
      preset: {
        selectId: 'asvsStandardFilter',
        selectValue: 'V6',
        checkboxContainer: 'asvsLevelGroup',
        checkboxAttr: 'data-alvl',
        checkboxValues: ['L1', 'L2'],
        searchId: 'asvsSearch',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'auth',
          label: 'V6: Authentication & MFA',
          desc: 'Passwords, MFA, rate limiting, and credential handling for user logins.',
          selectValue: 'V6',
          searchValue: '',
        },
        {
          id: 'session',
          label: 'V7: Session Management',
          desc: 'Cookie security, session timeouts, token rotation, and logout invalidation.',
          selectValue: 'V7',
          searchValue: '',
        },
        {
          id: 'access',
          label: 'V8: Authorization',
          desc: 'Preventing privilege escalation and unauthorized access to records (IDOR).',
          selectValue: 'V8',
          searchValue: '',
        },
        {
          id: 'api',
          label: 'V4: API & Web Service',
          desc: 'API validation, HTTP headers, CORS, and service-to-service boundaries.',
          selectValue: 'V4',
          searchValue: '',
        },
      ],
      steps: [
        'Start with Level 1 (L1) + Level 2 (L2) checked in the left filter panel to focus on standard production web requirements.',
        'Walk through V6 (Authentication), V7 (Sessions), and V8 (Authorization) first—these stop the majority of account takeovers.',
        'Click "Track in SoA" on any key requirement to record its implementation status for your application.',
      ],
    },
    {
      id: 'cloud',
      title: 'Cloud Environment (AWS / Azure / GCP)',
      tag: 'Cloud',
      keywords: 'cloud aws azure gcp kubernetes containers vpc iam serverless saas infrastructure',
      shortDesc: 'Designing or reviewing cloud workloads, IAM boundaries, logging, and Zero Trust.',
      primaryLabel: 'ASD Essentials (Cloud)',
      soaFramework: 'E8',
      tab: 'e8',
      release: '2026-essentials',
      why: 'ASD Essentials (Oct 2026) includes a dedicated Cloud chapter prioritizing Phase 1 foundational controls—starting with Identity, Boundary Services, and Visibility.',
      companionLabel: 'NIST 800-207 (Zero Trust)',
      companionTab: 'zta',
      listSelector: '#e8List .control-card',
      preset: {
        release: '2026-essentials',
        selectId: 'e8ChapterFilter',
        selectValue: 'Cloud',
        secondarySelectId: 'e8StrategyFilter',
        secondarySelectValue: 'IDN',
        checkboxContainer: 'e8LevelGroup',
        checkboxAttr: 'data-e8lvl',
        checkboxValues: ['Phase 1'],
        searchId: 'e8Search',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'idn',
          label: 'Identity Services (IDN)',
          desc: 'Cloud IAM, privileged access separation, and phishing-resistant MFA.',
          selectId: 'e8StrategyFilter',
          selectValue: 'IDN',
          searchValue: '',
        },
        {
          id: 'bnd',
          label: 'Boundary Services (BND)',
          desc: 'Network segmentation, ingress/egress filtering, and API gateways.',
          selectId: 'e8StrategyFilter',
          selectValue: 'BND',
          searchValue: '',
        },
        {
          id: 'vis',
          label: 'Visibility & Response (VIS)',
          desc: 'CloudTrail/audit telemetry, alerting, and incident response readiness.',
          selectId: 'e8StrategyFilter',
          selectValue: 'VIS',
          searchValue: '',
        },
        {
          id: 'prv',
          label: 'Privileged Environments (PRV)',
          desc: 'Admin jump hosts, root/break-glass accounts, and control-plane isolation.',
          selectId: 'e8StrategyFilter',
          selectValue: 'PRV',
          searchValue: '',
        },
      ],
      steps: [
        'Keep the Chapter filter set to "Essentials for Cloud" and Phase 1 checked to avoid Enterprise-IT noise.',
        'Inspect Identity (IDN) and Privileged Environments (PRV) first to lock down cloud admin planes.',
        'Cross-check Zero Trust Architecture (NIST 800-207) if you are designing micro-segmentation across VPCs or services.',
      ],
    },
    {
      id: 'vuln-threat',
      title: 'Vulnerabilities, Threats & Attack Paths',
      tag: 'Threat Model',
      keywords: 'vulnerabilities threats threat model attacker pentest red team mitre attack exploit',
      shortDesc: 'Mapping real-world attacker tactics to defensive controls and logging system risks.',
      primaryLabel: 'MITRE ATT&CK',
      soaFramework: 'MITRE',
      tab: 'mitre',
      why: 'MITRE ATT&CK organizes adversary behavior by tactic (Initial Access, Credential Access, Lateral Movement) so you can identify high-risk gaps before picking mitigating controls.',
      companionLabel: 'ISM (Defensive Controls)',
      companionTab: 'explorer',
      listSelector: '#mitreList .control-card',
      preset: {
        selectId: 'mitreStandardFilter',
        selectValue: 'TA0001',
        checkboxContainer: 'mitreLevelGroup',
        checkboxAttr: 'data-mlvl',
        checkboxValues: ['Enterprise', 'Cloud'],
        searchId: 'mitreSearch',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'init',
          label: 'TA0001: Initial Access',
          desc: 'Phishing, exploit public-facing apps, valid accounts, and external services.',
          selectValue: 'TA0001',
          searchValue: '',
        },
        {
          id: 'cred',
          label: 'TA0006: Credential Access',
          desc: 'Brute force, token theft, MFA fatigue, and credential dumping.',
          selectValue: 'TA0006',
          searchValue: '',
        },
        {
          id: 'priv',
          label: 'TA0004: Privilege Escalation',
          desc: 'Abuse of elevated roles, misconfigured permissions, and token manipulation.',
          selectValue: 'TA0004',
          searchValue: '',
        },
        {
          id: 'lat',
          label: 'TA0008: Lateral Movement',
          desc: 'Remote services, internal pivoting, and session hijacking.',
          selectValue: 'TA0008',
          searchValue: '',
        },
      ],
      steps: [
        'Start with Initial Access (TA0001) and Credential Access (TA0006) to identify your most likely entry points.',
        'Use the "Search All" (Ctrl+K) modal to look up matching defensive controls in ISM, ASVS, or NIST 800-53.',
        'Record identified threat scenarios and mitigation owners in GRC Workspace -> RAID Log.',
      ],
    },
    {
      id: 'au-gov',
      title: 'Australian Government / PROTECTED',
      tag: 'AU Gov',
      keywords: 'ism irap pspf government official sensitive protected secret commonwealth australia',
      shortDesc: 'Securing a government or supplier system under ISM, PSPF, and IRAP assessment.',
      primaryLabel: 'ASD ISM',
      soaFramework: 'ISM',
      tab: 'explorer',
      why: 'The Australian Information Security Manual (ISM) is the authoritative technical baseline for government and PROTECTED systems, pairing directly with IRAP assessment phases.',
      companionLabel: 'IRAP Assessment Guide',
      companionTab: 'irap',
      listSelector: '#controlsList .control-card',
      preset: {
        selectId: 'guidelineSelect',
        selectValue: 'Cyber security principles',
        enableStatusNochange: 'statusRow',
        searchId: 'searchInput',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'principles',
          label: 'Cyber Security Principles',
          desc: 'Govern, Protect, Detect, and Respond foundational principles for system architecture.',
          selectValue: 'Cyber security principles',
          searchValue: '',
        },
        {
          id: 'roles',
          label: 'Cyber Security Roles',
          desc: 'Authorising Officer, CISO, and system owner responsibilities before build.',
          selectValue: 'Guidelines for cyber security roles',
          searchValue: '',
        },
        {
          id: 'incidents',
          label: 'Cyber Security Incidents',
          desc: 'Detection, reporting timelines, and incident response readiness.',
          selectValue: 'Guidelines for cyber security incidents',
          searchValue: '',
        },
        {
          id: 'procurement',
          label: 'Procurement & Outsourcing',
          desc: 'Cloud service providers, IRAP-assessed hosting, and supplier obligations.',
          selectValue: 'Guidelines for procurement and outsourcing',
          searchValue: '',
        },
      ],
      steps: [
        'Filter by your target security marking (e.g. OS or P) in the left sidebar.',
        'Review Cyber Security Principles and Roles first to confirm who holds Authorising Officer sign-off.',
        'Open GRC Workspace (SoA) to create your system profile and generate a Statement of Applicability.',
      ],
    },
    {
      id: 'enterprise-it',
      title: 'Enterprise IT & General Business',
      tag: 'Baseline',
      keywords: 'enterprise it office corporate laptop mfa patching backup general business baseline',
      shortDesc: 'Raising baseline cyber hygiene across staff laptops, servers, and corporate IT.',
      primaryLabel: 'ASD Essential Eight / Essentials',
      soaFramework: 'E8',
      tab: 'e8',
      release: '2024',
      why: 'The ASD Essential Eight (ML1–ML3) gives small and large organizations a clear, prioritized 8-strategy roadmap against ransomware and commodity threats.',
      companionLabel: 'ISO 27001 / 27002',
      companionTab: 'iso',
      listSelector: '#e8List .control-card',
      preset: {
        release: '2024',
        selectId: 'e8StrategyFilter',
        selectValue: 'MFA',
        checkboxContainer: 'e8LevelGroup',
        checkboxAttr: 'data-e8lvl',
        checkboxValues: ['ML1'],
        searchId: 'e8Search',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'mfa',
          label: 'Multi-Factor Authentication',
          desc: 'Phishing-resistant MFA for internet-facing, privileged, and sensitive data access.',
          selectId: 'e8StrategyFilter',
          selectValue: 'MFA',
          searchValue: '',
        },
        {
          id: 'patch-apps',
          label: 'Patch Applications',
          desc: 'Timely patching of browsers, office suites, and internet-facing services.',
          selectId: 'e8StrategyFilter',
          selectValue: 'PA',
          searchValue: '',
        },
        {
          id: 'admin',
          label: 'Restrict Admin Privileges',
          desc: 'Separating privileged accounts from daily email/web browsing.',
          selectId: 'e8StrategyFilter',
          selectValue: 'RAP',
          searchValue: '',
        },
        {
          id: 'backups',
          label: 'Regular Backups',
          desc: 'Immutable/offline backups tested regularly for recovery.',
          selectId: 'e8StrategyFilter',
          selectValue: 'RB',
          searchValue: '',
        },
      ],
      steps: [
        'Target Maturity Level 1 (ML1) first—it addresses common opportunistic attacks across all 8 strategies.',
        'Prioritize MFA, Patch Applications, and Restrict Admin Privileges for the fastest risk reduction.',
        'Once ML1 is stable, switch to the "ASD Essentials (Oct 2026)" toggle for broader governance and visibility actions.',
      ],
    },
    {
      id: 'iso-soc2',
      title: 'Audit Readiness (ISO 27001 or SOC 2)',
      tag: 'Compliance',
      keywords: 'iso 27001 27002 soc2 audit certification customer trust governance policy',
      shortDesc: 'Preparing for enterprise customer security questionnaires, ISO 27001, or SOC 2 audit.',
      primaryLabel: 'ISO 27001 / 27002',
      soaFramework: 'ISO',
      tab: 'iso',
      why: 'ISO 27001 is the standard you certify against, and it needs a formal Statement of Applicability (SoA). NISM lists its clauses and controls by number, so keep your own copy open beside it.',
      companionLabel: 'AICPA SOC 2',
      companionTab: 'soc2',
      listSelector: '#isoList .control-card',
      preset: {
        selectId: 'isoStandardFilter',
        selectValue: 'ISO27001-ISMS',
        searchId: 'isoSearch',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'isms',
          label: 'ISO 27001 Clauses 4–10',
          desc: 'Scope, leadership, risk assessment, Statement of Applicability, and internal audit.',
          selectValue: 'ISO27001-ISMS',
          searchValue: '',
        },
        {
          id: 'org',
          label: 'Organisational Controls (A.5)',
          desc: 'Policies, roles, supplier security, threat intel, and incident management.',
          selectValue: 'ISO27002-ORG',
          searchValue: '',
        },
        {
          id: 'tech',
          label: 'Technological Controls (A.8)',
          desc: 'Access control, logging, malware defense, cryptography, and secure SDLC.',
          selectValue: 'ISO27002-TECH',
          searchValue: '',
        },
      ],
      steps: [
        'With your own copy of ISO 27001 open, work through Clauses 4–10 first to define your ISMS scope, risk methodology, and Statement of Applicability.',
        'Check the A.5 and A.8 controls to identify missing policies vs technical gaps.',
        'Open GRC Workspace (SoA) to record control justifications and export your SoA report.',
      ],
    },
    {
      id: 'finance',
      title: 'Financial Services (APRA CPS 234)',
      tag: 'Regulated',
      keywords: 'apra cps 234 bank finance insurance superannuation fintech payment regulator',
      shortDesc: 'Meeting APRA prudential information security obligations and incident notification rules.',
      primaryLabel: 'APRA CPS 234',
      soaFramework: 'CPS234',
      tab: 'cps234',
      why: 'APRA CPS 234 translates regulatory requirements into clear board, capability, third-party, control-testing, and 72-hour notification obligations.',
      companionLabel: 'ISO 27001 / 27002',
      companionTab: 'iso',
      listSelector: '#cps234List .control-card',
      preset: {
        selectId: 'cps234StandardFilter',
        selectValue: 'CTRL',
        searchId: 'cps234Search',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'ctrl',
          label: 'Part 6: Controls & Third Parties',
          desc: 'Commensurate security controls across internal and third-party managed assets.',
          selectValue: 'CTRL',
          searchValue: '',
        },
        {
          id: 'inc',
          label: 'Part 7: Incident Management',
          desc: 'Response plans, escalation, and 72-hour APRA incident notification readiness.',
          selectValue: 'INC',
          searchValue: '',
        },
        {
          id: 'test',
          label: 'Part 8: Testing & Audit',
          desc: 'Systematic testing of control effectiveness and internal audit assurance.',
          selectValue: 'TEST',
          searchValue: '',
        },
        {
          id: 'asset',
          label: 'Part 5: Asset Classification',
          desc: 'Identifying and classifying critical information assets by impact.',
          selectValue: 'ASSET',
          searchValue: '',
        },
      ],
      steps: [
        'Start with Part 5 (Asset Classification) and Part 6 (Controls & Third Parties) to map critical vendors and assets.',
        'Verify Part 7 (Incident Management) notification triggers so teams know the 72-hour escalation path.',
        'Use GRC Workspace (SoA) and Crosswalks to map CPS 234 paragraphs to your technical ISO/ISM controls.',
      ],
    },
    {
      id: 'ot-critical',
      title: 'Critical Infrastructure & OT / ICS',
      tag: 'OT / Energy',
      keywords: 'ot ics scada plc energy critical infrastructure soci aescsf manufacturing utility',
      shortDesc: 'Securing operational technology (SCADA/PLCs), energy grids, or industrial environments.',
      primaryLabel: 'AESCSF v2',
      soaFramework: 'AESCSF',
      tab: 'aescsf',
      why: 'AESCSF v2 is tailored for energy and critical infrastructure (aligning with SOCI Act expectations), covering IT/OT boundaries, asset visibility, and resilience.',
      companionLabel: 'ASD Essentials (OT Chapter)',
      companionTab: 'e8',
      listSelector: '#aescsfList .control-card',
      preset: {
        selectId: 'aescsfDomainFilter',
        selectValue: 'Identity and Access Management',
        searchId: 'aescsfSearch',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'iam',
          label: 'Identity & Access Management',
          desc: 'Remote OT access, shared vendor accounts, and privileged separation.',
          selectValue: 'Identity and Access Management',
          searchValue: '',
        },
        {
          id: 'arch',
          label: 'Cybersecurity Architecture',
          desc: 'IT/OT network segregation, DMZs, and unidirectional/controlled conduits.',
          selectValue: 'Cybersecurity Architecture',
          searchValue: '',
        },
        {
          id: 'tvm',
          label: 'Threat & Vulnerability Management',
          desc: 'Patching constraints in OT and compensating controls for legacy devices.',
          selectValue: 'Threat and Vulnerability Management',
          searchValue: '',
        },
        {
          id: 'ir',
          label: 'Incident Response & Recovery',
          desc: 'Safe shutdown, continuity, and recovery of physical-process operations.',
          selectValue: 'Cyber Incident Response, Continuity, and Recovery',
          searchValue: '',
        },
      ],
      steps: [
        'Begin with Cybersecurity Architecture and Identity & Access Management to review IT/OT boundaries and remote vendor access.',
        'Check MIL1–MIL3 levels in the left sidebar to match your target maturity profile.',
        'Also open E8 / ASD Essentials and switch Chapter to "Operational Technology (OT)" for practical OT actions.',
      ],
    },
    {
      id: 'defence-disp',
      title: 'Defence Industry (DISP) & Zero Trust',
      tag: 'Defence',
      keywords: 'disp defence contractor supply chain nato zero trust zta',
      shortDesc: 'Preparing for Defence Industry Security Program membership or Zero Trust architecture.',
      primaryLabel: 'DISP Framework',
      soaFramework: 'DISP',
      tab: 'disp',
      why: 'DISP sets the four security pillars (Governance, Personnel, Physical, Information & Cyber) required to work with Australian Defence.',
      companionLabel: 'NIST 800-207 (Zero Trust)',
      companionTab: 'zta',
      listSelector: '#dispList .control-card',
      preset: {
        selectId: 'dispPillarFilter',
        selectValue: 'Information & Cyber Security',
        searchId: 'dispSearch',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'cyber',
          label: 'Information & Cyber Pillar',
          desc: 'Essential Eight alignment, ICT security controls, and incident reporting.',
          selectValue: 'Information & Cyber Security',
          searchValue: '',
        },
        {
          id: 'gov',
          label: 'Governance Pillar',
          desc: 'Security Officer accountability, risk management, and policies.',
          selectValue: 'Governance',
          searchValue: '',
        },
        {
          id: 'personnel',
          label: 'Personnel & Physical',
          desc: 'Clearances, vetting, and facility/zone physical access controls.',
          selectValue: 'Personnel',
          searchValue: '',
        },
      ],
      steps: [
        'Filter by Entry or Level 1–3 on the left to match the membership tier your contract requires.',
        'Focus on Governance and Information & Cyber Security first—these typically drive ICT remediation.',
        'Pair with ASD ISM and Essential Eight in GRC Workspace (SoA) to evidence technical compliance.',
      ],
    },
    {
      id: 'cis-hygiene',
      title: 'Essential Cyber Hygiene (CIS v8 IG1–IG3)',
      tag: 'CIS v8',
      keywords: 'cis controls v8 ig1 ig2 ig3 cyber hygiene safeguard asset inventory patching account',
      shortDesc: 'Implementing the 18 CIS Controls across Implementation Groups IG1, IG2, and IG3.',
      primaryLabel: 'CIS Controls v8',
      soaFramework: 'CIS',
      tab: 'cis',
      why: 'CIS Controls v8 prioritizes 153 concrete safeguards into three staged Implementation Groups (starting with 56 essential cyber-hygiene safeguards in IG1).',
      companionLabel: 'ASD Essential Eight / Essentials',
      companionTab: 'e8',
      listSelector: '#cisList .control-card',
      preset: {
        selectId: 'cisStandardFilter',
        selectValue: 'CIS-06',
        checkboxContainer: 'cisLevelGroup',
        checkboxAttr: 'data-clvl',
        checkboxValues: ['IG1'],
        searchId: 'cisSearch',
        searchValue: '',
      },
      focusAreas: [
        {
          id: 'access',
          label: 'Control 6: Access & MFA',
          desc: 'Access granting/revocation, phishing-resistant MFA, and privileged access.',
          selectValue: 'CIS-06',
          searchValue: '',
        },
        {
          id: 'assets',
          label: 'Control 1: Asset Inventory',
          desc: 'Maintaining up-to-date enterprise hardware inventories and removing unauthorized assets.',
          selectValue: 'CIS-01',
          searchValue: '',
        },
        {
          id: 'vuln',
          label: 'Control 7: Patch & Vuln Mgmt',
          desc: 'Automated OS and third-party application patching and vulnerability scanning.',
          selectValue: 'CIS-07',
          searchValue: '',
        },
        {
          id: 'backup',
          label: 'Control 11: Data Recovery',
          desc: 'Automated backups and isolated/immutable recovery instances against ransomware.',
          selectValue: 'CIS-11',
          searchValue: '',
        },
      ],
      steps: [
        'Start with Implementation Group 1 (IG1) checked on the left to focus on the 56 foundational cyber-hygiene safeguards.',
        'Tackle Control 6 (Access & MFA), Control 1 (Asset Inventory), Control 7 (Patching), and Control 11 (Backups) first.',
        'Advance to IG2 and IG3 as maturity grows, and record your baseline status in GRC Workspace (SoA).',
      ],
    },
  ];

  const WALKTHROUGH_STEPS = [
    {
      num: 1,
      title: '1. Choose a Starting Framework',
      desc: 'Instead of reading all 16+ catalogs, pick one tailored to your system (Web App -> OWASP ASVS, Cloud -> ASD Essentials, Gov -> ISM, Audit -> ISO 27001).',
      actionLabel: 'Browse Scenarios',
      action: 'scenarios',
    },
    {
      num: 2,
      title: '2. Filter Down to What Matters',
      desc: 'Use the left sidebar on any framework tab to select a Maturity Level, Chapter, or Security Marking, or press Ctrl+K anywhere to search across all live catalogs.',
      actionLabel: 'Open Live Search (Ctrl+K)',
      action: 'search',
    },
    {
      num: 3,
      title: '3. Translate Unfamiliar Terms & Crosswalks',
      desc: 'New to GRC acronyms (SoA, CUEC, IRAP, BIA)? Check the Glossary tab, or view Crosswalks inside GRC Workspace to see how controls map between frameworks.',
      actionLabel: 'Open Glossary',
      action: 'tab:glossary',
    },
    {
      num: 4,
      title: '4. Register a System & Start Assessing (SoA / RAID)',
      desc: 'Sign in on GRC Workspace, create a system profile, mark controls as Compliant / Non-Compliant / Not Applicable, and log risks or actions in the RAID Log.',
      actionLabel: 'Open GRC Workspace (SoA)',
      action: 'tab:soa',
    },
  ];

  const state = {
    isOpen: false,
    view: 'home', // 'home' | 'outcome' | 'walkthrough'
    query: '',
    selectedScenarioId: null,
  };

  let modalEl = null;
  let returnFocusEl = null;

  function findScenario(id) {
    return SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
  }

  function matchScenarios(rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return SCENARIOS;
    const terms = q.split(/\s+/).filter(Boolean);
    const scored = SCENARIOS.map((s) => {
      const hay = [s.title, s.tag, s.keywords, s.shortDesc, s.primaryLabel, s.why].join(' ').toLowerCase();
      let score = 0;
      for (const t of terms) {
        if (s.keywords.includes(t)) score += 3;
        else if (hay.includes(t)) score += 1;
      }
      return { s, score };
    }).filter((x) => x.score > 0);
    scored.sort((a, b) => b.score - a.score);
    return scored.map((x) => x.s);
  }

  function ensureModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement('div');
    modalEl.id = 'guideWizardModal';
    modalEl.className = 'gs-backdrop';
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    modalEl.setAttribute('aria-labelledby', 'guideWizardTitle');
    modalEl.setAttribute('aria-hidden', 'true');
    modalEl.setAttribute('inert', '');
    modalEl.innerHTML = `
      <div class="gs-dialog guide-dialog">
        <div class="gs-header">
          <div class="gs-title-row" style="margin-bottom:0;">
            <div>
              <h2 class="gs-title" id="guideWizardTitle">Guided Setup &mdash; Where Should I Start?</h2>
              <div class="gs-sub">Pick a goal or system type to open the right framework with priority areas highlighted.</div>
            </div>
            <button type="button" class="btn" id="guideCloseBtn" aria-label="Close Guided Setup">Close (Esc)</button>
          </div>
        </div>
        <div class="guide-body" id="guideModalBody"></div>
      </div>
    `;
    document.body.appendChild(modalEl);

    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) closeModal();
    });
    document.getElementById('guideCloseBtn').addEventListener('click', closeModal);
    return modalEl;
  }

  function renderHomeView() {
    const body = document.getElementById('guideModalBody');
    if (!body) return;
    const matches = matchScenarios(state.query);

    body.innerHTML = `
      <div class="guide-search-row">
        <label class="guide-section-title" for="guideQuickInput">1. What would you like to do, or what are you building?</label>
        <div class="guide-search-box">
          <input type="text" id="guideQuickInput" placeholder='Type a system or goal (e.g. "website", "cloud", "vulnerabilities", "APRA", "ISO")...' value="${escapeHtml(state.query)}" />
          <button type="button" class="btn" id="guideClearQueryBtn">Clear</button>
        </div>
      </div>

      <div>
        <div class="guide-section-title">Quick Starting Questions</div>
        <div class="guide-prompt-row">
          <button type="button" class="guide-prompt-btn" data-guide-prompt="vuln-threat">
            <span class="guide-prompt-num">1</span>
            <span>Are you assessing a system for security vulnerabilities &amp; threats?</span>
          </button>
          <button type="button" class="guide-prompt-btn" data-guide-prompt="webapp">
            <span class="guide-prompt-num">2</span>
            <span>Are you securing a website, web app, or API?</span>
          </button>
          <button type="button" class="guide-prompt-btn" data-guide-prompt="cloud">
            <span class="guide-prompt-num">3</span>
            <span>Are you designing or reviewing a cloud environment?</span>
          </button>
          <button type="button" class="guide-prompt-btn" data-guide-walkthrough="1">
            <span class="guide-prompt-num">4</span>
            <span>Would you like a 4-step beginner walkthrough? Click here</span>
          </button>
        </div>
      </div>

      <div>
        <div class="guide-section-title">2. Or choose your system / compliance context (${Number(matches.length)} ${matches.length === 1 ? 'match' : 'options'})</div>
        ${matches.length ? `
          <div class="guide-grid">
            ${matches.map((s) => `
              <button type="button" class="guide-card" data-guide-scenario="${escapeHtml(s.id)}">
                <div class="guide-card-top">
                  <span class="guide-card-title">${escapeHtml(s.title)}</span>
                  <span class="guide-card-tag">${escapeHtml(s.tag)}</span>
                </div>
                <div class="guide-card-desc">${escapeHtml(s.shortDesc)}</div>
                <div class="guide-card-fw">Recommended: ${escapeHtml(s.primaryLabel)} &rarr;</div>
              </button>
            `).join('')}
          </div>
        ` : `
          <div class="empty">No preset matched "${escapeHtml(state.query)}". Try "website", "cloud", "gov", "ISO", "OT", or open the 4-step walkthrough above.</div>
        `}
      </div>
    `;

    const input = document.getElementById('guideQuickInput');
    if (input) {
      input.addEventListener('input', (e) => {
        state.query = e.target.value;
        const caret = e.target.selectionStart;
        renderHomeView();
        const nextInput = document.getElementById('guideQuickInput');
        if (nextInput) {
          nextInput.focus();
          if (typeof caret === 'number') nextInput.setSelectionRange(caret, caret);
        }
      });
    }
    const clearBtn = document.getElementById('guideClearQueryBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        state.query = '';
        renderHomeView();
      });
    }
    body.querySelectorAll('[data-guide-prompt]').forEach((btn) => {
      btn.addEventListener('click', () => openOutcome(btn.dataset.guidePrompt));
    });
    body.querySelectorAll('[data-guide-scenario]').forEach((btn) => {
      btn.addEventListener('click', () => openOutcome(btn.dataset.guideScenario));
    });
    const walkBtn = body.querySelector('[data-guide-walkthrough]');
    if (walkBtn) {
      walkBtn.addEventListener('click', () => {
        state.view = 'walkthrough';
        renderModal();
      });
    }
  }

  function renderOutcomeView() {
    const body = document.getElementById('guideModalBody');
    if (!body) return;
    const s = findScenario(state.selectedScenarioId);

    body.innerHTML = `
      <div class="guide-outcome">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn" id="guideBackBtn">&larr; Back to choices</button>
          <span class="meta-line">Proposed Starting Path &bull; ${escapeHtml(s.tag)}</span>
        </div>

        <div class="guide-outcome-hero">
          <div class="guide-outcome-eyebrow">Recommended Framework: ${escapeHtml(s.primaryLabel)}</div>
          <h3 class="guide-outcome-title">${escapeHtml(s.title)}</h3>
          <p class="guide-outcome-why">${escapeHtml(s.why)}</p>
        </div>

        <div>
          <div class="guide-section-title">Areas we will highlight when we open ${escapeHtml(s.primaryLabel)}</div>
          <div class="guide-areas-grid">
            ${s.focusAreas.map((area) => `
              <div class="guide-area-item">
                <div class="guide-area-title">${escapeHtml(area.label)}</div>
                <div class="guide-area-desc">${escapeHtml(area.desc)}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <div>
          <div class="guide-section-title">Quick Steps to Get Productive</div>
          <ol class="guide-steps-list">
            ${s.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}
          </ol>
        </div>

        <div class="guide-outcome-actions">
          <button type="button" class="btn primary" id="guideLaunchBtn">Open ${escapeHtml(s.primaryLabel)} &amp; Highlight Areas &rarr;</button>
          <button type="button" class="btn" id="guideSoaBtn">Start Assessment in GRC Workspace (SoA)</button>
          ${s.companionTab ? `<button type="button" class="btn" id="guideCompanionBtn">Also Check: ${escapeHtml(s.companionLabel)}</button>` : ''}
        </div>
      </div>
    `;

    document.getElementById('guideBackBtn').addEventListener('click', () => {
      state.view = 'home';
      renderModal();
    });
    document.getElementById('guideLaunchBtn').addEventListener('click', () => {
      launchScenario(s);
    });
    document.getElementById('guideSoaBtn').addEventListener('click', () => {
      closeModal();
      if (window.openControlInSoa) {
        window.openControlInSoa({ framework: s.soaFramework, release: s.release || undefined });
      } else if (window.switchGrcTab) {
        window.switchGrcTab('soa');
      }
    });
    const compBtn = document.getElementById('guideCompanionBtn');
    if (compBtn) {
      compBtn.addEventListener('click', () => {
        closeModal();
        if (window.switchGrcTab) window.switchGrcTab(s.companionTab);
      });
    }
  }

  function renderWalkthroughView() {
    const body = document.getElementById('guideModalBody');
    if (!body) return;
    body.innerHTML = `
      <div class="guide-outcome">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn" id="guideBackBtn">&larr; Back to choices</button>
          <span class="meta-line">4-Step Beginner Walkthrough</span>
        </div>

        <div class="guide-outcome-hero">
          <div class="guide-outcome-eyebrow">Step-by-Step Guide</div>
          <h3 class="guide-outcome-title">How to go from zero to a tracked compliance assessment</h3>
          <p class="guide-outcome-why">You do not need to learn all 16+ frameworks. Follow these four steps to pick one baseline, inspect what applies to you, and track progress.</p>
        </div>

        ${WALKTHROUGH_STEPS.map((st) => `
          <div class="guide-walkthrough-step">
            <div style="flex:1 1 320px;">
              <h4>${escapeHtml(st.title)}</h4>
              <p>${escapeHtml(st.desc)}</p>
            </div>
            <button type="button" class="btn primary" data-walk-action="${escapeHtml(st.action)}">${escapeHtml(st.actionLabel)} &rarr;</button>
          </div>
        `).join('')}
      </div>
    `;

    document.getElementById('guideBackBtn').addEventListener('click', () => {
      state.view = 'home';
      renderModal();
    });
    body.querySelectorAll('[data-walk-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.walkAction || '';
        if (act === 'scenarios') {
          state.view = 'home';
          renderModal();
        } else if (act === 'search') {
          closeModal();
          if (window.openGlobalSearch) window.openGlobalSearch('');
        } else if (act.startsWith('tab:')) {
          const tab = act.slice(4);
          closeModal();
          if (window.switchGrcTab) window.switchGrcTab(tab);
        }
      });
    });
  }

  function renderModal() {
    if (state.view === 'outcome') renderOutcomeView();
    else if (state.view === 'walkthrough') renderWalkthroughView();
    else renderHomeView();
  }

  function openOutcome(scenarioId) {
    state.selectedScenarioId = scenarioId;
    state.view = 'outcome';
    renderModal();
  }

  function openGuideWizard(initialMode) {
    ensureModal();
    state.isOpen = true;
    state.view = initialMode === 'walkthrough' ? 'walkthrough' : 'home';
    const opener = document.activeElement;
    returnFocusEl = (opener && opener !== document.body && !modalEl.contains(opener)) ? opener : null;
    modalEl.classList.add('is-open');
    modalEl.removeAttribute('inert');
    modalEl.setAttribute('aria-hidden', 'false');
    renderModal();
    setTimeout(() => {
      const input = document.getElementById('guideQuickInput');
      if (input) input.focus();
    }, 30);
  }

  function closeModal() {
    if (!modalEl) return;
    state.isOpen = false;
    modalEl.classList.remove('is-open');
    const active = document.activeElement;
    if (active && modalEl.contains(active)) {
      if (returnFocusEl && document.contains(returnFocusEl)) returnFocusEl.focus({ preventScroll: true });
      else active.blur();
    }
    returnFocusEl = null;
    modalEl.setAttribute('inert', '');
    modalEl.setAttribute('aria-hidden', 'true');
  }

  function setSelectValueIfReady(id, value) {
    if (!id) return false;
    const sel = document.getElementById(id);
    if (!sel) return false;
    if (value === '') {
      sel.value = '';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    const hasOpt = Array.from(sel.options).some((o) => o.value === value);
    if (!hasOpt) return false;
    if (sel.value !== value) {
      sel.value = value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }

  function applyCheckboxValues(containerId, attrName, values) {
    if (!containerId || !Array.isArray(values)) return;
    const box = document.getElementById(containerId);
    if (!box) return;
    const wanted = new Set(values);
    box.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      const val = cb.getAttribute(attrName) || '';
      const shouldCheck = wanted.has(val);
      if (cb.checked !== shouldCheck) {
        cb.checked = shouldCheck;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }

  function pulseMatchingCards(selector) {
    if (!selector) return;
    setTimeout(() => {
      const cards = Array.from(document.querySelectorAll(selector)).slice(0, 3);
      cards.forEach((card, idx) => {
        card.classList.add('soa-highlight-pulse');
        if (idx === 0) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        setTimeout(() => card.classList.remove('soa-highlight-pulse'), 2400);
      });
    }, 120);
  }

  function renderSpotlightBanner(scenario, activeAreaId) {
    const stream = document.querySelector(`#tab-${scenario.tab} .main-stream`);
    if (!stream) return;

    let banner = stream.querySelector('.guide-spotlight-banner');
    if (!banner) {
      banner = document.createElement('section');
      banner.className = 'guide-spotlight-banner';
      banner.setAttribute('aria-label', 'Guided Focus Areas');
      stream.insertBefore(banner, stream.firstChild);
    }

    banner.innerHTML = `
      <div class="guide-spotlight-head">
        <div>
          <h3 class="guide-spotlight-title">Guided Start: ${escapeHtml(scenario.title)} &rarr; ${escapeHtml(scenario.primaryLabel)}</h3>
          <p class="guide-spotlight-sub">${escapeHtml(scenario.why)}</p>
        </div>
        <div class="guide-spotlight-controls">
          <button type="button" class="btn guide-banner-switch">Switch Scenario</button>
          <button type="button" class="btn guide-banner-dismiss" aria-label="Dismiss guide banner">&times;</button>
        </div>
      </div>
      <div class="guide-focus-chips">
        <span class="guide-focus-label">Priority Areas:</span>
        ${scenario.focusAreas.map((area) => `
          <button type="button" class="guide-focus-chip ${area.id === activeAreaId ? 'is-active' : ''}" data-focus-id="${escapeHtml(area.id)}" title="${escapeHtml(area.desc)}">
            ${escapeHtml(area.label)}
          </button>
        `).join('')}
      </div>
      <div class="guide-spotlight-foot">
        <span><b>Next step:</b> Inspect the highlighted controls below, or open GRC Workspace to track compliance in an SoA.</span>
        <button type="button" class="btn primary guide-banner-soa">Track in GRC Workspace (SoA) &rarr;</button>
      </div>
    `;

    banner.querySelectorAll('[data-focus-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const area = scenario.focusAreas.find((a) => a.id === btn.dataset.focusId);
        if (!area) return;
        const targetSelectId = area.selectId || scenario.preset.selectId;
        if (targetSelectId && area.selectValue !== undefined) {
          setSelectValueIfReady(targetSelectId, area.selectValue);
        }
        if (scenario.preset.searchId && area.searchValue !== undefined) {
          const inp = document.getElementById(scenario.preset.searchId);
          if (inp) {
            inp.value = area.searchValue;
            inp.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
        renderSpotlightBanner(scenario, area.id);
        pulseMatchingCards(scenario.listSelector);
      });
    });

    const switchBtn = banner.querySelector('.guide-banner-switch');
    if (switchBtn) switchBtn.addEventListener('click', () => openGuideWizard());

    const dismissBtn = banner.querySelector('.guide-banner-dismiss');
    if (dismissBtn) dismissBtn.addEventListener('click', () => banner.remove());

    const soaBtn = banner.querySelector('.guide-banner-soa');
    if (soaBtn) {
      soaBtn.addEventListener('click', () => {
        if (window.openControlInSoa) {
          window.openControlInSoa({ framework: scenario.soaFramework, release: scenario.release || undefined });
        } else if (window.switchGrcTab) {
          window.switchGrcTab('soa');
        }
      });
    }
  }

  function applyPresetWithRetry(scenario, attempt) {
    const p = scenario.preset || {};
    if (p.release && scenario.tab === 'e8' && window.setE8Release) {
      window.setE8Release(p.release);
    }

    const ready = !p.selectId || setSelectValueIfReady(p.selectId, p.selectValue);
    if (!ready && attempt < 25) {
      setTimeout(() => applyPresetWithRetry(scenario, attempt + 1), 120);
      return;
    }

    if (p.secondarySelectId && p.secondarySelectValue !== undefined) {
      setSelectValueIfReady(p.secondarySelectId, p.secondarySelectValue);
    }
    if (p.enableStatusNochange) {
      const row = document.getElementById(p.enableStatusNochange);
      const offPill = row ? row.querySelector('.pill-toggle.nochange.off') : null;
      if (offPill) offPill.click();
    }
    if (p.checkboxContainer && p.checkboxValues) {
      applyCheckboxValues(p.checkboxContainer, p.checkboxAttr, p.checkboxValues);
    }
    if (p.searchId && p.searchValue !== undefined) {
      const inp = document.getElementById(p.searchId);
      if (inp) {
        inp.value = p.searchValue;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    const firstFocus = scenario.focusAreas[0] ? scenario.focusAreas[0].id : '';
    renderSpotlightBanner(scenario, firstFocus);
    pulseMatchingCards(scenario.listSelector);
  }

  function launchScenario(scenario) {
    closeModal();
    if (scenario.preset && scenario.preset.release && scenario.tab === 'e8' && window.setE8Release) {
      window.setE8Release(scenario.preset.release);
    }
    if (window.switchGrcTab) {
      window.switchGrcTab(scenario.tab);
    }
    setTimeout(() => applyPresetWithRetry(scenario, 0), 90);
  }

  function bindTriggers() {
    const heroBtn = document.getElementById('openGuideWizardBtn');
    if (heroBtn) {
      heroBtn.addEventListener('click', () => openGuideWizard());
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.isOpen) {
        e.preventDefault();
        closeModal();
      }
    });
  }

  window.openGuideWizard = openGuideWizard;
  bindTriggers();
})();
