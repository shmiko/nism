const db = require('./db');

// Pre-seeded comprehensive multi-framework cybersecurity & GRC terminology
const SEED_TERMS = [
  {
    id: "ISMS",
    term: "ISMS",
    expansion: "Information Security Management System",
    category: "Governance & Risk",
    definition: "A systematic approach to managing sensitive company information so that it remains secure, encompassing people, processes, and IT systems as codified in ISO/IEC 27001.",
    frameworks: ["ISO", "ISM", "NIST"],
    sampleContext: "Clause 4.4: The organization shall establish, implement, maintain and continually improve an ISMS.",
    source: "Standard"
  },
  {
    id: "MFA",
    term: "MFA",
    expansion: "Multi-Factor Authentication",
    category: "Identity & Access",
    definition: "An electronic authentication method in which a user is granted access to a website or application only after successfully presenting two or more pieces of evidence from different factor categories (knowledge, possession, inherence).",
    frameworks: ["E8", "ISM", "NIST", "SOC2", "CPS234", "ISO", "DISP", "PSPF"],
    sampleContext: "Essential Eight Strategy: Multi-factor authentication is enforced for all remote access and privileged actions.",
    source: "Standard"
  },
  {
    id: "PAM",
    term: "PAM",
    expansion: "Privileged Access Management",
    category: "Identity & Access",
    definition: "Cybersecurity strategies and technologies that control, monitor, secure, and audit all human and non-human identities possessing elevated administrative permissions across an enterprise.",
    frameworks: ["E8", "ISM", "NIST", "ISO", "SOC2"],
    sampleContext: "ISO 27002 Control 8.2: The allocation and use of privileged access rights shall be restricted and managed.",
    source: "Standard"
  },
  {
    id: "SOA",
    term: "SoA",
    expansion: "Statement of Applicability",
    category: "Governance & Risk",
    definition: "A mandatory document in ISO/IEC 27001 that identifies the controls selected from Annex A, justifies their inclusion, states their implementation status, and justifies any exclusions.",
    frameworks: ["ISO", "PSPF", "DISP"],
    sampleContext: "ISO 27001 Clause 6.1.3(d): Produce a Statement of Applicability that contains the necessary controls.",
    source: "Standard"
  },
  {
    id: "EDR",
    term: "EDR",
    expansion: "Endpoint Detection and Response",
    category: "Incident & Resilience",
    definition: "An integrated endpoint security solution that combines real-time continuous monitoring and collection of endpoint data with rules-based automated response and analysis capabilities.",
    frameworks: ["ISM", "NIST", "ISO", "SOC2", "CPS234"],
    sampleContext: "CPS 234 Para 26: Mechanisms to detect and respond to security incidents in a timely manner.",
    source: "Standard"
  },
  {
    id: "SIEM",
    term: "SIEM",
    expansion: "Security Information and Event Management",
    category: "Incident & Resilience",
    definition: "A security solution that aggregates, correlates, and analyzes log and event data from multiple enterprise sources to provide real-time threat monitoring, event correlation, and incident investigation.",
    frameworks: ["ISM", "NIST", "ISO", "SOC2", "CPS234"],
    sampleContext: "ISO 27002 Control 8.15 & 8.16: Event logging and centralized monitoring activities.",
    source: "Standard"
  },
  {
    id: "SOAR",
    term: "SOAR",
    expansion: "Security Orchestration, Automation, and Response",
    category: "Incident & Resilience",
    definition: "A stack of compatible software programs that enable an organization to collect data about security threats and respond to security events without human assistance through automated playbooks.",
    frameworks: ["NIST", "MITRE", "ISM"],
    sampleContext: "Automated triage and containment workflows triggered upon high-fidelity EDR alerts.",
    source: "Standard"
  },
  {
    id: "BIA",
    term: "BIA",
    expansion: "Business Impact Analysis",
    category: "Governance & Risk",
    definition: "A systematic process that identifies and evaluates the potential financial, operational, and reputational effects of an interruption to critical business operations on an organization.",
    frameworks: ["CPS234", "ISO", "NIST", "PSPF"],
    sampleContext: "APRA CPS 234 Para 21: Classifying information assets reflecting potential financial or customer impact.",
    source: "Standard"
  },
  {
    id: "RTO",
    term: "RTO",
    expansion: "Recovery Time Objective",
    category: "Incident & Resilience",
    definition: "The maximum acceptable amount of time that a computer, system, network, or application can be down after an unplanned disruption before significant business harm occurs.",
    frameworks: ["ISO", "CPS234", "NIST"],
    sampleContext: "ISO 27002 Control 5.30: ICT readiness for business continuity based on RTO and RPO targets.",
    source: "Standard"
  },
  {
    id: "RPO",
    term: "RPO",
    expansion: "Recovery Point Objective",
    category: "Incident & Resilience",
    definition: "The maximum acceptable age of files or data that must be recovered from backup storage for normal operations to resume if a computer, system, or network fails.",
    frameworks: ["ISO", "CPS234", "NIST"],
    sampleContext: "Ensuring immutable backup schedules satisfy the enterprise-defined RPO tolerance.",
    source: "Standard"
  },
  {
    id: "CUEC",
    term: "CUEC",
    expansion: "Complementary User Entity Controls",
    category: "Cloud & Supply Chain",
    definition: "Controls that service auditors assume will be implemented by user entities (customers) to achieve the criteria stated in a service organization's SOC 1, SOC 2, or ISO 27001 audit report.",
    frameworks: ["SOC2", "CPS234", "ISO"],
    sampleContext: "AICPA TSC & CPS 234 Para 24: Customer responsibility for enforcing MFA and access provisioning into cloud SaaS.",
    source: "Standard"
  },
  {
    id: "CTI",
    term: "CTI",
    expansion: "Cyber Threat Intelligence",
    category: "Threat Intelligence",
    definition: "Evidence-based knowledge, including context, mechanisms, indicators, implications, and action-oriented advice, about an existing or emerging menace or hazard to assets.",
    frameworks: ["ISO", "MITRE", "ISM", "CPS234"],
    sampleContext: "ISO 27002 Control 5.7: Threat intelligence collection and analysis.",
    source: "Standard"
  },
  {
    id: "CUI",
    term: "CUI",
    expansion: "Controlled Unclassified Information",
    category: "Data Protection & Privacy",
    definition: "Government-created or owned information that requires safeguarding or dissemination controls pursuant to and consistent with applicable law, regulations, and government-wide policies.",
    frameworks: ["NIST", "FIPS", "DISP"],
    sampleContext: "NIST SP 800-171 / FIPS 199 moderate baseline protections for non-federal contractors.",
    source: "Standard"
  },
  {
    id: "FIPS",
    term: "FIPS",
    expansion: "Federal Information Processing Standards",
    category: "Cryptography",
    definition: "Publicly announced standards developed by NIST for use in computer systems by non-military American government agencies and government contractors.",
    frameworks: ["FIPS", "NIST", "ISM"],
    sampleContext: "FIPS 140-3: Security Requirements for Cryptographic Modules.",
    source: "Standard"
  },
  {
    id: "CMVP",
    term: "CMVP",
    expansion: "Cryptographic Module Validation Program",
    category: "Cryptography",
    definition: "A joint effort between NIST and the Canadian Centre for Cyber Security that validates cryptographic modules to FIPS 140-3 and related standards.",
    frameworks: ["FIPS", "ISM", "NATO"],
    sampleContext: "Ensuring database and transport encryption uses an active CMVP validated module.",
    source: "Standard"
  },
  {
    id: "CAVP",
    term: "CAVP",
    expansion: "Cryptographic Algorithm Validation Program",
    category: "Cryptography",
    definition: "NIST validation program that tests implementations of FIPS-approved and NIST-recommended cryptographic algorithms for mathematical correctness.",
    frameworks: ["FIPS", "NIST"],
    sampleContext: "Prerequisite algorithm certificate testing required prior to CMVP module testing.",
    source: "Standard"
  },
  {
    id: "OT",
    term: "OT",
    expansion: "Operational Technology",
    category: "Operational Technology",
    definition: "Hardware and software that detects or causes a change, through the direct monitoring and/or control of industrial equipment, assets, processes and events (e.g. SCADA, PLCs, DCS).",
    frameworks: ["AESCSF", "E8", "ISM", "NIST"],
    sampleContext: "ASD Essentials / AESCSF: Segregating IT corporate networks from OT process control networks.",
    source: "Standard"
  },
  {
    id: "ICS",
    term: "ICS",
    expansion: "Industrial Control Systems",
    category: "Operational Technology",
    definition: "A major segment within operational technology that includes supervisory control and data acquisition (SCADA) systems, distributed control systems (DCS), and programmable logic controllers (PLCs).",
    frameworks: ["AESCSF", "NIST", "ISM"],
    sampleContext: "NIST SP 800-82 & AESCSF v2 control overlays for critical energy and water infrastructure.",
    source: "Standard"
  },
  {
    id: "SCADA",
    term: "SCADA",
    expansion: "Supervisory Control and Data Acquisition",
    category: "Operational Technology",
    definition: "A system of software and hardware elements that allows industrial organizations to control industrial processes locally or at remote locations, monitor, gather, and process real-time data.",
    frameworks: ["AESCSF", "ISM", "NIST"],
    sampleContext: "SOCI Act and AESCSF requirements protecting bulk electric and gas telemetry systems.",
    source: "Standard"
  },
  {
    id: "RBAC",
    term: "RBAC",
    expansion: "Role-Based Access Control",
    category: "Identity & Access",
    definition: "An approach to restricting system access to authorized users based on the roles of individual users within an enterprise, rather than granting permissions directly to individuals.",
    frameworks: ["ISM", "NIST", "ISO", "SOC2", "CPS234"],
    sampleContext: "Assigning permissions to organizational duties rather than named user accounts.",
    source: "Standard"
  },
  {
    id: "ABAC",
    term: "ABAC",
    expansion: "Attribute-Based Access Control",
    category: "Identity & Access",
    definition: "An authorization strategy that evaluates attributes (user, resource, environmental conditions) rather than roles alone to make dynamic real-time access decisions.",
    frameworks: ["NIST", "NATO", "ISM"],
    sampleContext: "STANAG 5636 / NATO DCS label-based dynamic security clearance filtering.",
    source: "Standard"
  },
  {
    id: "ZTA",
    term: "ZTA",
    expansion: "Zero Trust Architecture",
    category: "Governance & Risk",
    definition: "A cybersecurity paradigm focused on resource protection and the premise that trust is never granted implicitly but must be continually evaluated regardless of network location.",
    frameworks: ["NIST", "ISM", "ISO"],
    sampleContext: "NIST SP 800-207: Continuous verification of identity, device health, and context.",
    source: "Standard"
  },
  {
    id: "PII",
    term: "PII",
    expansion: "Personally Identifiable Information",
    category: "Data Protection & Privacy",
    definition: "Any representation of information that permits the identity of an individual to whom the information applies to be reasonably inferred by either direct or indirect means.",
    frameworks: ["ISO", "SOC2", "CPS234", "PSPF"],
    sampleContext: "ISO 27002 Control 5.34 and Privacy Act 1988: Protection of PII and privacy notices.",
    source: "Standard"
  },
  {
    id: "PIMS",
    term: "PIMS",
    expansion: "Privacy Information Management System",
    category: "Data Protection & Privacy",
    definition: "An extension to an ISO/IEC 27001 ISMS that specifies requirements and provides guidance for establishing, implementing, maintaining and continually improving privacy management under ISO/IEC 27701.",
    frameworks: ["ISO", "SOC2"],
    sampleContext: "ISO/IEC 27701 PIMS guidance for PII controllers and processors.",
    source: "Standard"
  },
  {
    id: "DLP",
    term: "DLP",
    expansion: "Data Loss Prevention / Data Leakage Prevention",
    category: "Data Protection & Privacy",
    definition: "A set of tools and processes used to ensure that sensitive data is not lost, misused, or accessed by unauthorized users, monitoring data in use, in motion, and at rest.",
    frameworks: ["ISO", "ISM", "NIST"],
    sampleContext: "ISO 27002 Control 8.12: Data leakage prevention measures applied to systems and networks.",
    source: "Standard"
  },
  {
    id: "SAST",
    term: "SAST",
    expansion: "Static Application Security Testing",
    category: "Application Security",
    definition: "A white-box testing methodology that analyzes source code, bytecode, or binaries for security vulnerabilities and coding defects without executing the application.",
    frameworks: ["ISO", "ISM", "NIST"],
    sampleContext: "ISO 27002 Control 8.28: Automated secure coding checks in CI/CD pipeline pre-merge.",
    source: "Standard"
  },
  {
    id: "DAST",
    term: "DAST",
    expansion: "Dynamic Application Security Testing",
    category: "Application Security",
    definition: "A black-box security testing methodology in which an application is tested in its running state from the outside without insight into internal source code.",
    frameworks: ["ISO", "ISM", "NIST"],
    sampleContext: "ISO 27002 Control 8.29: Automated dynamic penetration scans of staging environments.",
    source: "Standard"
  },
  {
    id: "SBOM",
    term: "SBOM",
    expansion: "Software Bill of Materials",
    category: "Cloud & Supply Chain",
    definition: "A formal machine-readable inventory of software components, open-source libraries, and dependencies present in a software artifact and their hierarchical supply chain relationships.",
    frameworks: ["ISO", "NIST", "ISM"],
    sampleContext: "ISO 27002 Control 5.21 & US Executive Order 14028: Tracking component vulnerabilities.",
    source: "Standard"
  },
  {
    id: "APRA",
    term: "APRA",
    expansion: "Australian Prudential Regulation Authority",
    category: "Regulation & Law",
    definition: "The statutory authority that supervises institutions across banking, insurance, and superannuation in Australia, establishing prudential standards including CPS 234 for information security.",
    frameworks: ["CPS234", "PSPF"],
    sampleContext: "APRA CPS 234: Regulating information security capability for all Australian financial institutions.",
    source: "Standard"
  },
  {
    id: "OAIC",
    term: "OAIC",
    expansion: "Office of the Australian Information Commissioner",
    category: "Regulation & Law",
    definition: "The Australian independent statutory agency that integrates the regulation of privacy, freedom of information, and government information management, overseeing the Notifiable Data Breaches (NDB) scheme.",
    frameworks: ["CPS234", "PSPF", "ISM"],
    sampleContext: "Mandatory breach reporting under the Australian Privacy Act 1988 within statutory timeframes.",
    source: "Standard"
  },
  {
    id: "ASD",
    term: "ASD",
    expansion: "Australian Signals Directorate",
    category: "Governance & Risk",
    definition: "Australia's national foreign signals intelligence, cyber warfare, and cyber security agency, publisher of the Australian Information Security Manual (ISM) and the Essential Eight.",
    frameworks: ["ISM", "E8", "IRAP"],
    sampleContext: "Publisher of the ISM, Essential Eight maturity model, and administrator of the IRAP program.",
    source: "Standard"
  },
  {
    id: "ACSC",
    term: "ACSC",
    expansion: "Australian Cyber Security Centre",
    category: "Governance & Risk",
    definition: "The Australian Government's operational lead agency for cyber security, situated within the Australian Signals Directorate (ASD).",
    frameworks: ["ISM", "E8", "IRAP", "DISP"],
    sampleContext: "Reporting cyber incidents and consuming cyber threat advisories from cyber.gov.au.",
    source: "Standard"
  },
  {
    id: "IRAP",
    term: "IRAP",
    expansion: "Information Security Registered Assessors Program",
    category: "Governance & Risk",
    definition: "An ASD initiative that endorses suitably qualified cyber security professionals to provide independent security assessment services to Australian government agencies and industry.",
    frameworks: ["IRAP", "ISM", "PSPF"],
    sampleContext: "Stage 1 (Design) and Stage 2 (Effectiveness) independent ISM cloud security audits.",
    source: "Standard"
  },
  {
    id: "PSPF",
    term: "PSPF",
    expansion: "Protective Security Policy Framework",
    category: "Governance & Risk",
    definition: "The Australian Government framework administered by the Attorney-General's Department setting out protective security requirements across Governance, Personnel, Physical, and Information domains.",
    frameworks: ["PSPF", "ISM"],
    sampleContext: "Mandatory protective security policy for Non-Corporate and Corporate Commonwealth Entities.",
    source: "Standard"
  },
  {
    id: "DISP",
    term: "DISP",
    expansion: "Defence Industry Security Program",
    category: "Governance & Risk",
    definition: "The Australian Department of Defence security assurance program enabling Australian businesses to understand and meet security requirements when working on sensitive Defence tenders and contracts.",
    frameworks: ["DISP", "PSPF", "ISM"],
    sampleContext: "Security accreditation across Governance, Personnel, Physical, and Cyber/Information pillars.",
    source: "Standard"
  },
  {
    id: "AESCSF",
    term: "AESCSF",
    expansion: "Australian Energy Sector Cyber Security Framework",
    category: "Operational Technology",
    definition: "A cyber security assessment framework tailored for the Australian energy sector (electricity, gas, liquid fuels) under the Security of Critical Infrastructure (SOCI) Act 2018.",
    frameworks: ["AESCSF", "NIST", "E8"],
    sampleContext: "Maturity Indicator Levels (MIL-1 to MIL-3) across 11 core domains.",
    source: "Standard"
  },
  {
    id: "SOCI",
    term: "SOCI Act",
    expansion: "Security of Critical Infrastructure Act 2018",
    category: "Regulation & Law",
    definition: "Australian legislation establishing critical infrastructure security obligations, risk management programs, and incident notification mandates across 11 critical infrastructure sectors.",
    frameworks: ["AESCSF", "ISM", "CPS234"],
    sampleContext: "Mandatory 12-hour cyber incident notification for critical impact events to the ACSC.",
    source: "Standard"
  },
  {
    id: "TSC",
    term: "TSC",
    expansion: "Trust Services Criteria",
    category: "Governance & Risk",
    definition: "A set of professional criteria established by the AICPA used to evaluate controls at a service organization relevant to Security, Availability, Processing Integrity, Confidentiality, and Privacy.",
    frameworks: ["SOC2"],
    sampleContext: "AICPA SOC 2 Type I and Type II independent assurance examinations.",
    source: "Standard"
  },
  {
    id: "OSCAL",
    term: "OSCAL",
    expansion: "Open Security Controls Assessment Language",
    category: "Governance & Risk",
    definition: "A set of formats expressed in XML, JSON, and YAML that provide a standardized representation for security and privacy control catalogs, profiles, and assessment plans.",
    frameworks: ["NIST", "ISM"],
    sampleContext: "Machine-readable compliance automation of NIST 800-53 controls.",
    source: "Standard"
  },
  {
    id: "KRI",
    term: "KRI",
    expansion: "Key Risk Indicator",
    category: "Governance & Risk",
    definition: "A metric used to indicate the level of risk to which an enterprise is exposed, providing an early warning signal of increasing risk exposure.",
    frameworks: ["ISO", "CPS234", "SOC2"],
    sampleContext: "Reporting unpatched critical vulnerabilities and phishing click rates to the Board Risk Committee.",
    source: "Standard"
  },
  {
    id: "KPI",
    term: "KPI",
    expansion: "Key Performance Indicator",
    category: "Governance & Risk",
    definition: "A quantifiable measure of performance over time for a specific objective, such as mean time to detect (MTTD) or training completion rates.",
    frameworks: ["ISO", "SOC2"],
    sampleContext: "ISO 27001 Clause 9.1: Monitoring and measuring security objective performance.",
    source: "Standard"
  },
  {
    id: "HSM",
    term: "HSM",
    expansion: "Hardware Security Module",
    category: "Cryptography",
    definition: "A dedicated physical computing device that safeguards and manages digital keys, performs encryption and decryption functions for digital signatures, and provides strong authentication.",
    frameworks: ["FIPS", "ISM", "ISO", "NIST"],
    sampleContext: "FIPS 140-3 Level 3 tamper-resistant hardware cryptographic protection.",
    source: "Standard"
  },
  {
    id: "TLS",
    term: "TLS",
    expansion: "Transport Layer Security",
    category: "Cryptography",
    definition: "A cryptographic protocol designed to provide communications security over a computer network, widely used in web browsing, email, and messaging.",
    frameworks: ["ISM", "FIPS", "NIST", "ISO"],
    sampleContext: "Enforcing TLS 1.3 with approved cipher suites for all network ingress/egress.",
    source: "Standard"
  },
  {
    id: "CVE",
    term: "CVE",
    expansion: "Common Vulnerabilities and Exposures",
    category: "Threat Intelligence",
    definition: "A publicly disclosed computer security flaw reference ID system maintained by The MITRE Corporation.",
    frameworks: ["MITRE", "ISM", "NIST"],
    sampleContext: "Vulnerability management tracking and SLA resolution based on CVSS severity.",
    source: "Standard"
  },
  {
    id: "CVSS",
    term: "CVSS",
    expansion: "Common Vulnerability Scoring System",
    category: "Threat Intelligence",
    definition: "An open framework for communicating the characteristics and severity of software vulnerabilities.",
    frameworks: ["NIST", "ISM", "CPS234"],
    sampleContext: "CPS 234 Para 30 & ISM: Prioritizing remediation for CVSS >= 7.0 / 9.0 vulnerabilities.",
    source: "Standard"
  },
  {
    id: "DMZ",
    term: "DMZ",
    expansion: "Demilitarized Zone (Perimeter Network)",
    category: "Operational Technology",
    definition: "A physical or logical subnetwork that contains and exposes an organization's external-facing services to an untrusted network, while sequestering the rest of the corporate network.",
    frameworks: ["ISM", "NIST", "ISO"],
    sampleContext: "Segregating public web proxies and reverse gateways from core database clusters.",
    source: "Standard"
  }
];

let GoogleGenAI = null;
try {
  const genaiPkg = require('@google/genai');
  GoogleGenAI = genaiPkg.GoogleGenAI || genaiPkg;
} catch (_) {
  GoogleGenAI = null;
}

const { csvEscape } = require('./csvSafe');
const { getSetting } = require('./serverSettings');

class GlossaryStore {
  constructor() {
    this.initialized = false;
  }

  async ensureTable() {
    if (this.initialized) return;
    try {
      await db.query(`
        CREATE TABLE IF NOT EXISTS grc_glossary_terms (
          id VARCHAR(64) PRIMARY KEY,
          term VARCHAR(128) NOT NULL,
          expansion VARCHAR(255),
          category VARCHAR(128),
          definition TEXT,
          frameworks TEXT,
          sample_context TEXT,
          source VARCHAR(128),
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
      `);

      const rows = await db.query('SELECT COUNT(*) as cnt FROM grc_glossary_terms');
      const count = rows && rows[0] ? (rows[0].cnt || rows[0]['COUNT(*)'] || 0) : 0;
      if (Number(count) === 0) {
        for (const t of SEED_TERMS) {
          await db.query(
            `INSERT IGNORE INTO grc_glossary_terms (id, term, expansion, category, definition, frameworks, sample_context, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              t.id,
              t.term,
              t.expansion || '',
              t.category || 'General',
              t.definition || '',
              JSON.stringify(t.frameworks || []),
              t.sampleContext || '',
              t.source || 'Standard',
            ]
          );
        }
      }
      this.initialized = true;
    } catch (err) {
      console.warn('[glossaryStore] Error ensuring database table:', err.message);
      this.initialized = true; // proceed with memory fallback
    }
  }

  getAiClient() {
    if (!GoogleGenAI || !getSetting('GEMINI_API_KEY')) return null;
    try {
      return new GoogleGenAI({
        apiKey: getSetting('GEMINI_API_KEY'),
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    } catch (err) {
      return null;
    }
  }

  async generateJsonWithAi(prompt) {
    const ai = this.getAiClient();
    if (ai) {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });
      return response.text || '';
    }

    const apiKey = getSetting('GEMINI_API_KEY');
    if (apiKey && typeof fetch === 'function') {
      // The key goes in a header, not the URL, so it stays out of proxy and request logs.
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(`Gemini REST error (${resp.status}): ${errText}`);
      }
      const data = await resp.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }

    throw new Error('Gemini API key not configured or AI client unavailable');
  }

  async getTerms(filters = {}) {
    await this.ensureTable();
    const q = String(filters.q || '').trim().toLowerCase();
    const cat = String(filters.category || '').trim().toLowerCase();
    const fw = String(filters.framework || '').trim().toUpperCase();
    const letter = String(filters.letter || '').trim().toUpperCase();

    let sql = 'SELECT * FROM grc_glossary_terms WHERE 1=1';
    const params = [];

    if (cat) {
      sql += ' AND LOWER(category) = ?';
      params.push(cat);
    }
    if (letter && letter !== 'ALL') {
      if (letter === '#') {
        sql += ' AND term REGEXP "^[^A-Z]"';
      } else {
        sql += ' AND term LIKE ?';
        params.push(letter + '%');
      }
    }

    sql += ' ORDER BY term ASC';
    const rawRows = await db.query(sql, params);
    const terms = rawRows.map((r) => {
      let fws = [];
      try {
        fws = typeof r.frameworks === 'string' ? JSON.parse(r.frameworks) : (r.frameworks || []);
      } catch (_) {
        fws = [];
      }
      return {
        id: r.id,
        term: r.term,
        expansion: r.expansion,
        category: r.category,
        definition: r.definition,
        frameworks: fws,
        sampleContext: r.sample_context,
        source: r.source,
      };
    });

    return terms.filter((item) => {
      if (fw && !item.frameworks.map((f) => f.toUpperCase()).includes(fw)) return false;
      if (q) {
        const termsSearch = q.split(/\s+/).filter(Boolean);
        const hay = [item.term, item.expansion, item.category, item.definition, item.frameworks.join(' '), item.sampleContext]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!termsSearch.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }

  async getCategories() {
    await this.ensureTable();
    const rows = await db.query('SELECT DISTINCT category FROM grc_glossary_terms WHERE category IS NOT NULL ORDER BY category ASC');
    return rows.map((r) => r.category).filter(Boolean);
  }

  async getFrameworks() {
    await this.ensureTable();
    const rows = await db.query('SELECT frameworks FROM grc_glossary_terms WHERE frameworks IS NOT NULL');
    const set = new Set();
    for (const r of rows) {
      try {
        const fws = typeof r.frameworks === 'string' ? JSON.parse(r.frameworks) : (r.frameworks || []);
        fws.forEach((f) => set.add(f));
      } catch (_) {}
    }
    return Array.from(set).sort();
  }

  async byIdLookup(rawId) {
    await this.ensureTable();
    const cleanId = String(rawId || '').trim().toUpperCase();
    const rows = await db.query('SELECT * FROM grc_glossary_terms WHERE UPPER(id) = ? OR UPPER(term) = ? LIMIT 1', [cleanId, cleanId]);
    if (!rows || !rows.length) return null;
    const r = rows[0];
    let fws = [];
    try {
      fws = typeof r.frameworks === 'string' ? JSON.parse(r.frameworks) : (r.frameworks || []);
    } catch (_) {}
    return {
      id: r.id,
      term: r.term,
      expansion: r.expansion,
      category: r.category,
      definition: r.definition,
      frameworks: fws,
      sampleContext: r.sample_context,
      source: r.source,
    };
  }

  async addTerm(newTerm) {
    await this.ensureTable();
    const term = String(newTerm.term || '').trim();
    if (!term) throw new Error('Term or acronym is required');

    const id = (newTerm.id || term).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const expansion = String(newTerm.expansion || '').trim();
    const category = String(newTerm.category || 'General').trim();
    const definition = String(newTerm.definition || '').trim();
    const frameworks = Array.isArray(newTerm.frameworks) ? newTerm.frameworks : [];
    const sampleContext = newTerm.sampleContext ? String(newTerm.sampleContext).trim() : '';
    const source = newTerm.source || 'User Added';

    await db.query(
      `INSERT INTO grc_glossary_terms (id, term, expansion, category, definition, frameworks, sample_context, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE term=?, expansion=?, category=?, definition=?, frameworks=?, sample_context=?, source=?`,
      [
        id,
        term,
        expansion,
        category,
        definition,
        JSON.stringify(frameworks),
        sampleContext,
        source,
        term,
        expansion,
        category,
        definition,
        JSON.stringify(frameworks),
        sampleContext,
        source,
      ]
    );

    return { id, term, expansion, category, definition, frameworks, sampleContext, source };
  }

  async deleteTerm(id) {
    await this.ensureTable();
    const cleanId = String(id || '').trim().toUpperCase();
    const res = await db.query('DELETE FROM grc_glossary_terms WHERE UPPER(id) = ? OR UPPER(term) = ?', [cleanId, cleanId]);
    return res && res.affectedRows > 0;
  }

  async buildCsv(termsList) {
    const list = termsList || (await this.getTerms());
    const headers = ['Term', 'Expansion', 'Category', 'Definition', 'Frameworks', 'SampleContext', 'Source'];
    const lines = [headers.join(',')];
    for (const t of list) {
      lines.push([
        csvEscape(t.term),
        csvEscape(t.expansion),
        csvEscape(t.category),
        csvEscape(t.definition),
        csvEscape((t.frameworks || []).join('; ')),
        csvEscape(t.sampleContext),
        csvEscape(t.source),
      ].join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  async detectTermsWithAi({ text, frameworks = [], sampleControls = [] }) {
    await this.ensureTable();
    let corpusSnippet = text ? String(text).trim() : '';
    if (!corpusSnippet && sampleControls.length) {
      corpusSnippet = sampleControls
        .slice(0, 35)
        .map((c) => `[${c.framework || ''} ${c.id}] ${c.title || ''}: ${c.description || ''}`)
        .join('\n\n');
    }

    if (!corpusSnippet) {
      throw new Error('No text or framework samples provided for detection.');
    }

    corpusSnippet = corpusSnippet.slice(0, 15000);

    const prompt = `You are a Principal Cybersecurity & GRC Architect.
Analyze the following security framework controls and regulatory texts. Detect and extract the most important and common acronyms (e.g. MFA, ISMS, CISO, PAM, EDR, SIEM, BIA, CUEC, FIPS) and technical terminology.

For each detected term, provide:
1. "term": The exact acronym or short term (e.g. "CUEC", "MFA", "ISMS")
2. "expansion": The full official spelled-out expansion
3. "category": Choose the single best fit from: ["Governance & Risk", "Identity & Access", "Cryptography", "Incident & Resilience", "Cloud & Supply Chain", "Threat Intelligence", "Data Protection & Privacy", "Operational Technology", "Application Security", "Regulation & Law"]
4. "definition": An authoritative, plain-English 1-2 sentence definition written for auditors and security engineers.
5. "frameworks": An array of applicable security framework identifiers (e.g. ["ISO", "CPS234", "ISM", "NIST", "SOC2"])
6. "sampleContext": A short clause or phrase demonstrating how it is used in the text.

Respond ONLY with valid JSON in this exact structure:
{
  "detectedTerms": [
    {
      "term": "...",
      "expansion": "...",
      "category": "...",
      "definition": "...",
      "frameworks": ["..."],
      "sampleContext": "..."
    }
  ]
}

Text to analyze:
${corpusSnippet}`;

    try {
      const rawText = await this.generateJsonWithAi(prompt);
      const parsed = JSON.parse(rawText);
      const detected = Array.isArray(parsed.detectedTerms) ? parsed.detectedTerms : [];

      const allExisting = await this.getTerms();
      const existingIds = new Set(allExisting.map((t) => t.id.toUpperCase()));

      return detected.map((item) => ({
        id: item.term.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
        term: item.term,
        expansion: item.expansion || item.term,
        category: item.category || 'General',
        definition: item.definition || '',
        frameworks: Array.isArray(item.frameworks) ? item.frameworks : frameworks,
        sampleContext: item.sampleContext || '',
        source: 'AI Detected (gemini-4-hydrogen)',
        isAlreadyInGlossary: existingIds.has(item.term.toUpperCase().replace(/[^A-Z0-9_-]/g, '')),
      }));
    } catch (err) {
      console.warn('[glossaryStore] Gemini detection failed or unavailable, using heuristic fallback:', err.message);
      return this.heuristicDetect(corpusSnippet, frameworks);
    }
  }

  async defineTermWithAi(term, context = '') {
    await this.ensureTable();
    const cleanTerm = String(term || '').trim();
    if (!cleanTerm) throw new Error('Term is required');

    const prompt = `You are a Principal Cybersecurity & GRC Architect.
Define the cybersecurity acronym or technical term "${cleanTerm}".
${context ? 'Context: ' + context : ''}

Respond ONLY with valid JSON in this exact structure:
{
  "term": "${cleanTerm}",
  "expansion": "Full spelled-out name",
  "category": "One of: Governance & Risk, Identity & Access, Cryptography, Incident & Resilience, Cloud & Supply Chain, Threat Intelligence, Data Protection & Privacy, Operational Technology, Application Security, Regulation & Law",
  "definition": "Clear, authoritative 1-2 sentence definition written for security auditors and GRC practitioners.",
  "frameworks": ["Relevant framework acronyms e.g. ISO, NIST, ISM, SOC2, CPS234"],
  "sampleContext": "Example of how this standard or term is audited or implemented in practice"
}`;

    try {
      const rawText = await this.generateJsonWithAi(prompt);
      const parsed = JSON.parse(rawText);
      return {
        id: cleanTerm.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
        term: parsed.term || cleanTerm,
        expansion: parsed.expansion || cleanTerm,
        category: parsed.category || 'Governance & Risk',
        definition: parsed.definition || 'Cybersecurity and compliance term.',
        frameworks: Array.isArray(parsed.frameworks) ? parsed.frameworks : [],
        sampleContext: parsed.sampleContext || '',
        source: 'AI Generated (gemini-4-hydrogen)',
      };
    } catch (err) {
      console.warn('[glossaryStore] Gemini single-term definition failed, using dictionary fallback:', err.message);
      const existing = await this.byIdLookup(cleanTerm);
      if (existing) return Object.assign({}, existing, { source: 'Pre-seeded Corpus' });
      return {
        id: cleanTerm.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
        term: cleanTerm,
        expansion: cleanTerm,
        category: 'Governance & Risk',
        definition: `Cybersecurity and information assurance concept referenced across compliance controls.`,
        frameworks: ['ISM', 'NIST', 'ISO'],
        sampleContext: `Referenced in enterprise security baselines and audit checklists.`,
        source: 'Fallback Definition',
      };
    }
  }

  async heuristicDetect(text, frameworks) {
    const acronyms = new Set();
    const regex = /\b[A-Z][A-Z0-9]{1,6}(?:-[A-Z0-9]+)?\b/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
      const word = match[0];
      if (word.length >= 2 && word.length <= 8 && !['THE', 'FOR', 'AND', 'ALL', 'NOT', 'ARE', 'CAN', 'ANY', 'SEE', 'PER'].includes(word)) {
        acronyms.add(word);
      }
    }

    const allExisting = await this.getTerms();
    const existingIds = new Set(allExisting.map((t) => t.id.toUpperCase()));

    const results = [];
    for (const ac of Array.from(acronyms).slice(0, 20)) {
      const known = allExisting.find((t) => t.id.toUpperCase() === ac || t.term.toUpperCase() === ac);
      if (known) {
        results.push(Object.assign({}, known, { isAlreadyInGlossary: true }));
      } else {
        results.push({
          id: ac,
          term: ac,
          expansion: ac,
          category: 'Governance & Risk',
          definition: `Heuristically detected technical term in analyzed framework controls.`,
          frameworks: frameworks.length ? frameworks : ['ISM', 'NIST'],
          sampleContext: `Found in analyzed control text.`,
          source: 'Heuristic Extraction',
          isAlreadyInGlossary: false,
        });
      }
    }
    return results;
  }
}

const glossaryStore = new GlossaryStore();

module.exports = {
  glossaryStore,
  SEED_TERMS,
};
