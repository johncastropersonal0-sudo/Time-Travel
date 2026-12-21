#!/usr/bin/env node
/**
 * node claude-kit/scripts/build-site.mjs --url=https://example.org/time-travel [--out=site-dist] [--no-game]
 *
 * Builds the whole launch folder:  <out>/            the launch page (claude-kit/site/), `%SITE_URL%` filled in
 *                                  <out>/play/       the game (vite build with a relative base, so it works in any sub-folder)
 * Then it checks the result: no developer code, no passcode, no .env, every local link and image on the page exists,
 * the social card is 1200x630. Nothing is uploaded or pushed. `--url` is where the page will live, with no trailing slash;
 * without it the tags that need a full address are left as `%SITE_URL%` and the script says so.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d = '') => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? '').split('=').slice(1).join('=') || d;
const OUT = resolve(arg('out', 'site-dist')), SRC = resolve('claude-kit/site');
const URL_ = arg('url').replace(/\/+$/, ''), problems = [];

if (!existsSync(SRC)) { console.error('claude-kit/site/ is missing'); process.exit(1); }
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });

// 1. the page
cpSync(SRC, OUT, { recursive: true, filter: (p) => !p.endsWith('.DS_Store') });
const TEXT = /\.(html|xml|txt|svg|js|css)$/;
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const f of walk(OUT).filter((p) => TEXT.test(p))) {
  const s = readFileSync(f, 'utf8'); if (!s.includes('%SITE_URL%')) continue;
  writeFileSync(f, s.replaceAll('%SITE_URL%', URL_ || '%SITE_URL%'));
}
if (!URL_) console.warn('WARNING: no --url given, so canonical, og:image and the sitemap keep the placeholder %SITE_URL%. Social cards will not work until it is set.');

// 1a. the live 3D hero: three.js bundled with the hero scene (the page works without it)
execFileSync('node', ['claude-kit/scripts/build-hero.mjs', `--out=${OUT}`], { stdio: 'inherit' });

// 1b. the press kit zip (logo, screenshots, fact sheet): built from press.html's own list, so the page and the zip cannot drift apart
{
  const kit = join(OUT, 'press-kit'); mkdirSync(kit, { recursive: true });
  for (const f of ['favicon.svg', 'img/hero.jpg', 'img/guardian.jpg', 'img/lookout.jpg', 'img/slide-edo.jpg', 'img/slide-meiji.jpg', 'img/slide-modern.jpg', 'img/slide-future.jpg', 'img/og-image.jpg']) cpSync(join(OUT, f), join(kit, f.split('/').pop()));
  cpSync(join(SRC, 'press-fact-sheet.txt'), join(kit, 'fact-sheet.txt'));
  try { execFileSync('zip', ['-qr', join(OUT, 'press-kit.zip'), '.'], { cwd: kit }); } catch { console.warn('WARNING: the zip command is missing, so press-kit.zip was not built.'); }
  rmSync(kit, { recursive: true, force: true });
}

// 2. the game, in /play/ (relative base: every asset path must be built from import.meta.env.BASE_URL)
// The owner's panel (Ctrl+Shift+D) and the ?test hook are in /play/ itself when claude-kit/dev-edition.hash exists: the panel opens only with a passcode, and the
// build carries only salted hashes of it (never the passcode). --no-dev builds the plain game without them.
const HASH = 'claude-kit/dev-edition.hash', DEV = join(OUT, 'dev'), WITH_DEV = !process.argv.includes('--no-dev') && existsSync(HASH);
let hash = '';
if (WITH_DEV) {
  const lines = readFileSync(HASH, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean); hash = lines.join(',');
  if (!lines.length || !lines.every((l) => /^pbkdf2:\d+:[0-9a-f]+:[0-9a-f]{64}$/.test(l))) { console.error(`${HASH} is not a list of pbkdf2 hashes: run  node claude-kit/scripts/make-dev-hash.mjs`); process.exit(1); }
}
if (!process.argv.includes('--no-game')) {
  execFileSync('npx', ['tsc', '--noEmit'], { stdio: 'inherit' });
  execFileSync('npx', ['vite', 'build', '--base=./', `--outDir=${join(OUT, 'play')}`, '--emptyOutDir'], { stdio: 'inherit', env: WITH_DEV ? { ...process.env, VITE_DEV_EDITION: '1', DEV_PASSHASH: hash, VITE_DEV_PASSCODE: '' } : process.env });
}

// 2b. /dev/ stays as a link that leads to /play/ (the old address keeps working)
if (WITH_DEV && !process.argv.includes('--no-game')) { mkdirSync(DEV, { recursive: true }); writeFileSync(join(DEV, 'index.html'), '<!DOCTYPE html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Fushimi Inari</title><meta http-equiv="refresh" content="0;url=../play/"><a href="../play/">Continue to the game</a>'); }

// 3. checks
const page = readFileSync(join(OUT, 'index.html'), 'utf8');
for (const m of page.matchAll(/(?:href|src)="([^"#:?]+)"/g)) { const t = m[1]; if (t.startsWith('//')) continue; if (!existsSync(join(OUT, t.replace(/\/$/, '')))) problems.push(`the page links to ${t}, which is not in the build`); }
if (!existsSync(join(OUT, 'play/index.html')) && !process.argv.includes('--no-game')) problems.push('play/index.html is missing');
if (/https?:\/\/(?!schema\.org|www\.sitemaps\.org|www\.w3\.org)[^"' )]+/.test(page.replace(new RegExp(URL_.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') || '$^', 'g'), ''))) problems.push('the page mentions an outside address (it should make no outside requests)');
if (!/DOCTYPE/i.test(page)) problems.push('index.html is not a full document');
const og = readFileSync(join(OUT, 'img/og-image.jpg')); // JPEG: find the SOF marker for the size
for (let i = 2; i < og.length - 9;) { if (og[i] !== 0xff) { i++; continue; } const mk = og[i + 1], len = og.readUInt16BE(i + 2); if (mk >= 0xc0 && mk <= 0xc3) { const h = og.readUInt16BE(i + 5), w = og.readUInt16BE(i + 7); if (w !== 1200 || h !== 630) problems.push(`og-image.jpg is ${w}x${h}, expected 1200x630`); break; } i += 2 + len; }
if (existsSync(join(OUT, 'play'))) {
  const bad = WITH_DEV ? ['ANTHROPIC_API_KEY', 'VITE_DEV_PASSCODE'] : ['__DEBUG_CAMERA__', '__assistant', 'VITE_DEV_PASSCODE', 'ANTHROPIC_API_KEY', 'DevPanel'];
  for (const f of walk(join(OUT, 'play')).filter((p) => /\.(js|html|css|json|map)$/.test(p))) { const s = readFileSync(f, 'utf8'); for (const b of bad) if (s.includes(b)) problems.push(`${f.replace(OUT, '')} contains "${b}"`); }
  for (const f of walk(OUT)) if (/(^|\/)\.env/.test(f)) problems.push(`${f.replace(OUT, '')} is an environment file`);
  let passcode = (existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '').match(/^VITE_DEV_PASSCODE=(.*)$/m)?.[1]?.trim() ?? '';
  if (/^(".*"|'.*')$/.test(passcode)) passcode = passcode.slice(1, -1);
  // the passcode itself must be nowhere, /dev/ included (it holds only the hash); a 1-3 character passcode cannot be searched for meaningfully
  if (passcode.length > 3) for (const f of walk(OUT).filter((p) => /\.(js|html|css|json)$/.test(p))) if (readFileSync(f, 'utf8').includes(passcode)) problems.push(`${f.replace(OUT, '')} contains the developer passcode`);
  if (WITH_DEV && !process.argv.includes('--no-game') && !walk(join(OUT, 'play')).some((f) => f.endsWith('.js') && readFileSync(f, 'utf8').includes('pbkdf2:'))) problems.push('play/ has no hashed passcode, so its panel could not open');
  if (page.includes('dev/')) problems.push('the launch page links to dev/; it must stay unlisted');

}

const mb = (d) => (walk(d).reduce((n, f) => n + statSync(f).size, 0) / 1048576).toFixed(1);
console.log(`\nbuilt ${OUT}\n  page  ${mb(OUT) && (walk(OUT).filter((f) => !f.includes('/play/') && !f.includes('/dev/')).reduce((n, f) => n + statSync(f).size, 0) / 1048576).toFixed(1)} MB   game ${existsSync(join(OUT, 'play')) ? mb(join(OUT, 'play')) : '-'} MB`);
if (problems.length) { console.error(`\nFAILED with ${problems.length} problem(s):`); for (const p of problems) console.error('  - ' + p); process.exit(1); }
console.log(`PASS: links resolve, social card is 1200x630, no API key or passcode in the build${WITH_DEV ? ' (the game holds the developer panel, but only passcode hashes)' : ''}.`);
