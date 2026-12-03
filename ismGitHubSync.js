const https = require('https');
const fs = require('fs');
const path = require('path');

const GITHUB_REPO = 'AustralianCyberSecurityCentre/ism-oscal';
const RAW_BASE = 'https://raw.githubusercontent.com/' + GITHUB_REPO;
const DATA_DIR = path.join(__dirname, 'data');

const CANDIDATE_PATHS = [
  'ISM_catalog.json',
  'ism_catalog.json',
  'catalogs/ISM_catalog.json',
  'dist/ISM_catalog.json',
];

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const opts = {
      headers: {
        'User-Agent': 'Calmapit-ISM-GRC-App',
        'Accept': 'application/vnd.github.v3+json',
      },
    };
    https.get(url, opts, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchJson(res.headers.location).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
        return reject(new Error('GitHub HTTP ' + res.statusCode));
      }
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const opts = { headers: { 'User-Agent': 'Calmapit-ISM-GRC-App' } };
    https.get(url, opts, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return downloadFile(res.headers.location, destPath).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
        return reject(new Error('Download HTTP ' + res.statusCode));
      }
      const stream = fs.createWriteStream(destPath);
      res.pipe(stream);
      stream.on('finish', () => stream.close(resolve));
    }).on('error', (err) => {
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

async function tryDownloadFromRef(refName, destPath) {
  for (const relPath of CANDIDATE_PATHS) {
    const rawUrl = RAW_BASE + '/' + encodeURIComponent(refName) + '/' + relPath;
    try {
      await downloadFile(rawUrl, destPath);
      return { success: true, pathFound: relPath };
    } catch (e) {
      // try next path
    }
  }
  return { success: false };
}

async function syncFromGitHub(options) {
  const opts = options || {};
  const specificRef = String(opts.ref || opts.branch || opts.tag || '').trim();
  const maxReleases = Math.max(1, Math.min(30, parseInt(opts.max || '10', 10)));

  let targets = [];

  if (specificRef) {
    targets = [specificRef];
  } else {
    const [bRes, tRes] = await Promise.all([
      fetchJson('https://api.github.com/repos/' + GITHUB_REPO + '/branches?per_page=100').catch(() => []),
      fetchJson('https://api.github.com/repos/' + GITHUB_REPO + '/tags?per_page=100').catch(() => []),
    ]);

    const refSet = new Set();
    const isRel = (n) => /v?\d{4}[-_.]\d{1,2}/i.test(n);
    for (const b of (bRes || [])) { if (isRel(b.name)) refSet.add(b.name); }
    for (const t of (tRes || [])) { if (isRel(t.name)) refSet.add(t.name); }
    targets = Array.from(refSet).sort((a, b) => b.localeCompare(a)).slice(0, maxReleases);
  }

  const existing = new Set(fs.readdirSync(DATA_DIR).filter((f) => f.toLowerCase().endsWith('.json')));
  const downloaded = [];
  const report = [];

  for (const refName of targets) {
    const cleanRef = refName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const targetFilename = 'ISM_catalog_' + cleanRef + '.json';

    const has = Array.from(existing).some((f) =>
      f.toLowerCase() === targetFilename.toLowerCase() || f.toLowerCase().includes(cleanRef.toLowerCase())
    );

    if (has && !opts.force) {
      report.push({ ref: refName, status: 'already_exists', filename: targetFilename });
      continue;
    }

    const dest = path.join(DATA_DIR, targetFilename);
    const res = await tryDownloadFromRef(refName, dest);
    if (res.success) {
      downloaded.push(targetFilename);
      report.push({ ref: refName, status: 'downloaded', filename: targetFilename, path: res.pathFound });
    } else {
      report.push({ ref: refName, status: 'file_not_found_in_branch' });
    }
  }

  return {
    checked: targets.length,
    newReleasesDownloaded: downloaded,
    totalDownloaded: downloaded.length,
    details: report,
  };
}

module.exports = { syncFromGitHub };