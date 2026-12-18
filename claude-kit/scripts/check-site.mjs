#!/usr/bin/env node
/**
 * node claude-kit/scripts/check-site.mjs [--dir=claude-kit/site] [--play]
 *
 * Serves a folder on 127.0.0.1 (a tiny static server, so nothing is installed or left running), opens it in Chromium at desktop,
 * tablet and phone width, and FAILS on: console errors, page errors, any request that leaves 127.0.0.1, a broken image, sideways
 * scrolling, an English/Japanese toggle that does not switch every pair, or an empty <title>. Saves screenshots to
 * claude-kit/site-check/. With --play it also opens /play/ in the folder (use it on site-dist) and checks the game starts
 * under a sub-folder: no 404 for a texture or model, window.__READY__ is not available in a production build, so it waits for
 * the loading screen to go away.
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { arg, flag } from '../../scripts/browser.mjs';

const DIR = resolve(arg('dir', 'claude-kit/site')), SHOTS = resolve('claude-kit/site-check'); mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.bin': 'application/octet-stream', '.hdr': 'application/octet-stream', '.xml': 'application/xml', '.txt': 'text/plain', '.webp': 'image/webp' };
const server = createServer((req, res) => {
  let p = decodeURIComponent((req.url ?? '/').split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = join(DIR, p);
  if (!f.startsWith(DIR) || !existsSync(f) || !statSync(f).isFile()) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('content-type', TYPES[extname(f)] ?? 'application/octet-stream'); createReadStream(f).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;

let chromium; try { ({ chromium } = await import('playwright')); } catch { console.error('Playwright is not installed (npm i -D playwright && npx playwright install chromium)'); server.close(); process.exit(2); }
const browser = await chromium.launch(), problems = [];
const watch = (page, tag) => {
  page.on('pageerror', (e) => problems.push(`${tag}: PAGE ERROR ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${tag}: CONSOLE ${m.text().slice(0, 200)}`); });
  page.on('requestfailed', (r) => problems.push(`${tag}: REQUEST FAILED ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${tag}: ${r.status()} ${r.url().replace(origin, '')}`); });
  page.on('request', (r) => { if (!r.url().startsWith(origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) problems.push(`${tag}: OUTSIDE REQUEST ${r.url()}`); });
};

for (const [name, w, h] of [['desktop', 1440, 900], ['tablet', 820, 1100], ['phone', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } }); watch(page, name);
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
  if (!(await page.title()).trim()) problems.push(`${name}: empty title`);
  await page.evaluate(() => document.querySelectorAll('.rv').forEach((e) => e.classList.add('in')));
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src')));
  for (const b of broken) problems.push(`${name}: broken image ${b}`);
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) problems.push(`${name}: scrolls sideways`);
  await page.screenshot({ path: `${SHOTS}/${name}-top.png` });
  await page.screenshot({ path: `${SHOTS}/${name}-full.png`, fullPage: true });
  if (name === 'desktop') {
    // every pair must flip: in each language exactly one of en/ja is shown for each element that has both
    for (const l of ['ja', 'en']) {
      await page.click('#lang');
      const r = await page.evaluate(() => { const L = document.documentElement.dataset.lang; const bad = []; document.querySelectorAll('body [lang=en]').forEach((e) => { const sib = e.parentElement.querySelector(':scope > [lang=ja]'); if (sib) { const a = getComputedStyle(e).display !== 'none', b = getComputedStyle(sib).display !== 'none'; if (a === b) bad.push(e.textContent.slice(0, 30)); } }); return { L, bad }; });
      if (r.bad.length) problems.push(`language toggle: both or neither shown for: ${r.bad.slice(0, 3).join(' | ')}`);
      if (r.L !== (l === 'ja' ? 'ja' : 'en') && r.L !== l) problems.push(`language toggle: data-lang is ${r.L}`);
      await page.screenshot({ path: `${SHOTS}/desktop-top-${r.L}.png` });
    }
    const link = await page.getAttribute('[data-play-link]', 'href'); if (!link) problems.push('no play link');
  }
  await page.close();
}

if (flag('play')) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const bad = []; page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url().replace(origin, '')}`); });
  page.on('pageerror', (e) => bad.push(`PAGE ERROR ${e.message}`));
  await page.goto(`${origin}/play/?quality=low`, { waitUntil: 'load' });
  await page.waitForFunction(() => { const l = document.getElementById('loading'); return !l || getComputedStyle(l).opacity === '0' || l.style.display === 'none' || !document.body.contains(l); }, null, { timeout: 180000 }).catch(() => bad.push('the loading screen never went away'));
  await page.waitForTimeout(1500); await page.screenshot({ path: `${SHOTS}/play.png` });
  for (const b of bad) problems.push(`play: ${b}`);
  await page.close();
}

await browser.close(); server.close();
if (problems.length) { console.error(`\nFAILED with ${problems.length} problem(s):`); for (const p of [...new Set(problems)].slice(0, 25)) console.error('  - ' + p); process.exit(1); }
console.log(`PASS: no errors, no outside requests, no broken images, no sideways scroll, language toggle works. Screenshots: ${SHOTS}`);
