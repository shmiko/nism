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

if (!fs.existsSync(oscalDir)) {
  if (fs.existsSync(prebuiltIndex)) {
    console.log('[buildOscal] Using pre-built OSCAL Viewer bundle in public/oscal.');
    process.exit(0);
  }
  console.error('[buildOscal] Missing oscal-viewer source directory and public/oscal/index.html.');
  process.exit(1);
}

if (fs.existsSync(tscBin) && fs.existsSync(viteBin)) {
  runNpm(['--prefix', 'oscal-viewer', 'run', 'build']);
  process.exit(0);
}

if (fs.existsSync(prebuiltIndex)) {
  console.log('[buildOscal] oscal-viewer devDependencies are not installed; using pre-built public/oscal bundle.');
  process.exit(0);
}

console.log('[buildOscal] Installing oscal-viewer build dependencies and building public/oscal...');
const hasLock = fs.existsSync(path.join(oscalDir, 'package-lock.json'));
runNpm([
  '--prefix',
  'oscal-viewer',
  hasLock ? 'ci' : 'install',
  '--include=dev',
  '--no-audit',
  '--no-fund',
]);
runNpm(['--prefix', 'oscal-viewer', 'run', 'build']);
