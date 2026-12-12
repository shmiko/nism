const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const oscalDir = path.join(rootDir, 'oscal-viewer');
const prebuiltIndex = path.join(rootDir, 'public', 'oscal', 'index.html');
const tscBin = path.join(oscalDir, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
const viteBin = path.join(oscalDir, 'node_modules', '.bin', process.platform === 'win32' ? 'vite.cmd' : 'vite');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function runNpm(args) {
  execFileSync(npmCmd, args, { cwd: rootDir, stdio: 'inherit' });
}

function getLatestMtime(dirPath) {
  let latest = 0;
  if (!fs.existsSync(dirPath)) return 0;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
    const fullPath = path.join(dirPath, entry.name);
    try {
      if (entry.isDirectory()) {
        const subLatest = getLatestMtime(fullPath);
        if (subLatest > latest) latest = subLatest;
      } else {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs > latest) latest = stat.mtimeMs;
      }
    } catch {
      // ignore unreadable files
    }
  }
  return latest;
}

if (!fs.existsSync(oscalDir)) {
  if (fs.existsSync(prebuiltIndex)) {
    console.log('[buildOscal] oscal-viewer source directory not found; using pre-built public/oscal bundle.');
    process.exit(0);
  }
  console.error('[buildOscal] Missing oscal-viewer source directory and public/oscal/index.html.');
  process.exit(1);
}

const forceBuild = process.env.FORCE_OSCAL_BUILD === '1' || process.env.FORCE_BUILD === '1' || process.argv.includes('--force');
const prebuiltExists = fs.existsSync(prebuiltIndex);
let prebuiltMtime = 0;
if (prebuiltExists) {
  try {
    prebuiltMtime = fs.statSync(prebuiltIndex).mtimeMs;
  } catch {
    prebuiltMtime = 0;
  }
}

// Check latest source modification in oscal-viewer/src and config files
const srcLatestMtime = Math.max(
  getLatestMtime(path.join(oscalDir, 'src')),
  getLatestMtime(path.join(oscalDir, 'public')),
  fs.existsSync(path.join(oscalDir, 'package.json')) ? fs.statSync(path.join(oscalDir, 'package.json')).mtimeMs : 0,
  fs.existsSync(path.join(oscalDir, 'vite.config.ts')) ? fs.statSync(path.join(oscalDir, 'vite.config.ts')).mtimeMs : 0
);

const needsBuild = !prebuiltExists || forceBuild || (srcLatestMtime > prebuiltMtime);

if (!needsBuild) {
  console.log('[buildOscal] public/oscal bundle is up to date.');
  process.exit(0);
}

console.log('[buildOscal] Compiling OSCAL Viewer into public/oscal...');

function tryBuild() {
  if (!fs.existsSync(tscBin) || !fs.existsSync(viteBin)) {
    console.log('[buildOscal] Installing oscal-viewer build dependencies...');
    const hasLock = fs.existsSync(path.join(oscalDir, 'package-lock.json'));
    runNpm([
      '--prefix',
      'oscal-viewer',
      hasLock ? 'ci' : 'install',
      '--include=dev',
      '--no-audit',
      '--no-fund',
    ]);
  }
  runNpm(['--prefix', 'oscal-viewer', 'run', 'build']);
  console.log('[buildOscal] OSCAL Viewer build succeeded.');
}

try {
  tryBuild();
  process.exit(0);
} catch (err) {
  if (prebuiltExists) {
    console.warn('[buildOscal] WARNING: Failed to compile oscal-viewer (' + err.message + '). Falling back to existing public/oscal bundle.');
    process.exit(0);
  }
  console.error('[buildOscal] Build failed and no pre-built bundle exists in public/oscal:', err);
  process.exit(1);
}
