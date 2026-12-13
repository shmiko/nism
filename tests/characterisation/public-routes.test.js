'use strict';

// Golden-master tests for public (unauthenticated) GET routes.
// They pin the current behaviour, bugs included. If a change here is
// intended, re-record with UPDATE_GOLDEN=1 and review the diff.

const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers/server');
const { matchJson, matchText, normalise } = require('./helpers/golden');

const ISM_REL = '2026-09-04';
const ISM_PREV = '2026-06-18';

// Catalogue routers that share the releases / controls / controls/:id / export.csv shape.
// [mount, metadata route, sample id]
const CATALOGUES = [
  ['nist', 'families', 'AC-1'],
  ['e8', 'strategies', 'ASDE-GOV-01'],
  ['fips', 'standards', 'FIPS-140-3-01'],
  ['aescsf', 'domains', 'AESCSF-RISK-01'],
  ['nato', 'standards', 'NATO-4774-01'],
  ['mitre', 'standards', 'T1566'],
  ['irap', 'standards', 'IRAP-GOV-01'],
  ['soc2', 'standards', 'CC1.1'],
  ['cps234', 'standards', 'CPS234-01'],
  ['iso', 'standards', 'ISO-4.1'],
  ['zta', 'standards', 'ZTA-T1'],
  ['asvs', 'standards', 'V6.2.1'],
];

const JSON_ROUTES = [
  // ISM (generic) routes
  '/v1/health',
  '/v1/releases',
  '/v1/taxonomy',
  `/v1/taxonomy?release=${ISM_REL}`,
  '/v1/taxonomy?release=does-not-exist',
  '/v1/controls',
  `/v1/controls?release=${ISM_REL}`,
  `/v1/controls?release=${ISM_REL}&limit=5&offset=10`,
  `/v1/controls?release=${ISM_REL}&q=multi-factor&limit=20`,
  `/v1/controls?release=${ISM_REL}&classification=TS&limit=10`,
  '/v1/controls?release=does-not-exist',
  `/v1/controls/ISM-0123?release=${ISM_REL}`,
  `/v1/controls/ISM-9999?release=${ISM_REL}`,
  `/v1/compare?from=${ISM_PREV}&to=${ISM_REL}`,
  `/v1/compare?from=${ISM_PREV}&to=${ISM_REL}&limit=10&offset=5`,
  '/v1/compare?from=nope&to=nope',
  '/v1/words',
  `/v1/words?release=${ISM_REL}`,
  '/v1/maturity?level=ML1',
  '/v1/maturity?level=ML3',
  '/v1/maturity?level=ML9',
  // DISP and E8 extra routes defined directly in app.js
  '/v1/disp/releases',
  '/v1/disp/requirements',
  '/v1/e8/requirements',
  '/v1/e8/domains',
  // PSPF (different route names)
  '/v1/pspf/releases',
  '/v1/pspf/domains',
  '/v1/pspf/requirements',
  '/v1/pspf/requirements?limit=5&offset=3',
  '/v1/pspf/requirements/GOV-001',
  '/v1/pspf/requirements/NOPE-1',
  '/v1/pspf/compare',
  // Search and catalogues
  '/v1/search',
  '/v1/search?q=password',
  '/v1/search?q=multi-factor%20authentication&limit=10',
  '/v1/search?q=encryption&framework=NIST&limit=15',
  '/v1/search?q=zzzzqqqq',
  '/v1/search/catalogs',
  // Glossary (public, backed by the DB layer: mock here)
  '/v1/glossary/terms',
  '/v1/glossary/terms?category=Identity%20%26%20Access',
  '/v1/glossary/categories',
  '/v1/glossary/frameworks',
  '/v1/glossary/terms/MFA',
  '/v1/glossary/terms/NOPE-TERM',
  '/api/glossary/categories',
  // Mappings list is public
  '/v1/mappings',
  '/v1/mappings?framework=ISM&id=ISM-0123',
  // DB / auth status for a fresh install
  '/v1/db-health',
  '/v1/auth/status',
];

for (const [fw, meta, id] of CATALOGUES) {
  JSON_ROUTES.push(
    `/v1/${fw}/releases`,
    `/v1/${fw}/${meta}`,
    `/v1/${fw}/controls`,
    `/v1/${fw}/controls?limit=5&offset=2`,
    `/v1/${fw}/controls?q=access&limit=10`,
    `/v1/${fw}/controls?release=does-not-exist`,
    `/v1/${fw}/controls/${encodeURIComponent(id)}`,
    `/v1/${fw}/controls/NOPE-0000`,
    // Added before the shared framework module: the list cap, the 'latest' alias and a lower-case id.
    `/v1/${fw}/controls?limit=100000`,
    `/v1/${fw}/controls?release=latest&limit=3`,
    `/v1/${fw}/controls/${encodeURIComponent(id.toLowerCase())}`,
  );
}

const CSV_ROUTES = [
  '/v1/export.csv',
  `/v1/export.csv?release=${ISM_REL}`,
  `/v1/export.csv?release=${ISM_REL}&q=multi-factor`,
  `/v1/export.csv?mode=compare&from=${ISM_PREV}&to=${ISM_REL}`,
  '/v1/pspf/export.csv',
  '/v1/glossary/export.csv',
  ...CATALOGUES.map(([fw]) => `/v1/${fw}/export.csv`),
  ...CATALOGUES.map(([fw]) => `/v1/${fw}/export.csv?q=access&limit=3&offset=2`),
  ...CATALOGUES.map(([fw]) => `/v1/${fw}/export.csv?release=does-not-exist`),
];

// Non-JSON UI routes: pin status, content type and a digest of the body.
const UI_ROUTES = ['/', '/ui', '/ui-classic', '/drone', '/api', '/security/tls', '/security/asvs', '/oscal/', '/ui-assets/frameworks.js'];

function slug(url) {
  return url.replace(/^\//, '').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/_+$/, '');
}

async function capture(baseUrl, url) {
  const res = await fetch(baseUrl + url, { redirect: 'manual' });
  const text = await res.text();
  return {
    status: res.status,
    contentType: res.headers.get('content-type'),
    contentDisposition: res.headers.get('content-disposition'),
    location: res.headers.get('location'),
    text,
  };
}

test('public GET routes (in-memory mock DB)', { timeout: 600_000 }, async (t) => {
  const app = await startApp({ db: 'mock' });
  t.after(() => app.stop());

  await t.test('JSON routes', async (t) => {
    for (const url of JSON_ROUTES) {
      await t.test(url, async () => {
        const r = await capture(app.baseUrl, url);
        let body;
        try { body = JSON.parse(r.text); } catch (_) { body = { __nonJsonBody: r.text }; }
        matchJson(`public/${slug(url)}`, { status: r.status, contentType: r.contentType, body });
      });
    }
  });

  await t.test('CSV exports', async (t) => {
    for (const url of CSV_ROUTES) {
      await t.test(url, async () => {
        const r = await capture(app.baseUrl, url);
        matchJson(`public-csv/${slug(url)}.meta`, { status: r.status, contentType: r.contentType, contentDisposition: r.contentDisposition });
        matchText(`public-csv/${slug(url)}`, r.text, 'csv');
      });
    }
  });

  await t.test('UI routes', async (t) => {
    for (const url of UI_ROUTES) {
      await t.test(url, async () => {
        const r = await capture(app.baseUrl, url);
        matchJson(`public-ui/${slug(url) || 'root'}`, {
          status: r.status,
          contentType: r.contentType,
          location: r.location,
          bodySha256: require('node:crypto').createHash('sha256').update(r.text).digest('hex'),
          bytes: Buffer.byteLength(r.text),
        });
      });
    }
  });

  await t.test('every API route is also served under /nism with an identical body', async () => {
    const sample = ['/v1/releases', '/v1/nist/controls?limit=3', '/v1/search?q=password', '/v1/glossary/categories', '/v1/pspf/export.csv'];
    for (const url of sample) {
      const a = await capture(app.baseUrl, url);
      const b = await capture(app.baseUrl, `/nism${url}`);
      assert.equal(b.status, a.status, url);
      assert.deepEqual(normalise(b.text), normalise(a.text), url);
    }
  });

  await t.test('no SQL fell through the mock', () => {
    assert.deepEqual(app.unhandledMockSql(), []);
  });
});
