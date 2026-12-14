// Runs before every `ng build` (via "prebuild" in package.json).
// Reads public/version.json, increments the version number, and writes it back.
// The Angular app reads /version.json at runtime; if it differs from the loaded
// version the app triggers a hard reload so users always get the latest build.

const fs = require('fs');
const path = require('path');

const versionFile = path.join(__dirname, '..', 'public', 'version.json');

let version = 1;
try {
  if (fs.existsSync(versionFile)) {
    const data = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
    version = (Number(data.version) || 0) + 1;
  }
} catch {
  // keep version = 1 if file is missing or corrupt
}

const payload = JSON.stringify({ version, buildTime: new Date().toISOString() }, null, 2);
fs.writeFileSync(versionFile, payload + '\n', 'utf8');
console.log(`[version] bumped to ${version} (${new Date().toISOString()})`);
