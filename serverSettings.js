const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * Server settings that must be changeable without a code change.
 *
 * On the cPanel/LiteSpeed host, variables set in "Setup Node.js App" do not reach
 * the app, so every setting here is read from, in order:
 *   1. the environment variable of the same name, where the host passes one;
 *   2. a JSON file outside the repository: $NISM_SETTINGS if set, otherwise
 *      ~/.nism/settings.json (next to dbConfig.json), e.g. {"OSCAL_PROXY_AUTH": "off"}.
 * The file is read once, at start-up: restart the app after changing it.
 */
function settingsPath() {
  const fromEnv = String(process.env.NISM_SETTINGS || '').trim();
  return fromEnv ? path.resolve(fromEnv) : path.join(os.homedir(), '.nism', 'settings.json');
}

let cached = null;

function loadFile() {
  if (cached) return cached;
  const file = settingsPath();
  cached = {};
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) cached = parsed;
      else console.warn(`[settings] ${file} must hold a JSON object; ignoring it.`);
    }
  } catch (err) {
    console.warn(`[settings] Could not read ${file}: ${err.message}; ignoring it.`);
  }
  return cached;
}

/** The setting's value as a string, or '' when neither the environment nor the file sets it. */
function getSetting(name) {
  const env = process.env[name];
  if (env !== undefined && env !== '') return String(env);
  const value = loadFile()[name];
  return value === undefined || value === null ? '' : String(value);
}

function isOn(name) {
  return ['on', '1', 'true', 'yes'].includes(getSetting(name).trim().toLowerCase());
}

function isOff(name) {
  return ['off', '0', 'false', 'no'].includes(getSetting(name).trim().toLowerCase());
}

/** Tests only: forget the cached file so the next read loads it again. */
function resetSettingsCache() {
  cached = null;
}

module.exports = { getSetting, isOn, isOff, settingsPath, resetSettingsCache };
