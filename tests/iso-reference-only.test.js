// ISO's text is copyrighted, so the ISO catalogue holds reference numbers and nothing else.
const test = require('node:test');
const assert = require('node:assert');
const { loadFrameworkStore } = require('../frameworks');

test('the ISO catalogue lists reference numbers only', () => {
  const { controls } = loadFrameworkStore('iso').getRelease();
  assert.strictEqual(controls.length, 118);
  for (const c of controls) {
    const n = c.id.replace(/^(ISO-|A\.)/, '');
    const clause = c.id.startsWith('ISO-');
    assert.strictEqual(c.title, clause ? `ISO/IEC 27001:2022 clause ${n}` : `ISO/IEC 27001:2022 Annex A control A.${n}`);
    assert.strictEqual(
      c.description,
      'NISM lists this by number only, because the text is copyrighted by ISO. ' +
        (clause ? `Read clause ${n} in your own copy of ISO/IEC 27001:2022.` : `Read control ${n} in your own copy of ISO/IEC 27002:2022.`)
    );
    assert.strictEqual(c.guidance, null);
  }
});
