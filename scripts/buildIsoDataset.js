const fs = require('fs');
const path = require('path');

const ismsClauses = [
  {
    id: "ISO-4.1",
    category: "Clause 4 — Context",
    section: "4.1 Understanding Organization Context",
    title: "Understanding the Organisation and Its Context",
    levels: ["ISO 27001 ISMS", "Governance"],
    description: "The organization shall determine external and internal issues that are relevant to its purpose and that affect its ability to achieve the intended outcome(s) of its information security management system.",
    guidance: "Audit Evidence: Context analysis document, PESTLE/SWOT analysis, risk appetite statement, and register of external/internal drivers.",
    references: "ISO/IEC 27001:2022 Clause 4.1"
  },
  {
    id: "ISO-4.2",
    category: "Clause 4 — Context",
    section: "4.2 Interested Parties",
    title: "Understanding Needs and Expectations of Interested Parties",
    levels: ["ISO 27001 ISMS", "Stakeholders"],
    description: "The organization shall determine interested parties relevant to the ISMS, their relevant requirements, and which requirements will be addressed through the ISMS.",
    guidance: "Audit Evidence: Stakeholder register, legal and regulatory matrix (privacy, contractual, APRA, GDPR), and customer security expectations mapping.",
    references: "ISO/IEC 27001:2022 Clause 4.2"
  },
  {
    id: "ISO-4.3",
    category: "Clause 4 — Context",
    section: "4.3 ISMS Scope",
    title: "Determining the Scope of the ISMS",
    levels: ["ISO 27001 ISMS", "Scope Boundary"],
    description: "The organization shall determine the boundaries and applicability of the information security management system to establish its scope, considering issues in 4.1, requirements in 4.2, and interfaces/dependencies.",
    guidance: "Audit Evidence: Formally approved ISMS Scope Document detailing inclusions, exclusions with documented justifications, network/physical boundaries, and supply chain interfaces.",
    references: "ISO/IEC 27001:2022 Clause 4.3"
  },
  {
    id: "ISO-4.4",
    category: "Clause 4 — Context",
    section: "4.4 ISMS Establishment",
    title: "Information Security Management System",
    levels: ["ISO 27001 ISMS", "Lifecycle"],
    description: "The organization shall establish, implement, maintain and continually improve an information security management system, including the processes needed and their interactions, in accordance with the requirements of this document.",
    guidance: "Audit Evidence: ISMS framework map, process architecture, and operational records demonstrating ongoing system operation.",
    references: "ISO/IEC 27001:2022 Clause 4.4"
  },
  {
    id: "ISO-5.1",
    category: "Clause 5 — Leadership",
    section: "5.1 Leadership & Commitment",
    title: "Leadership and Commitment",
    levels: ["ISO 27001 ISMS", "Executive"],
    description: "Top management shall demonstrate leadership and commitment with respect to the ISMS by ensuring policy and objectives are established, resources are available, communicating importance, and promoting continual improvement.",
    guidance: "Audit Evidence: Board and executive committee minutes, budget approvals for cybersecurity, top-management communications, and performance reviews.",
    references: "ISO/IEC 27001:2022 Clause 5.1"
  },
  {
    id: "ISO-5.2",
    category: "Clause 5 — Leadership",
    section: "5.2 Policy",
    title: "Information Security Policy",
    levels: ["ISO 27001 ISMS", "Policy"],
    description: "Top management shall establish an information security policy that is appropriate to the purpose of the organization, includes objectives or framework for objectives, includes commitment to satisfy requirements, and commitment to continual improvement.",
    guidance: "Audit Evidence: Executive-signed Information Security Policy, evidence of staff distribution and acknowledgement, and documented annual reviews.",
    references: "ISO/IEC 27001:2022 Clause 5.2"
  },
  {
    id: "ISO-5.3",
    category: "Clause 5 — Leadership",
    section: "5.3 Roles & Authorities",
    title: "Organizational Roles, Responsibilities and Authorities",
    levels: ["ISO 27001 ISMS", "Roles & RACI"],
    description: "Top management shall ensure that the responsibilities and authorities for roles relevant to information security are assigned and communicated throughout the organization.",
    guidance: "Audit Evidence: Organizational charts, CISO/Security Officer job descriptions, security steering committee terms of reference, and RACI matrices.",
    references: "ISO/IEC 27001:2022 Clause 5.3"
  },
  {
    id: "ISO-6.1.1",
    category: "Clause 6 — Planning",
    section: "6.1 Risk & Opportunity Planning",
    title: "Actions to Address Risks and Opportunities — General",
    levels: ["ISO 27001 ISMS", "Risk Management"],
    description: "When planning for the ISMS, the organization shall consider the issues in 4.1 and requirements in 4.2 and determine risks and opportunities that need to be addressed to assure intended outcomes, prevent undesired effects, and achieve continual improvement.",
    guidance: "Audit Evidence: Enterprise risk management framework integration, strategic risk register, and opportunity assessment documentation.",
    references: "ISO/IEC 27001:2022 Clause 6.1.1"
  },
  {
    id: "ISO-6.1.2",
    category: "Clause 6 — Planning",
    section: "6.1.2 Risk Assessment",
    title: "Information Security Risk Assessment Process",
    levels: ["ISO 27001 ISMS", "Risk Assessment"],
    description: "The organization shall define and apply an information security risk assessment process that establishes criteria, identifies risks associated with loss of confidentiality, integrity, and availability, and evaluates potential consequences and realistic likelihoods.",
    guidance: "Audit Evidence: Risk Assessment Methodology, risk acceptance criteria, risk assessment scoring matrices, and completed asset/system risk assessment registers.",
    references: "ISO/IEC 27001:2022 Clause 6.1.2; ISO/IEC 27005"
  },
  {
    id: "ISO-6.1.3",
    category: "Clause 6 — Planning",
    section: "6.1.3 Risk Treatment & SoA",
    title: "Information Security Risk Treatment & Statement of Applicability (SoA)",
    levels: ["ISO 27001 ISMS", "SoA & Treatment"],
    description: "The organization shall define and apply an information security risk treatment process to select appropriate treatment options, determine necessary controls, compare with ISO/IEC 27001:2022 Annex A, produce a Statement of Applicability (SoA), and formulate a risk treatment plan.",
    guidance: "Audit Evidence: Formal Statement of Applicability (SoA) covering all 93 Annex A controls with inclusion/exclusion justifications and implementation status, risk treatment plan, and risk owner sign-offs.",
    references: "ISO/IEC 27001:2022 Clause 6.1.3; Annex A"
  },
  {
    id: "ISO-6.2",
    category: "Clause 6 — Planning",
    section: "6.2 Objectives",
    title: "Information Security Objectives and Planning to Achieve Them",
    levels: ["ISO 27001 ISMS", "Objectives & KPIs"],
    description: "The organization shall establish information security objectives at relevant functions and levels. Objectives must be measurable, consider applicable requirements, monitored, communicated, updated, and have documented action plans (what, who, when, resources).",
    guidance: "Audit Evidence: Annual security objectives matrix, KPI/OKR tracking dashboards, project milestones, and evaluation of results.",
    references: "ISO/IEC 27001:2022 Clause 6.2"
  },
  {
    id: "ISO-6.3",
    category: "Clause 6 — Planning",
    section: "6.3 Planning of Changes",
    title: "Planning of Changes to the ISMS",
    levels: ["ISO 27001 ISMS", "Change Planning"],
    description: "When the organization determines the need for changes to the information security management system, the changes shall be carried out in a planned manner.",
    guidance: "Audit Evidence: ISMS change logs, transition plans, architectural roadmaps, and steering committee change approvals.",
    references: "ISO/IEC 27001:2022 Clause 6.3"
  },
  {
    id: "ISO-7.1",
    category: "Clause 7 — Support",
    section: "7.1 Resources",
    title: "Resources for the ISMS",
    levels: ["ISO 27001 ISMS", "Resourcing"],
    description: "The organization shall determine and provide the resources needed for the establishment, implementation, maintenance and continual improvement of the ISMS.",
    guidance: "Audit Evidence: Security department budget, headcount allocation, specialized tooling licenses, and third-party consultant engagements.",
    references: "ISO/IEC 27001:2022 Clause 7.1"
  },
  {
    id: "ISO-7.2",
    category: "Clause 7 — Support",
    section: "7.2 Competence",
    title: "Competence and Qualifications",
    levels: ["ISO 27001 ISMS", "Skills & Training"],
    description: "The organization shall determine necessary competence of persons doing work affecting security performance, ensure competence on the basis of education/training/experience, take actions to acquire competence, and retain documented evidence.",
    guidance: "Audit Evidence: Training records, professional certifications (CISSP, CISM, CISA), role competency matrices, and performance reviews.",
    references: "ISO/IEC 27001:2022 Clause 7.2"
  },
  {
    id: "ISO-7.3",
    category: "Clause 7 — Support",
    section: "7.3 Awareness",
    title: "Information Security Awareness",
    levels: ["ISO 27001 ISMS", "Security Culture"],
    description: "Persons doing work under the organization's control shall be aware of the security policy, their contribution to ISMS effectiveness, and implications of not conforming with ISMS requirements.",
    guidance: "Audit Evidence: Security onboarding records, annual awareness training completion tracking, phishing simulation metrics, and awareness bulletins.",
    references: "ISO/IEC 27001:2022 Clause 7.3"
  },
  {
    id: "ISO-7.4",
    category: "Clause 7 — Support",
    section: "7.4 Communication",
    title: "Internal and External Communication",
    levels: ["ISO 27001 ISMS", "Communications"],
    description: "The organization shall determine the need for internal and external communications relevant to the ISMS, including what to communicate, when to communicate, with whom to communicate, and how to communicate.",
    guidance: "Audit Evidence: Communication plan matrix, incident notification protocols, customer security advisory channels, and regulatory reporting procedures.",
    references: "ISO/IEC 27001:2022 Clause 7.4"
  },
  {
    id: "ISO-7.5",
    category: "Clause 7 — Support",
    section: "7.5 Documented Information",
    title: "Documented Information (Creation, Update & Control)",
    levels: ["ISO 27001 ISMS", "Documentation"],
    description: "The ISMS shall include documented information required by ISO/IEC 27001 and determined by the organization as necessary. Creating, updating, and controlling documents requires appropriate identification, format, review, approval, distribution, and protection.",
    guidance: "Audit Evidence: Document control procedure, document register with version history and owner approvals, retention schedules, and access controls on ISMS repositories.",
    references: "ISO/IEC 27001:2022 Clause 7.5"
  },
  {
    id: "ISO-8.1",
    category: "Clause 8 — Operation",
    section: "8.1 Operational Planning",
    title: "Operational Planning and Control",
    levels: ["ISO 27001 ISMS", "Operations"],
    description: "The organization shall plan, implement and control processes needed to meet information security requirements, and to implement actions determined in Clause 6, by establishing process criteria and controlling processes in accordance with criteria.",
    guidance: "Audit Evidence: Standard operating procedures (SOPs), change management logs, outsourced process controls, and operational records.",
    references: "ISO/IEC 27001:2022 Clause 8.1"
  },
  {
    id: "ISO-8.2",
    category: "Clause 8 — Operation",
    section: "8.2 Risk Assessment Execution",
    title: "Information Security Risk Assessment Execution",
    levels: ["ISO 27001 ISMS", "Risk Execution"],
    description: "The organization shall perform information security risk assessments at planned intervals or when significant changes are proposed or occur, in accordance with criteria established in 6.1.2, and retain documented results.",
    guidance: "Audit Evidence: Periodic risk assessment reports, project/system risk reviews before go-live, and updated risk register entries.",
    references: "ISO/IEC 27001:2022 Clause 8.2"
  },
  {
    id: "ISO-8.3",
    category: "Clause 8 — Operation",
    section: "8.3 Risk Treatment Execution",
    title: "Information Security Risk Treatment Execution",
    levels: ["ISO 27001 ISMS", "Risk Execution"],
    description: "The organization shall implement the information security risk treatment plan and retain documented information of the results of the information security risk treatment.",
    guidance: "Audit Evidence: Risk treatment tracking records, milestone sign-offs, evidence of control deployment, and residual risk approvals.",
    references: "ISO/IEC 27001:2022 Clause 8.3"
  },
  {
    id: "ISO-9.1",
    category: "Clause 9 — Evaluation",
    section: "9.1 Monitoring & Evaluation",
    title: "Monitoring, Measurement, Analysis and Evaluation",
    levels: ["ISO 27001 ISMS", "Metrics & KPIs"],
    description: "The organization shall evaluate the information security performance and the effectiveness of the ISMS, determining what needs to be monitored, methods for monitoring, when monitoring is performed, who monitors, and who evaluates results.",
    guidance: "Audit Evidence: Security telemetry dashboards, vulnerability SLAs, incident response metrics (MTTD/MTTR), control testing reports, and evaluation summaries.",
    references: "ISO/IEC 27001:2022 Clause 9.1"
  },
  {
    id: "ISO-9.2",
    category: "Clause 9 — Evaluation",
    section: "9.2 Internal Audit",
    title: "Internal Audit Programme & Execution",
    levels: ["ISO 27001 ISMS", "Audit Assurance"],
    description: "The organization shall conduct internal audits at planned intervals to provide information on whether the ISMS conforms to requirements and is effectively implemented and maintained. An audit programme must be planned, established, implemented and maintained.",
    guidance: "Audit Evidence: Annual internal audit schedule, auditor independence verification, formal internal audit reports, and audit finding corrective action plans.",
    references: "ISO/IEC 27001:2022 Clause 9.2"
  },
  {
    id: "ISO-9.3",
    category: "Clause 9 — Evaluation",
    section: "9.3 Management Review",
    title: "Management Review of the ISMS",
    levels: ["ISO 27001 ISMS", "Executive Review"],
    description: "Top management shall review the organization's ISMS at planned intervals to ensure its continuing suitability, adequacy and effectiveness, reviewing past actions, external/internal changes, feedback on security performance, nonconformities, and opportunities.",
    guidance: "Audit Evidence: Management Review input pack, detailed meeting minutes, decisions regarding continual improvement, and resource allocation sign-offs.",
    references: "ISO/IEC 27001:2022 Clause 9.3"
  },
  {
    id: "ISO-10.1",
    category: "Clause 10 — Improvement",
    section: "10.1 Continual Improvement",
    title: "Continual Improvement of the ISMS",
    levels: ["ISO 27001 ISMS", "Continual Improvement"],
    description: "The organization shall continually improve the suitability, adequacy and effectiveness of the information security management system.",
    guidance: "Audit Evidence: Continual improvement logs, lessons learned from audits and incidents, security program maturity increases, and optimization initiatives.",
    references: "ISO/IEC 27001:2022 Clause 10.1"
  },
  {
    id: "ISO-10.2",
    category: "Clause 10 — Improvement",
    section: "10.2 Corrective Action",
    title: "Nonconformity and Corrective Action",
    levels: ["ISO 27001 ISMS", "Corrective Action"],
    description: "When a nonconformity occurs, the organization shall react to the nonconformity, take action to control and correct it, deal with consequences, evaluate the need for action to eliminate causes, implement action, review effectiveness, and update risks/ISMS.",
    guidance: "Audit Evidence: Corrective Action Requests (CARs), root cause analyses (5-Whys), CAPA registers, and post-remediation effectiveness checks.",
    references: "ISO/IEC 27001:2022 Clause 10.2"
  }
];

// ISO 27002:2022 / Annex A 93 Controls
const iso27002Controls = [
  // Theme 5: Organisational controls (37 controls)
  { id: "A.5.1", theme: "Organisational", title: "Policies for information security", desc: "Information security policy and topic-specific policies shall be defined, approved by management, published, communicated to and acknowledged by relevant personnel and relevant interested parties, and reviewed at planned intervals and if significant changes occur.", guidance: "Audit Evidence: Master policy register, topic-specific policies (access, cryptography, clear desk, remote work), approval signatures, and annual review evidence.", refs: "ISO/IEC 27002:2022 5.1; #Preventive #Governance" },
  { id: "A.5.2", theme: "Organisational", title: "Information security roles and responsibilities", desc: "Information security roles and responsibilities shall be defined and allocated according to the organization needs.", guidance: "Audit Evidence: Position descriptions, CISO appointment, asset owner assignments, RACI matrix, and delegations of authority.", refs: "ISO/IEC 27002:2022 5.2; #Preventive #Governance" },
  { id: "A.5.3", theme: "Organisational", title: "Segregation of duties", desc: "Conflicting duties and conflicting areas of responsibility shall be segregated to reduce opportunities for unauthorized or unintentional modification or misuse of organizational assets.", guidance: "Audit Evidence: Separation of dev and prod, dual-authorization on financial/privilege systems, access matrix reviews, and role conflict rules.", refs: "ISO/IEC 27002:2022 5.3; #Preventive #Governance" },
  { id: "A.5.4", theme: "Organisational", title: "Management responsibilities", desc: "Management shall require all personnel to apply information security in accordance with the established information security policy and topic-specific policies of the organization.", guidance: "Audit Evidence: Performance objectives, security compliance KPIs in management appraisals, and executive enforcement records.", refs: "ISO/IEC 27002:2022 5.4; #Preventive #Governance" },
  { id: "A.5.5", theme: "Organisational", title: "Contact with authorities", desc: "The organization shall establish and maintain contact with relevant authorities.", guidance: "Audit Evidence: Register of regulatory contacts (e.g. ASD/ACSC, APRA, OAIC, law enforcement), liaison protocols, and escalation guidelines.", refs: "ISO/IEC 27002:2022 5.5; #Corrective #Resilience" },
  { id: "A.5.6", theme: "Organisational", title: "Contact with special interest groups", desc: "The organization shall establish and maintain contact with special interest groups or other specialist security forums and professional associations.", guidance: "Audit Evidence: Memberships in AusCERT, ISACA, FIRST, AISA, industry ISACs, and threat-sharing bodies.", refs: "ISO/IEC 27002:2022 5.6; #Preventive #Threat_intelligence" },
  { id: "A.5.7", theme: "Organisational", title: "Threat intelligence", desc: "Information relating to information security threats shall be collected and analysed to produce threat intelligence.", guidance: "Audit Evidence (NEW 2022): CTI platform subscriptions, automated IOC ingestion into SIEM/EDR, tactical/operational threat briefs, and MITRE mapping.", refs: "ISO/IEC 27002:2022 5.7; #Preventive #Detective #Threat_intelligence" },
  { id: "A.5.8", theme: "Organisational", title: "Information security in project management", desc: "Information security shall be integrated into project management.", guidance: "Audit Evidence: Security gates in PMO/Agile methodologies, security architecture reviews, threat models, and pre-production risk assessments.", refs: "ISO/IEC 27002:2022 5.8; #Preventive #Governance" },
  { id: "A.5.9", theme: "Organisational", title: "Inventory of information and other associated assets", desc: "An inventory of information and other associated assets, including owners, shall be developed and maintained.", guidance: "Audit Evidence: CMDB / Asset inventory (hardware, software, data, cloud instances, endpoints) with named owners and classification tiers.", refs: "ISO/IEC 27002:2022 5.9; #Preventive #Asset_management" },
  { id: "A.5.10", theme: "Organisational", title: "Acceptable use of information and other associated assets", desc: "Rules for the acceptable use and procedures for handling information and other associated assets shall be identified, documented and implemented.", guidance: "Audit Evidence: Acceptable Use Policy (AUP), employee acknowledgements upon hire, BYOD guidelines, and periodic re-affirmations.", refs: "ISO/IEC 27002:2022 5.10; #Preventive #Asset_management" },
  { id: "A.5.11", theme: "Organisational", title: "Return of assets", desc: "Personnel and other interested parties as appropriate shall return all the organization's assets in their possession upon change or termination of their employment, contract or agreement.", guidance: "Audit Evidence: Offboarding checklist, asset recovery receipt logs, remote MDM wipe verification, and hardware return tracking.", refs: "ISO/IEC 27002:2022 5.11; #Preventive #Asset_management" },
  { id: "A.5.12", theme: "Organisational", title: "Classification of information", desc: "Information shall be classified in accordance with the information security needs of the organization based on confidentiality, integrity, availability and relevant interested party requirements.", guidance: "Audit Evidence: Data classification schema (e.g., Public, Internal, Confidential, Restricted / NC, OS, P, S, TS) and asset tagging registers.", refs: "ISO/IEC 27002:2022 5.12; #Preventive #Information_protection" },
  { id: "A.5.13", theme: "Organisational", title: "Labelling of information", desc: "An appropriate set of procedures for information labelling shall be developed and implemented in accordance with the information classification scheme adopted by the organization.", guidance: "Audit Evidence: Automated DLP/email headers, document metadata watermarks, physical media labels, and secure storage classification tags.", refs: "ISO/IEC 27002:2022 5.13; #Preventive #Information_protection" },
  { id: "A.5.14", theme: "Organisational", title: "Information transfer", desc: "Information transfer rules, procedures or agreements shall be in place for all types of transfer facilities within the organization and between the organization and other parties.", guidance: "Audit Evidence: SFTP/TLS encryption requirements, API security policies, data transfer agreements, and approved encrypted removable media rules.", refs: "ISO/IEC 27002:2022 5.14; #Preventive #Information_protection" },
  { id: "A.5.15", theme: "Organisational", title: "Access control", desc: "Rules to control physical and logical access to information and other associated assets shall be established and implemented based on business and information security requirements.", guidance: "Audit Evidence: Access Control Policy, Need-to-know / Least privilege enforcement, RBAC schemas, and quarterly access review logs.", refs: "ISO/IEC 27002:2022 5.15; #Preventive #Identity_and_access_management" },
  { id: "A.5.16", theme: "Organisational", title: "Identity management", desc: "The full life cycle of identities shall be managed.", guidance: "Audit Evidence: Centralized IdP (Entra ID/Okta), automated Joiner-Mover-Leaver (JML) workflows, unique identity mandates, and deactivation SLAs.", refs: "ISO/IEC 27002:2022 5.16; #Preventive #Identity_and_access_management" },
  { id: "A.5.17", theme: "Organisational", title: "Authentication information", desc: "Allocation and management of authentication information shall be controlled by a management process, including advising personnel on appropriate handling of authentication information.", guidance: "Audit Evidence: Password complexity & rotation policies, FIDO2/WebAuthn/MFA enrollment, password manager deployment, and vaulting controls.", refs: "ISO/IEC 27002:2022 5.17; #Preventive #Identity_and_access_management" },
  { id: "A.5.18", theme: "Organisational", title: "Access rights", desc: "Access rights to information and other associated assets shall be provisioned, reviewed, modified and removed in accordance with the organization's topic-specific policy on and rules for access control.", guidance: "Audit Evidence: User access reviews (UAR) sign-offs, manager approvals for permission changes, and immediate revocation logs upon departure.", refs: "ISO/IEC 27002:2022 5.18; #Preventive #Identity_and_access_management" },
  { id: "A.5.19", theme: "Organisational", title: "Information security in supplier relationships", desc: "Processes and procedures shall be defined and implemented to manage the information security risks associated with the use of supplier's products or services.", guidance: "Audit Evidence: Third-party risk management (TPRM) policy, vendor tiering matrix, and supplier onboarding security checklists.", refs: "ISO/IEC 27002:2022 5.19; #Preventive #Supplier_relationships_security" },
  { id: "A.5.20", theme: "Organisational", title: "Addressing information security within supplier agreements", desc: "Relevant information security requirements shall be established and agreed with each supplier based on the type of supplier relationship.", guidance: "Audit Evidence: Master Services Agreements (MSAs), Data Processing Addendums (DPAs), right-to-audit clauses, and security SLA schedules.", refs: "ISO/IEC 27002:2022 5.20; #Preventive #Supplier_relationships_security" },
  { id: "A.5.21", theme: "Organisational", title: "Managing information security in the ICT supply chain", desc: "Processes and procedures shall be defined and implemented to manage the information security risks associated with the ICT products and services supply chain.", guidance: "Audit Evidence: Hardware provenance checks, Software Bill of Materials (SBOM), open-source dependency scanning (Snyk/Dependabot), and component authenticity verification.", refs: "ISO/IEC 27002:2022 5.21; #Preventive #Supplier_relationships_security" },
  { id: "A.5.22", theme: "Organisational", title: "Monitoring, review and change management of supplier services", desc: "The organization shall regularly monitor, review, evaluate and manage change in supplier information security practices and service delivery.", guidance: "Audit Evidence: Annual SOC 2 / ISO 27001 certificate audits of vendors, supplier performance scorecards, and vendor incident post-mortems.", refs: "ISO/IEC 27002:2022 5.22; #Detective #Supplier_relationships_security" },
  { id: "A.5.23", theme: "Organisational", title: "Information security for use of cloud services", desc: "Processes for acquisition, use, management and exit from cloud services shall be established in accordance with the organization's information security requirements.", guidance: "Audit Evidence (NEW 2022): Cloud security policy, Shared Responsibility Matrix, CSPM posture monitoring, cloud access security broker (CASB), and cloud exit strategies.", refs: "ISO/IEC 27002:2022 5.23; #Preventive #Supplier_relationships_security" },
  { id: "A.5.24", theme: "Organisational", title: "Information security incident management planning and preparation", desc: "The organization shall plan and prepare for managing information security incidents by defining, establishing and communicating information security incident management processes, roles and responsibilities.", guidance: "Audit Evidence: Incident Response Plan (IRP), defined severity levels, designated incident response team (CSIRT), and communications protocols.", refs: "ISO/IEC 27002:2022 5.24; #Corrective #Information_security_event_management" },
  { id: "A.5.25", theme: "Organisational", title: "Assessment and decision on information security events", desc: "The organization shall assess information security events and decide if they are to be categorized as information security incidents.", guidance: "Audit Evidence: Event triage playbooks, SOC runbooks, correlation rules, and event-to-incident escalation records.", refs: "ISO/IEC 27002:2022 5.25; #Detective #Information_security_event_management" },
  { id: "A.5.26", theme: "Organisational", title: "Response to information security incidents", desc: "Information security incidents shall be responded to in accordance with the documented procedures.", guidance: "Audit Evidence: Incident handling logs, containment and eradication records, regulatory notification logs (APRA, OAIC, ASD), and crisis team minutes.", refs: "ISO/IEC 27002:2022 5.26; #Corrective #Information_security_event_management" },
  { id: "A.5.27", theme: "Organisational", title: "Learning from information security incidents", desc: "Knowledge gained from information security incidents shall be used to strengthen and improve the information security controls.", guidance: "Audit Evidence: Post-Incident Review (PIR) reports, root-cause analyses, lessons-learned action items, and control remediation tracking.", refs: "ISO/IEC 27002:2022 5.27; #Corrective #Information_security_event_management" },
  { id: "A.5.28", theme: "Organisational", title: "Collection of evidence", desc: "The organization shall define and implement procedures for the identification, collection, acquisition and preservation of evidence related to information security events.", guidance: "Audit Evidence: Digital forensics procedures, chain-of-custody documentation, write-blocker and forensic disk image logs, and evidentiary preservation rules.", refs: "ISO/IEC 27002:2022 5.28; #Corrective #Information_security_event_management" },
  { id: "A.5.29", theme: "Organisational", title: "Information security during disruption", desc: "The organization shall plan how to maintain information security at an appropriate level during disruption.", guidance: "Audit Evidence: Business Continuity Plan (BCP), Disaster Recovery (DR) runbooks including security baseline maintenance during failover, and alternate site access controls.", refs: "ISO/IEC 27002:2022 5.29; #Preventive #Continuity" },
  { id: "A.5.30", theme: "Organisational", title: "ICT readiness for business continuity", desc: "ICT readiness shall be planned, implemented, maintained and tested based on business continuity objectives and ICT continuity requirements.", guidance: "Audit Evidence (NEW 2022): RTO/RPO targets, DR test reports, backup restoration test logs, failover simulations, and high-availability architecture diagrams.", refs: "ISO/IEC 27002:2022 5.30; #Preventive #Continuity" },
  { id: "A.5.31", theme: "Organisational", title: "Legal, statutory, regulatory and contractual requirements", desc: "Legal, statutory, regulatory and contractual requirements relevant to information security and the organization's approach to meet these requirements shall be identified, documented and kept up to date.", guidance: "Audit Evidence: Legal and compliance register (Privacy Act, SOCI Act, APRA CPS 234, HIPAA, GDPR), and compliance assessment records.", refs: "ISO/IEC 27002:2022 5.31; #Preventive #Legal_and_compliance" },
  { id: "A.5.32", theme: "Organisational", title: "Intellectual property rights", desc: "The organization shall implement appropriate procedures to protect intellectual property rights.", guidance: "Audit Evidence: Software licensing audit logs, copyright notices, IP assignment clauses in employment contracts, and open-source license compliance tooling.", refs: "ISO/IEC 27002:2022 5.32; #Preventive #Legal_and_compliance" },
  { id: "A.5.33", theme: "Organisational", title: "Protection of records", desc: "Records shall be protected from loss, destruction, falsification, unauthorized access and unauthorized release in accordance with legal, statutory, regulatory and contractual requirements.", guidance: "Audit Evidence: Records retention and disposal policy, immutable WORM storage for critical audit logs, and secure archive procedures.", refs: "ISO/IEC 27002:2022 5.33; #Preventive #Information_protection" },
  { id: "A.5.34", theme: "Organisational", title: "Privacy and protection of PII", desc: "The organization shall identify and meet the requirements regarding the preservation of privacy and protection of PII according to applicable laws and regulations and contractual requirements.", guidance: "Audit Evidence: Privacy Impact Assessments (PIAs), Data Protection Officer (DPO) charter, privacy notices, data subject request (DSAR) workflows, and consent records.", refs: "ISO/IEC 27002:2022 5.34; #Preventive #Legal_and_compliance" },
  { id: "A.5.35", theme: "Organisational", title: "Independent review of information security", desc: "The organization's approach to managing information security and its implementation including people, processes and technologies shall be reviewed independently at planned intervals or when significant changes occur.", guidance: "Audit Evidence: Independent external audit reports (ISO 27001 surveillance/recertification, IRAP assessments, SOC 2 Type II), and audit finding tracking.", refs: "ISO/IEC 27002:2022 5.35; #Detective #Information_security_assurance" },
  { id: "A.5.36", theme: "Organisational", title: "Compliance with policies and standards for information security", desc: "Managers shall regularly review the compliance of information processing and procedures within their area of responsibility with the appropriate security policies, topic-specific policies and standards.", guidance: "Audit Evidence: Management compliance review checklists, internal control walk-throughs, and automated policy compliance reporting.", refs: "ISO/IEC 27002:2022 5.36; #Detective #Legal_and_compliance" },
  { id: "A.5.37", theme: "Organisational", title: "Documented operating procedures", desc: "Operating procedures for information processing facilities shall be documented and made available to all personnel who need them.", guidance: "Audit Evidence: Standard operating procedures (SOPs), system administration guides, change and release instructions, and maintenance runbooks.", refs: "ISO/IEC 27002:2022 5.37; #Preventive #Governance" },

  // Theme 6: People controls (8 controls)
  { id: "A.6.1", theme: "People", title: "Screening", desc: "Background verification checks on all candidates to become personnel shall be carried out prior to joining the organization and on an ongoing basis taking into consideration applicable laws, regulations and ethics and be proportional to the business requirements, the classification of the information to be accessed and the perceived risks.", guidance: "Audit Evidence: Pre-employment background checks (police checks, identity verification, reference checks, credential verification), and periodic re-vetting for privileged roles.", refs: "ISO/IEC 27002:2022 6.1; #Preventive #Human_resource_security" },
  { id: "A.6.2", theme: "People", title: "Terms and conditions of employment", desc: "The employment contractual agreements shall state the personnel's and the organization's responsibilities for information security.", guidance: "Audit Evidence: Employment contracts containing security clauses, code of conduct agreements, and disciplinary consequences for security breaches.", refs: "ISO/IEC 27002:2022 6.2; #Preventive #Human_resource_security" },
  { id: "A.6.3", theme: "People", title: "Information security awareness, education and training", desc: "Personnel of the organization and relevant interested parties shall receive appropriate information security awareness, education and training and regular updates of the organizational information security policy, topic-specific policies and procedures, as relevant for their job function.", guidance: "Audit Evidence: LMS completion tracking, role-based training (e.g., secure coding for developers, social engineering for finance), and annual compliance attestations.", refs: "ISO/IEC 27002:2022 6.3; #Preventive #Human_resource_security" },
  { id: "A.6.4", theme: "People", title: "Disciplinary process", desc: "A disciplinary process shall be formalized and communicated to take action against personnel and other relevant interested parties who have committed an information security policy violation.", guidance: "Audit Evidence: Documented HR disciplinary policy, graduated sanctions protocol, and records of investigations/disciplinary actions.", refs: "ISO/IEC 27002:2022 6.4; #Corrective #Human_resource_security" },
  { id: "A.6.5", theme: "People", title: "Responsibilities after termination or change of employment", desc: "Information security responsibilities and duties that remain valid after termination or change of employment shall be defined, enforced and communicated to the relevant personnel and other interested parties.", guidance: "Audit Evidence: Exit interview acknowledgements, post-employment NDA reminder letters, and continuing confidentiality obligations.", refs: "ISO/IEC 27002:2022 6.5; #Preventive #Human_resource_security" },
  { id: "A.6.6", theme: "People", title: "Confidentiality or non-disclosure agreements", desc: "Confidentiality or non-disclosure agreements reflecting the organization's needs for the protection of information shall be identified, documented, regularly reviewed and signed by personnel and other relevant interested parties.", guidance: "Audit Evidence: Executed NDAs with employees, contractors, partners, and third-party vendors, with periodic review against business needs.", refs: "ISO/IEC 27002:2022 6.6; #Preventive #Human_resource_security" },
  { id: "A.6.7", theme: "People", title: "Remote working", desc: "Security measures shall be implemented when personnel are working remotely to protect information accessed, processed or stored outside the organization's premises.", guidance: "Audit Evidence: Remote Working Policy, corporate VPN/ZTNA, endpoint encryption, home Wi-Fi security guidelines, and remote screen privacy requirements.", refs: "ISO/IEC 27002:2022 6.7; #Preventive #Human_resource_security" },
  { id: "A.6.8", theme: "People", title: "Information security event reporting", desc: "The organization shall provide a mechanism for personnel to report observed or suspected information security events through appropriate channels in a timely manner.", guidance: "Audit Evidence: One-click phish reporting buttons, security hotline/helpdesk ticketing, whistleblower channels, and staff reporting awareness records.", refs: "ISO/IEC 27002:2022 6.8; #Detective #Information_security_event_management" },

  // Theme 7: Physical controls (14 controls)
  { id: "A.7.1", theme: "Physical", title: "Physical security perimeters", desc: "Security perimeters shall be defined and used to protect areas that contain information and other associated assets.", guidance: "Audit Evidence: Building access perimeters, fences, keycard turnstiles, manned security receptions, and physical barrier assessments.", refs: "ISO/IEC 27002:2022 7.1; #Preventive #Physical_security" },
  { id: "A.7.2", theme: "Physical", title: "Physical entry", desc: "Secure areas shall be protected by appropriate entry controls and access points.", guidance: "Audit Evidence: Badge reader logs, visitor escort policies, visitor logbooks, and multi-factor biometric controls for server rooms.", refs: "ISO/IEC 27002:2022 7.2; #Preventive #Physical_security" },
  { id: "A.7.3", theme: "Physical", title: "Securing offices, rooms and facilities", desc: "Physical security for offices, rooms and facilities shall be designed and implemented.", guidance: "Audit Evidence: Lockable doors, privacy blinds, anti-tailgating devices, and secure conference room configurations.", refs: "ISO/IEC 27002:2022 7.3; #Preventive #Physical_security" },
  { id: "A.7.4", theme: "Physical", title: "Physical security monitoring", desc: "Premises shall be continuously monitored for unauthorized physical access.", guidance: "Audit Evidence (NEW 2022): CCTV cameras covering entry/exit points, motion sensors, alarm systems with 24/7 monitoring, and 30+ day footage retention.", refs: "ISO/IEC 27002:2022 7.4; #Detective #Physical_security" },
  { id: "A.7.5", theme: "Physical", title: "Protecting against physical and environmental threats", desc: "Protection against physical and environmental threats, such as natural disasters and other intentional or unintentional physical threats to infrastructure shall be designed and implemented.", guidance: "Audit Evidence: Fire suppression (FM-200/Inergen), flood sensors, temperature/humidity controls, and seismic bracing.", refs: "ISO/IEC 27002:2022 7.5; #Preventive #Physical_security" },
  { id: "A.7.6", theme: "Physical", title: "Working in secure areas", desc: "Security measures for working in secure areas shall be designed and implemented.", guidance: "Audit Evidence: Clean-room rules, ban on personal recording/mobile devices in operations centers, and dual-occupancy requirements.", refs: "ISO/IEC 27002:2022 7.6; #Preventive #Physical_security" },
  { id: "A.7.7", theme: "Physical", title: "Clear desk and clear screen", desc: "Clear desk rules for papers and removable storage media and clear screen rules for information processing facilities shall be defined and appropriately enforced.", guidance: "Audit Evidence: Auto screen-lock policies (<= 5 mins), lockable pedestals, clean desk audits, and secure document disposal consoles.", refs: "ISO/IEC 27002:2022 7.7; #Preventive #Physical_security" },
  { id: "A.7.8", theme: "Physical", title: "Equipment siting and protection", desc: "Equipment shall be sited and protected to reduce risks from environmental threats and hazards, and opportunities for unauthorized access.", guidance: "Audit Evidence: Server rack locks, power cable segregation, environmental shielding, and positioning screens away from public view.", refs: "ISO/IEC 27002:2022 7.8; #Preventive #Physical_security" },
  { id: "A.7.9", theme: "Physical", title: "Security of assets off-premises", desc: "Off-site assets shall be protected.", guidance: "Audit Evidence: Mobile device asset registry, full disk encryption (BitLocker/FileVault), Kensington locks, and travel security advisories.", refs: "ISO/IEC 27002:2022 7.9; #Preventive #Physical_security" },
  { id: "A.7.10", theme: "Physical", title: "Storage media", desc: "Storage media shall be managed through their life cycle of acquisition, use, transportation and disposal in accordance with the organization's classification scheme and handling requirements.", guidance: "Audit Evidence: Encrypted external hard drives, media transit logs, secure storage safes, and media sanitization logs.", refs: "ISO/IEC 27002:2022 7.10; #Preventive #Physical_security" },
  { id: "A.7.11", theme: "Physical", title: "Supporting utilities", desc: "Information processing facilities shall be protected from power failures and other disruptions caused by failures in supporting utilities.", guidance: "Audit Evidence: Uninterruptible Power Supplies (UPS), backup diesel generators, redundant HVAC cooling systems, and regular generator load testing logs.", refs: "ISO/IEC 27002:2022 7.11; #Preventive #Physical_security" },
  { id: "A.7.12", theme: "Physical", title: "Cabling security", desc: "Cables carrying power, data or supporting information services shall be protected from interception, interference or damage.", guidance: "Audit Evidence: Conduit shielding, structured cabling trays, patch panel lock boxes, and separation of power and data cables.", refs: "ISO/IEC 27002:2022 7.12; #Preventive #Physical_security" },
  { id: "A.7.13", theme: "Physical", title: "Equipment maintenance", desc: "Equipment shall be correctly maintained to ensure availability, integrity and confidentiality of information.", guidance: "Audit Evidence: Hardware vendor maintenance contracts, scheduled servicing logs, and vetting of maintenance technicians.", refs: "ISO/IEC 27002:2022 7.13; #Preventive #Physical_security" },
  { id: "A.7.14", theme: "Physical", title: "Secure disposal or re-use of equipment", desc: "Items of equipment containing storage media shall be verified to ensure that any sensitive data and licensed software has been removed or securely overwritten prior to disposal or re-use.", guidance: "Audit Evidence: NAID/NIST SP 800-88 R1 media sanitization certificates, degaussing/shredding logs, and cryptographically erased hardware records.", refs: "ISO/IEC 27002:2022 7.14; #Preventive #Physical_security" },

  // Theme 8: Technological controls (34 controls)
  { id: "A.8.1", theme: "Technological", title: "User endpoint devices", desc: "Information stored on, processed by or accessible via user endpoint devices shall be protected.", guidance: "Audit Evidence: Endpoint Management (Intune/Jamf), BitLocker/FileVault disk encryption, host firewalls, USB port blocking, and auto-patching.", refs: "ISO/IEC 27002:2022 8.1; #Preventive #System_and_network_security" },
  { id: "A.8.2", theme: "Technological", title: "Privileged access rights", desc: "The allocation and use of privileged access rights shall be restricted and managed.", guidance: "Audit Evidence: Privileged Access Management (PAM) solution, Just-In-Time (JIT) access, separate admin accounts, session recording, and MFA.", refs: "ISO/IEC 27002:2022 8.2; #Preventive #Identity_and_access_management" },
  { id: "A.8.3", theme: "Technological", title: "Information access restriction", desc: "Access to information and other associated assets shall be restricted in accordance with the established topic-specific policy on access control.", guidance: "Audit Evidence: Access Control Lists (ACLs), role-based permissions on file shares and databases, and data compartmentalization.", refs: "ISO/IEC 27002:2022 8.3; #Preventive #Identity_and_access_management" },
  { id: "A.8.4", theme: "Technological", title: "Access to source code", desc: "Read and write access to source code, development tools and software libraries shall be appropriately managed.", guidance: "Audit Evidence: Git branch protection rules, mandatory peer code review, MFA on code repositories (GitHub/GitLab), and restricted repository access.", refs: "ISO/IEC 27002:2022 8.4; #Preventive #Application_security" },
  { id: "A.8.5", theme: "Technological", title: "Secure authentication", desc: "Secure authentication technologies and procedures shall be implemented based on information access restrictions and the topic-specific policy on access control.", guidance: "Audit Evidence: Multi-Factor Authentication (MFA) enforcement on all remote and admin logins, certificate-based authentication, and adaptive risk-based auth.", refs: "ISO/IEC 27002:2022 8.5; #Preventive #Identity_and_access_management" },
  { id: "A.8.6", theme: "Technological", title: "Capacity management", desc: "The use of resources shall be monitored and adjusted in line with current and expected capacity requirements.", guidance: "Audit Evidence: Cloud auto-scaling rules, disk/CPU/RAM alerting thresholds in Datadog/CloudWatch, and quarterly capacity forecasting reviews.", refs: "ISO/IEC 27002:2022 8.6; #Preventive #System_and_network_security" },
  { id: "A.8.7", theme: "Technological", title: "Protection against malware", desc: "Protection against malware shall be implemented and supported by appropriate user awareness.", guidance: "Audit Evidence: EDR/XDR agent deployment (CrowdStrike/Defender), real-time behavioural scanning, centralized definition updates, and isolated detonation sandboxes.", refs: "ISO/IEC 27002:2022 8.7; #Preventive #Detective #System_and_network_security" },
  { id: "A.8.8", theme: "Technological", title: "Management of technical vulnerabilities", desc: "Information about technical vulnerabilities of information systems in use shall be obtained, the organization's exposure to such vulnerabilities evaluated and appropriate measures taken.", guidance: "Audit Evidence: Automated vulnerability scanner reports (Tenable/Qualys), vulnerability triage SLAs (e.g. Critical <= 48h), and patch deployment tracking.", refs: "ISO/IEC 27002:2022 8.8; #Preventive #Threat_and_vulnerability_management" },
  { id: "A.8.9", theme: "Technological", title: "Configuration management", desc: "Configurations, including security configurations, of hardware, software, services and networks shall be established, documented, implemented, monitored and reviewed.", guidance: "Audit Evidence (NEW 2022): CIS Benchmark hardening baselines, Infrastructure as Code (Terraform/Ansible), configuration drift detection, and golden images.", refs: "ISO/IEC 27002:2022 8.9; #Preventive #Secure_configuration" },
  { id: "A.8.10", theme: "Technological", title: "Information deletion", desc: "Information stored in information systems, devices or in any other storage media shall be deleted when no longer required.", guidance: "Audit Evidence (NEW 2022): Automated data retention scripts, cryptographic erasure, S3 lifecycle expiration policies, and verified database purging logs.", refs: "ISO/IEC 27002:2022 8.10; #Preventive #Information_protection" },
  { id: "A.8.11", theme: "Technological", title: "Data masking", desc: "Data masking shall be used in accordance with the organization's topic-specific policy on access control and other related topic-specific policies, and business requirements, taking applicable legislation into consideration.", guidance: "Audit Evidence (NEW 2022): Dynamic data masking (DDM), pseudonymization and anonymization in test/analytics environments, and tokenization of sensitive PII.", refs: "ISO/IEC 27002:2022 8.11; #Preventive #Information_protection" },
  { id: "A.8.12", theme: "Technological", title: "Data leakage prevention", desc: "Data leakage prevention measures shall be applied to systems, networks and any other devices that process, store or transmit sensitive information.", guidance: "Audit Evidence (NEW 2022): DLP agent policies blocking unauthorized USB/cloud uploads, email outbound DLP scanning, and sensitivity label enforcement.", refs: "ISO/IEC 27002:2022 8.12; #Preventive #Detective #Information_protection" },
  { id: "A.8.13", theme: "Technological", title: "Information backup", desc: "Backup copies of information, software and systems shall be maintained and regularly tested in accordance with the agreed topic-specific policy on backup.", guidance: "Audit Evidence: 3-2-1 backup strategy, immutable ransomware-protected air-gapped backups, daily backup logs, and quarterly restore verification testing.", refs: "ISO/IEC 27002:2022 8.13; #Corrective #Continuity" },
  { id: "A.8.14", theme: "Technological", title: "Redundancy of information processing facilities", desc: "Information processing facilities shall be implemented with redundancy sufficient to meet availability requirements.", guidance: "Audit Evidence: Multi-Availability Zone (Multi-AZ) cloud deployments, dual ISP uplinks, database clustering, and automatic failover tests.", refs: "ISO/IEC 27002:2022 8.14; #Preventive #Continuity" },
  { id: "A.8.15", theme: "Technological", title: "Logging", desc: "Logs that record activities, exceptions, faults and other relevant events shall be produced, stored, protected and analysed.", guidance: "Audit Evidence: Centralized SIEM logging (Splunk/Sentinel), audit log integrity protections, retention for >= 12 months, and log coverage across all servers/APIs.", refs: "ISO/IEC 27002:2022 8.15; #Detective #Information_security_event_management" },
  { id: "A.8.16", theme: "Technological", title: "Monitoring activities", desc: "Networks, systems and applications shall be monitored for anomalous behaviour and appropriate actions taken to evaluate potential information security incidents.", guidance: "Audit Evidence (NEW 2022): Continuous SOC monitoring, UEBA baseline anomaly detection, automated alert escalation, and SIEM correlation rules.", refs: "ISO/IEC 27002:2022 8.16; #Detective #Information_security_event_management" },
  { id: "A.8.17", theme: "Technological", title: "Clock synchronization", desc: "The clocks of information processing systems shall be synchronized to approved time sources.", guidance: "Audit Evidence: NTP time sync configuration across all servers and firewalls locked to authoritative external time servers (e.g. pool.ntp.org).", refs: "ISO/IEC 27002:2022 8.17; #Preventive #System_and_network_security" },
  { id: "A.8.18", theme: "Technological", title: "Use of privileged utility programs", desc: "The use of utility programs that might be capable of overriding system and application controls shall be restricted and tightly controlled.", guidance: "Audit Evidence: Whitelisting of approved admin utilities, blocking unauthorized diagnostic/debugger tools on production servers, and privileged audit logs.", refs: "ISO/IEC 27002:2022 8.18; #Preventive #System_and_network_security" },
  { id: "A.8.19", theme: "Technological", title: "Installation of software on operational systems", desc: "Procedures and measures shall be implemented to securely manage software installation on operational systems.", guidance: "Audit Evidence: Application whitelisting (AppLocker/WDAC), removal of local admin rights, and centralized software deployment pipelines.", refs: "ISO/IEC 27002:2022 8.19; #Preventive #Secure_configuration" },
  { id: "A.8.20", theme: "Technological", title: "Networks security", desc: "Networks and network devices shall be secured, managed and controlled to protect information in systems and applications.", guidance: "Audit Evidence: Next-Gen Firewall (NGFW) configs, IDS/IPS rules, router hardening baselines, and regular network topology diagrams.", refs: "ISO/IEC 27002:2022 8.20; #Preventive #System_and_network_security" },
  { id: "A.8.21", theme: "Technological", title: "Security of network services", desc: "Security mechanisms, service levels and service requirements of network services shall be identified, implemented and monitored.", guidance: "Audit Evidence: VPN/SD-WAN security SLAs, DDoS mitigation services (Cloudflare/Akamai), and dedicated leased line encryption.", refs: "ISO/IEC 27002:2022 8.21; #Preventive #System_and_network_security" },
  { id: "A.8.22", theme: "Technological", title: "Segregation of networks", desc: "Groups of information services, users and information systems shall be segregated on networks.", guidance: "Audit Evidence: VLAN segmentation, micro-segmentation, DMZs, isolation of guest Wi-Fi and production database tiers, and firewall ACLs.", refs: "ISO/IEC 27002:2022 8.22; #Preventive #System_and_network_security" },
  { id: "A.8.23", theme: "Technological", title: "Web filtering", desc: "Access to external websites shall be managed to reduce exposure to malicious content.", guidance: "Audit Evidence (NEW 2022): Secure Web Gateway (SWG), DNS filtering (Cisco Umbrella/Quad9), category-based blocking of malicious/illegal domains, and TLS inspection.", refs: "ISO/IEC 27002:2022 8.23; #Preventive #System_and_network_security" },
  { id: "A.8.24", theme: "Technological", title: "Use of cryptography", desc: "Rules for the effective use of cryptography, including cryptographic key management, shall be defined and implemented.", guidance: "Audit Evidence: Cryptography Policy, TLS 1.3 / AES-256 standard encryption, KMS key rotation procedures, and HSM usage for master keys.", refs: "ISO/IEC 27002:2022 8.24; #Preventive #Information_protection" },
  { id: "A.8.25", theme: "Technological", title: "Secure development life cycle", desc: "Rules for the secure development of software and systems shall be established and applied.", guidance: "Audit Evidence: Secure SDLC policy, DevSecOps pipeline integration, threat modeling in sprints, and developer security guidelines (OWASP Top 10).", refs: "ISO/IEC 27002:2022 8.25; #Preventive #Application_security" },
  { id: "A.8.26", theme: "Technological", title: "Application security requirements", desc: "Information security requirements shall be identified, specified and approved when developing or acquiring applications.", guidance: "Audit Evidence: Security requirements documentation in user stories, authentication/input validation requirements, and data protection specs.", refs: "ISO/IEC 27002:2022 8.26; #Preventive #Application_security" },
  { id: "A.8.27", theme: "Technological", title: "Secure system architecture and engineering principles", desc: "Principles for engineering secure systems shall be established, documented, maintained and applied to any information system development activities.", guidance: "Audit Evidence: Architecture review board approvals, Zero Trust principles, defense-in-depth design, and secure defaults.", refs: "ISO/IEC 27002:2022 8.27; #Preventive #Application_security" },
  { id: "A.8.28", theme: "Technological", title: "Secure coding", desc: "Secure coding principles shall be applied to software development.", guidance: "Audit Evidence (NEW 2022): SAST tooling integrated into CI/CD (SonarQube/Checkmarx), secure coding standard compliance, and vulnerability remediation pre-merge.", refs: "ISO/IEC 27002:2022 8.28; #Preventive #Application_security" },
  { id: "A.8.29", theme: "Technological", title: "Security testing in development and acceptance", desc: "Security testing processes shall be defined and implemented in the development life cycle.", guidance: "Audit Evidence: DAST scanning, annual third-party penetration testing, user acceptance security sign-offs, and bug bounty program results.", refs: "ISO/IEC 27002:2022 8.29; #Detective #Application_security" },
  { id: "A.8.30", theme: "Technological", title: "Outsourced development", desc: "The organization shall direct, monitor and review the activities related to outsourced system development.", guidance: "Audit Evidence: Outsourced development contracts, code ownership clauses, independent security testing before code acceptance, and contractor code reviews.", refs: "ISO/IEC 27002:2022 8.30; #Preventive #Supplier_relationships_security" },
  { id: "A.8.31", theme: "Technological", title: "Separation of development, test and production environments", desc: "Development, testing and production environments shall be separated and secured.", guidance: "Audit Evidence: Separate AWS accounts / VPCs for dev, test, and prod, no production customer data in non-prod, and role-based access restrictions.", refs: "ISO/IEC 27002:2022 8.31; #Preventive #Application_security" },
  { id: "A.8.32", theme: "Technological", title: "Change management", desc: "Changes to information processing facilities and information systems shall be subject to change management procedures.", guidance: "Audit Evidence: Change Advisory Board (CAB) records, automated CI/CD deployment gates, emergency change procedures, and rollback plans.", refs: "ISO/IEC 27002:2022 8.32; #Preventive #Secure_configuration" },
  { id: "A.8.33", theme: "Technological", title: "Test information", desc: "Test information shall be appropriately selected, secured and managed.", guidance: "Audit Evidence: Synthetic test data generation, sanitization/masking logs when operational data is used, and deletion of test data after testing.", refs: "ISO/IEC 27002:2022 8.33; #Preventive #Application_security" },
  { id: "A.8.34", theme: "Technological", title: "Protection of information systems during audit testing", desc: "Audit tests and other assurance activities involving the assessment of operational systems shall be planned and agreed between the tester and appropriate management.", guidance: "Audit Evidence: Penetration testing Rules of Engagement (RoE), audit test schedules, out-of-hours test planning, and monitoring during testing.", refs: "ISO/IEC 27002:2022 8.34; #Preventive #Information_security_assurance" },
];

const standards = [
  {
    code: "ISO27001-ISMS",
    name: "ISO/IEC 27001:2022 ISMS Clauses 4–10 (Management System Requirements)",
    summary: "Mandatory clauses for establishing, implementing, maintaining, and continually improving an Information Security Management System (ISMS).",
    requirements: ismsClauses.map(c => ({
      id: c.id,
      category: c.category,
      section: c.section,
      title: c.title,
      levels: c.levels,
      description: c.description,
      guidance: c.guidance,
      references: c.references
    }))
  },
  {
    code: "ISO27002-ORG",
    name: "Theme 5: Organisational Controls (ISO 27002:2022 / Annex A.5)",
    summary: "37 organisational controls covering security policies, asset management, access governance, threat intelligence, cloud services, and supply chain.",
    requirements: iso27002Controls.filter(c => c.theme === 'Organisational').map(c => ({
      id: c.id,
      category: "Theme 5 — Organisational",
      section: `ISO 27002:2022 Clause ${c.id.replace('A.', '')}`,
      title: c.title,
      levels: ["Organisational Controls", c.title.includes("cloud") ? "Cloud Security" : c.title.includes("supplier") ? "Supply Chain" : "Governance"],
      description: c.desc,
      guidance: c.guidance,
      references: c.refs
    }))
  },
  {
    code: "ISO27002-PEOPLE",
    name: "Theme 6: People Controls (ISO 27002:2022 / Annex A.6)",
    summary: "8 people controls covering screening, terms of employment, awareness training, disciplinary actions, remote work, and event reporting.",
    requirements: iso27002Controls.filter(c => c.theme === 'People').map(c => ({
      id: c.id,
      category: "Theme 6 — People",
      section: `ISO 27002:2022 Clause ${c.id.replace('A.', '')}`,
      title: c.title,
      levels: ["People Controls", "Human Resources"],
      description: c.desc,
      guidance: c.guidance,
      references: c.refs
    }))
  },
  {
    code: "ISO27002-PHYSICAL",
    name: "Theme 7: Physical Controls (ISO 27002:2022 / Annex A.7)",
    summary: "14 physical controls covering physical perimeters, entry controls, office security, environmental threats, clear desk, and equipment disposal.",
    requirements: iso27002Controls.filter(c => c.theme === 'Physical').map(c => ({
      id: c.id,
      category: "Theme 7 — Physical",
      section: `ISO 27002:2022 Clause ${c.id.replace('A.', '')}`,
      title: c.title,
      levels: ["Physical Controls", "Premises & Facilities"],
      description: c.desc,
      guidance: c.guidance,
      references: c.refs
    }))
  },
  {
    code: "ISO27002-TECH",
    name: "Theme 8: Technological Controls (ISO 27002:2022 / Annex A.8)",
    summary: "34 technological controls covering endpoints, privileged access, malware defense, vulnerabilities, configuration, data masking, DLP, logging, and secure coding.",
    requirements: iso27002Controls.filter(c => c.theme === 'Technological').map(c => ({
      id: c.id,
      category: "Theme 8 — Technological",
      section: `ISO 27002:2022 Clause ${c.id.replace('A.', '')}`,
      title: c.title,
      levels: ["Technological Controls", c.title.includes("code") || c.title.includes("development") ? "AppSec & SDLC" : "Technical Controls"],
      description: c.desc,
      guidance: c.guidance,
      references: c.refs
    }))
  }
];

const totalControls = standards.reduce((acc, s) => acc + s.requirements.length, 0);

const fullDataset = {
  release: "2022",
  title: "ISO/IEC 27001:2022 & ISO/IEC 27002:2022 — Information Security Management Systems & Controls",
  standards
};

const outPath = path.join(__dirname, '..', 'data', 'iso', 'iso_2022.json');
fs.writeFileSync(outPath, JSON.stringify(fullDataset, null, 2), 'utf8');
console.log(`Generated ISO 27001 & ISO 27002 dataset with ${totalControls} controls across ${standards.length} standards at ${outPath}`);
