/**
 * One CSV cell, quoted. A cell whose text starts with = + - @ tab or carriage
 * return is prefixed with an apostrophe, so a spreadsheet opening the export
 * shows it as text instead of running it as a formula (CSV/formula injection,
 * OWASP ASVS 5.0 V1.2.10). Glossary terms and SOA notes are user-written, so
 * any export can carry such a cell.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

function csvEscape(val) {
  if (val === null || val === undefined) return '""';
  let text = String(val);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return '"' + text.replace(/\r?\n/g, ' ').replace(/"/g, '""') + '"';
}

module.exports = { csvEscape };
