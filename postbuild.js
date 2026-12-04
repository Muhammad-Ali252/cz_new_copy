// Casinoze postbuild: point image URLs at the smaller .webp copies.
// Run after the build:  ng build && node postbuild.js
//
// 1) https://<host>/<path>.png|jpg|jpeg  ->  /remote/<host>/<path>.webp
//    (only when public/remote/<host>/<path>.webp exists in the build)
// 2) local  <path>.png|jpg|jpeg  ->  <path>.webp
//    (only when that .webp sits next to the original in the build)
// Nothing is changed when a .webp copy does not exist, so no image can go missing.

const fs = require('node:fs');
const path = require('node:path');

const browserDir = path.join(__dirname, 'dist', 'social-casino', 'browser');
if (!fs.existsSync(browserDir)) {
  throw new Error(`Missing build output: ${browserDir}`);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

function existsInBuild(rel) {
  const clean = safeDecode(rel.replace(/^\/+/, ''));
  if (!clean || clean.includes('..')) return false;
  return fs.existsSync(path.join(browserDir, clean));
}

const remoteRe = /https?:\/\/([a-z0-9.-]+\.[a-z]{2,})\/([^"'`()\s?#]+?)\.(png|jpe?g)(?=[?#"'`)\s\\]|$)/gi;
const localRe = /(["'`(]\s*)((?:\.?\/)?[A-Za-z0-9_\-./ %]+?)\.(png|jpe?g)(?=["'`)?#])/gi;

let remoteCount = 0;
let localCount = 0;
const touched = [];

for (const file of walk(browserDir)) {
  if (!/\.(js|mjs|html|css)$/i.test(file)) continue;
  const original = fs.readFileSync(file, 'utf8');

  let text = original.replace(remoteRe, (match, host, p) => {
    const rel = `remote/${host.toLowerCase()}/${p}.webp`;
    if (!existsInBuild(rel)) return match;
    remoteCount++;
    return `/${rel}`;
  });

  text = text.replace(localRe, (match, lead, p) => {
    if (/^\/\//.test(p)) return match;
    const rel = p.replace(/^\.\//, '');
    if (!existsInBuild(`${rel}.webp`)) return match;
    // Same name as both .png and .jpg: unclear which one the .webp came from, so leave it.
    if (existsInBuild(`${rel}.png`) && (existsInBuild(`${rel}.jpg`) || existsInBuild(`${rel}.jpeg`))) return match;
    localCount++;
    return `${lead}${p}.webp`;
  });

  if (text !== original) {
    fs.writeFileSync(file, text);
    touched.push(path.relative(browserDir, file));
  }
}

console.log(`✓ Images switched to .webp: ${remoteCount} remote URLs, ${localCount} local paths`);
console.log(touched.length ? `Updated: ${touched.length} files` : 'Updated: none');

// ---------------------------------------------------------------------------
// Drop the old .png/.jpg copies from the build when nothing points at them any more.
// Only a file that has a .webp twin is ever removed, and it stays when:
//  - its file name still appears anywhere in the built code, or
//  - its folder is used to build file names at runtime (e.g. `/DeckCards/${x}.png`).
// The originals in /public are never touched.
// ---------------------------------------------------------------------------
const textFiles = walk(browserDir).filter((f) => /\.(js|mjs|html|css|json|webmanifest|txt)$/i.test(f));
const corpus = textFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

function folderBuiltAtRuntime(relDir) {
  if (!relDir) return false;
  const re = new RegExp(relDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/(\\$\\{|["\'`]\\s*\\+)');
  return re.test(corpus);
}

let removed = 0;
let freed = 0;
const keptDynamic = new Set();
for (const file of walk(browserDir)) {
  const ext = path.extname(file).toLowerCase();
  if (!['.png', '.jpg', '.jpeg'].includes(ext)) continue;
  const twin = file.slice(0, -ext.length) + '.webp';
  if (!fs.existsSync(twin)) continue;

  const rel = path.relative(browserDir, file).split(path.sep).join('/');
  const relDir = path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);
  const name = path.posix.basename(rel);
  const encoded = encodeURI(name);
  if (corpus.includes(name) || corpus.includes(encoded)) continue;
  if (folderBuiltAtRuntime(relDir)) { keptDynamic.add(relDir); continue; }

  freed += fs.statSync(file).size;
  fs.unlinkSync(file);
  removed++;
}
console.log(`✓ Removed ${removed} unused .png/.jpg copies (${(freed / 1048576).toFixed(1)} MB)` +
  (keptDynamic.size ? `; kept folders used at runtime: ${[...keptDynamic].join(', ')}` : ''));
