const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const dataDir = path.join(__dirname, '..', 'data');

function jsonFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.includes(':Zone.Identifier')) return [];
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsonFiles(fullPath);
    return entry.isFile() && entry.name.toLowerCase().endsWith('.json') ? [fullPath] : [];
  });
}

test('all checked-in data JSON files parse successfully', async (t) => {
  const files = jsonFiles(dataDir);
  if (!files.length) throw new Error('Expected catalog JSON files under data/');
  for (const file of files) {
    await t.test(path.relative(dataDir, file), () => {
      JSON.parse(fs.readFileSync(file, 'utf8'));
    });
  }
});
