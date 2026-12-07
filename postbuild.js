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

// ---------------------------------------------------------------------------
// Pre-rendered home page. Angular writes the pre-rendered "/" to index.html and the plain
// app shell (used by every other page) to index.csr.html. Cloudflare's catch-all rule
// serves index.html for every path, so swap them: the shell becomes index.html and the
// pre-rendered home page becomes home.html, served only for "/".
// ---------------------------------------------------------------------------
{
  const idx = path.join(browserDir, 'index.html');
  const csr = path.join(browserDir, 'index.csr.html');
  const home = path.join(browserDir, 'home.html');
  if (fs.existsSync(csr) && fs.existsSync(idx) && !fs.existsSync(home)) {
    fs.renameSync(idx, home);
    fs.renameSync(csr, idx);
    console.log('✓ Pre-rendered home page saved as home.html; index.html is the app shell');
  }
  if (fs.existsSync(home)) {
    fs.writeFileSync(
      path.join(browserDir, '_redirects'),
      '/ /home 200\n/* /index.html 200\n',
    );
    console.log('✓ _redirects: "/" -> home.html (pre-rendered), everything else -> index.html');
  }
}

// ---------------------------------------------------------------------------
// Home page ("/", pre-rendered): start the app's JavaScript only after the page has
// painted and finished loading (or after 3s), so the ~600 KB of app scripts don't hold
// up the first view. Clicks made before that are replayed by withEventReplay().
// Other pages (index.html) are left as they are.
// ---------------------------------------------------------------------------
{
  const homePath = path.join(browserDir, 'home.html');
  const marker = 'data-cz-deferred-bootstrap';
  if (fs.existsSync(homePath)) {
    let html = fs.readFileSync(homePath, 'utf8');
    if (!html.includes(marker)) {
      const attr = (tag, name) => {
        const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'));
        return m ? m[2] : null;
      };
      const preloads = [];
      html = html.replace(/<link\b[^>]*>/gi, (tag) => {
        if ((attr(tag, 'rel') || '').toLowerCase() !== 'modulepreload') return tag;
        preloads.push(attr(tag, 'href'));
        return '';
      });
      let polyfills = null;
      let main = null;
      html = html.replace(/<script\b[^>]*\bsrc=["'][^"']*["'][^>]*>\s*<\/script\s*>/gi, (tag) => {
        const file = path.posix.basename(attr(tag, 'src') || '');
        if (/^polyfills-[^/]+\.js$/i.test(file)) { polyfills = file; return ''; }
        if (/^main-[^/]+\.js$/i.test(file)) { main = file; return '%%CZ_BOOT%%'; }
        return tag;
      });
      if (!polyfills || !main || !html.includes('%%CZ_BOOT%%')) {
        throw new Error('home.html: could not find the polyfills/main scripts to defer');
      }
      const boot = `<script type="module" ${marker}>
(function () {
  var started = false;
  var preloads = ${JSON.stringify(preloads)};
  function go() {
    if (started) return; started = true;
    preloads.forEach(function (h) {
      var l = document.createElement('link'); l.rel = 'modulepreload'; l.href = h.charAt(0) === '/' ? h : '/' + h;
      document.head.appendChild(l);
    });
    import('/${polyfills}').then(function () { return import('/${main}'); });
  }
  if (document.documentElement.classList.contains('auth-boot')) { go(); return; }
  var later = function () { requestAnimationFrame(function () { setTimeout(go, 0); }); };
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
  setTimeout(go, 3000);
})();
</script>`;
      html = html.replace('%%CZ_BOOT%%', boot);
      fs.writeFileSync(homePath, html);
    }
    // Preload the Latin file of the web fonts that are otherwise discovered late, so text is
    // drawn in its final font from the start (a late font swap shifted the page = CLS).
    {
      let page = fs.readFileSync(homePath, 'utf8');
      if (!page.includes('data-cz-font-preload')) {
        const families = ['Plus Jakarta Sans'];
        const links = [];
        for (const m of page.matchAll(/@font-face\s*\{[^}]*\}/g)) {
          const block = m[0];
          const fam = (block.match(/font-family:\s*['"]?([^;'"]+)/) || [])[1];
          if (!fam || !families.includes(fam.trim())) continue;
          if (!/unicode-range:\s*U\+0000-00FF/i.test(block)) continue;
          const url = (block.match(/url\(([^)]+\.woff2)\)/) || [])[1];
          if (url && !links.includes(url)) links.push(url.replace(/['"]/g, ''));
        }
        if (links.length) {
          const tags = links
            .map((u) => `<link rel="preload" as="font" type="font/woff2" href="${u}" crossorigin data-cz-font-preload>`)
            .join('');
          page = page.replace('</title>', '</title>' + tags);
          fs.writeFileSync(homePath, page);
        }
        console.log(`✓ Home page: preloaded ${links.length} web font file(s)`);
      }
    }
    // Game pictures lower down the home page: in the saved HTML they all started downloading
    // together (~1.4 MB) before the first screen was finished, which PageSpeed counts against LCP.
    // Drop src from the lazy ones inside <app-games-landing>; Angular puts [src] back when the app starts.
    {
      let page = fs.readFileSync(homePath, 'utf8');
      const start = page.indexOf('<app-games-landing');
      const end = start === -1 ? -1 : page.indexOf('</app-games-landing>', start);
      if (end !== -1 && !page.includes('data-cz-lazy-games')) {
        let n = 0;
        const part = page.slice(start, end).replace(/<img\b[^>]*>/g, (tag) => {
          if (!/\sloading="lazy"/.test(tag) || !/\ssrc="/.test(tag)) return tag;
          n++;
          return tag.replace(/\ssrc="[^"]*"/, '');
        });
        page = page.slice(0, start) + part + page.slice(end);
        page = page.replace('</head>', '<style data-cz-lazy-games>app-games-landing img:not([src]){visibility:hidden}</style></head>');
        fs.writeFileSync(homePath, page);
        console.log(`✓ Home page: ${n} lower game pictures load when the app starts`);
      }
    }
    console.log('✓ Home page: app scripts start after the page has loaded');
  }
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

const remoteRe = /https?:\/\/([a-z0-9.-]+\.[a-z]{2,})\/([^"'`()\s?#]+?)\.(png|jpe?g)(?=[?#"'`)\s\\&]|$)/gi;
const localRe = /(["'`(]\s*)((?:\.?\/)?[A-Za-z0-9_\-./ %]+?)\.(png|jpe?g)(?=["'`)?#])/gi;

let remoteCount = 0;
let localCount = 0;
const touched = [];

for (const file of walk(browserDir)) {
  if (!/\.(js|mjs|html|css|json|webmanifest)$/i.test(file)) continue;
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

// List outside image links that are still .png/.jpg, so new ones from a pull are easy to spot.
const leftover = new Set();
for (const file of walk(browserDir)) {
  if (!/\.(js|mjs|html|css|json|webmanifest)$/i.test(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}\/[^"'`()\s?#]+?\.(?:png|jpe?g)(?=[?#"'`)\s\\]|$)/gi)) leftover.add(m[0]);
}
if (leftover.size) {
  console.log(`i ${leftover.size} outside .png/.jpg links have no local .webp copy yet:`);
  [...leftover].sort().forEach((u) => console.log('   ' + u));
}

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
  const escapedDir = relDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${escapedDir}/[^\\s"'\\x60]{0,256}\\.(?:png|jpe?g)(?=[?#"'\\x60\\s)]|$)`, 'i');
  return re.test(corpus);
}

function pathIsReferenced(rel) {
  return [rel, encodeURI(rel)].some((value) => {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|["'\\x60(])(?:\\./|/)?${escaped}(?=[?#"'\\x60)]|$)`);
    return re.test(corpus);
  });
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
  // Look for the file's path (folder + name), so a same-named file in another folder
  // (e.g. two different frame.png) doesn't keep this one alive.
  if (pathIsReferenced(rel)) continue;
  if (folderBuiltAtRuntime(relDir)) { keptDynamic.add(relDir); continue; }

  freed += fs.statSync(file).size;
  fs.unlinkSync(file);
  removed++;
}
console.log(`✓ Removed ${removed} unused .png/.jpg copies (${(freed / 1048576).toFixed(1)} MB)` +
  (keptDynamic.size ? `; kept folders used at runtime: ${[...keptDynamic].join(', ')}` : ''));
