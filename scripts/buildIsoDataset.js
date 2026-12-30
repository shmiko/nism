// Builds data/iso/iso_2022.json: the clause and control NUMBERS of ISO/IEC 27001:2022
// and its Annex A (ISO/IEC 27002:2022), and nothing else.
//
// ISO's text is copyrighted, and its licence terms do not allow titles, descriptions or
// summaries of them to be put in software or a database without a separate licence. Do
// not add any here. The ids must stay as they are: saved assessments, RAID items and
// mappings refer to them.

const fs = require('fs');
const path = require('path');

const CLAUSES = [
  '4.1', '4.2', '4.3', '4.4',
  '5.1', '5.2', '5.3',
  '6.1.1', '6.1.2', '6.1.3', '6.2', '6.3',
  '7.1', '7.2', '7.3', '7.4', '7.5',
  '8.1', '8.2', '8.3',
  '9.1', '9.2', '9.3',
  '10.1', '10.2',
];

// Annex A groups: code used by filters and links, section number, number of controls.
const ANNEX_A = [
  { code: 'ISO27002-ORG', section: 5, count: 37 },
  { code: 'ISO27002-PEOPLE', section: 6, count: 8 },
  { code: 'ISO27002-PHYSICAL', section: 7, count: 14 },
  { code: 'ISO27002-TECH', section: 8, count: 34 },
];

const NOTE = 'NISM lists this by number only, because the text is copyrighted by ISO.';

const standards = [
  {
    code: 'ISO27001-ISMS',
    name: 'ISO/IEC 27001:2022 Clauses 4–10',
    summary: `${CLAUSES.length} clause numbers.`,
    requirements: CLAUSES.map((n) => ({
      id: `ISO-${n}`,
      category: `Clause ${n.split('.')[0]}`,
      section: `Clause ${n}`,
      title: `ISO/IEC 27001:2022 clause ${n}`,
      levels: ['Clause'],
      description: `${NOTE} Read clause ${n} in your own copy of ISO/IEC 27001:2022.`,
      references: `ISO/IEC 27001:2022 clause ${n}`,
    })),
  },
  ...ANNEX_A.map(({ code, section, count }) => ({
    code,
    name: `ISO/IEC 27001:2022 Annex A.${section}`,
    summary: `${count} control numbers.`,
    requirements: Array.from({ length: count }, (_, i) => `${section}.${i + 1}`).map((n) => ({
      id: `A.${n}`,
      category: `Annex A.${section}`,
      section: `Control A.${n}`,
      title: `ISO/IEC 27001:2022 Annex A control A.${n}`,
      levels: ['Annex A control'],
      description: `${NOTE} Read control ${n} in your own copy of ISO/IEC 27002:2022.`,
      references: `ISO/IEC 27001:2022 Annex A.${n}; ISO/IEC 27002:2022 ${n}`,
    })),
  })),
];

const dataset = {
  release: '2022',
  title: 'ISO/IEC 27001:2022 & ISO/IEC 27002:2022 (reference numbers)',
  standards,
};

const outPath = path.join(__dirname, '..', 'data', 'iso', 'iso_2022.json');
fs.writeFileSync(outPath, JSON.stringify(dataset, null, 2) + '\n', 'utf8');
const total = standards.reduce((sum, s) => sum + s.requirements.length, 0);
console.log(`Wrote ${total} ISO reference numbers in ${standards.length} groups to ${outPath}`);
