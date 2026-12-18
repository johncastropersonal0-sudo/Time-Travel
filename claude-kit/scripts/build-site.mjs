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

// 2. the game, in /play/ (relative base: every asset path must be built from import.meta.env.BASE_URL)
if (!process.argv.includes('--no-game')) {
  execFileSync('npx', ['tsc', '--noEmit'], { stdio: 'inherit' });
  execFileSync('npx', ['vite', 'build', '--base=./', `--outDir=${join(OUT, 'play')}`, '--emptyOutDir'], { stdio: 'inherit' });
}

// 3. checks
const page = readFileSync(join(OUT, 'index.html'), 'utf8');
for (const m of page.matchAll(/(?:href|src)="([^"#:?]+)"/g)) { const t = m[1]; if (t.startsWith('//')) continue; if (!existsSync(join(OUT, t.replace(/\/$/, '')))) problems.push(`the page links to ${t}, which is not in the build`); }
if (!existsSync(join(OUT, 'play/index.html')) && !process.argv.includes('--no-game')) problems.push('play/index.html is missing');
if (/https?:\/\/(?!schema\.org|www\.sitemaps\.org|www\.w3\.org)[^"' )]+/.test(page.replace(new RegExp(URL_.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') || '$^', 'g'), ''))) problems.push('the page mentions an outside address (it should make no outside requests)');
if (!/DOCTYPE/i.test(page)) problems.push('index.html is not a full document');
const og = readFileSync(join(OUT, 'img/og-image.jpg')); // JPEG: find the SOF marker for the size
for (let i = 2; i < og.length - 9;) { if (og[i] !== 0xff) { i++; continue; } const mk = og[i + 1], len = og.readUInt16BE(i + 2); if (mk >= 0xc0 && mk <= 0xc3) { const h = og.readUInt16BE(i + 5), w = og.readUInt16BE(i + 7); if (w !== 1200 || h !== 630) problems.push(`og-image.jpg is ${w}x${h}, expected 1200x630`); break; } i += 2 + len; }
if (existsSync(join(OUT, 'play'))) {
  const bad = ['__DEBUG_CAMERA__', '__assistant', 'VITE_DEV_PASSCODE', 'ANTHROPIC_API_KEY', 'DevPanel'];
  for (const f of walk(join(OUT, 'play')).filter((p) => /\.(js|html|css|json|map)$/.test(p))) { const s = readFileSync(f, 'utf8'); for (const b of bad) if (s.includes(b)) problems.push(`${f.replace(OUT, '')} contains "${b}"`); }
  for (const f of walk(OUT)) if (/(^|\/)\.env/.test(f)) problems.push(`${f.replace(OUT, '')} is an environment file`);
  const passcode = (existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '').match(/VITE_DEV_PASSCODE=(.+)/)?.[1]?.trim();
  if (passcode && passcode.length > 3) for (const f of walk(OUT).filter((p) => /\.(js|html|css|json)$/.test(p))) if (readFileSync(f, 'utf8').includes(passcode)) problems.push(`${f.replace(OUT, '')} contains the developer passcode`);
}

const mb = (d) => (walk(d).reduce((n, f) => n + statSync(f).size, 0) / 1048576).toFixed(1);
console.log(`\nbuilt ${OUT}\n  page  ${mb(OUT) && (walk(OUT).filter((f) => !f.includes('/play/')).reduce((n, f) => n + statSync(f).size, 0) / 1048576).toFixed(1)} MB   game ${existsSync(join(OUT, 'play')) ? mb(join(OUT, 'play')) : '-'} MB`);
if (problems.length) { console.error(`\nFAILED with ${problems.length} problem(s):`); for (const p of problems) console.error('  - ' + p); process.exit(1); }
console.log('PASS: links resolve, social card is 1200x630, no developer code or passcode in the build.');
