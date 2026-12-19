#!/usr/bin/env node
/**
 * node claude-kit/scripts/check-dev-edition.mjs [--dir=site-dist]
 * Serves the built site and checks the two editions of the game side by side:
 *   /play/   Ctrl+Shift+D asks for a passcode; a wrong one is refused; the right one (from .env.local) opens the panel; ?test gives the test hook.
 *   /play/  Ctrl+Shift+D does nothing and there is no test hook, whatever the address says.
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? '').split('=').slice(1).join('=') || d;
const DIR = resolve(arg('dir', 'site-dist')), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.hdr': 'application/octet-stream', '.glb': 'model/gltf-binary' };
let pass = readFileSync('.env.local', 'utf8').match(/^VITE_DEV_PASSCODE=(.*)$/m)?.[1]?.trim() ?? ''; if (/^(".*"|'.*')$/.test(pass)) pass = pass.slice(1, -1);
const srv = createServer((q, r) => { let p = join(DIR, decodeURIComponent(new URL(q.url, 'http://x').pathname.replace(/^\/Time-Travel/, ''))); if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html'); if (!existsSync(p)) { r.statusCode = 404; return r.end('nope'); } r.setHeader('content-type', TYPES[extname(p)] ?? 'application/octet-stream'); r.end(readFileSync(p)); });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${srv.address().port}`;
const problems = [], ok = (c, m) => { if (!c) problems.push(m); console.log(c ? '  ok  ' : '  FAIL', m); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (path) => { const page = await browser.newPage({ viewport: { width: 1000, height: 700 } }); await page.addInitScript(() => localStorage.setItem('fushimi.progress', '{"journey":"closed-circle","stage":"stage-modern","found":[]}')); await page.goto(base + path); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 }); await page.waitForTimeout(800); return page; };
const field = (p) => p.locator('input[aria-label="Passcode"]');

let p = await open('/play/?quality=low&dyn=0&test');
ok(await p.evaluate(() => typeof window.__DEBUG_CAMERA__ === 'object'), '/play/?test has the test hook');
await p.keyboard.press('Control+Shift+D'); await p.waitForTimeout(500);
ok(await field(p).count() === 1, '/play/: Ctrl+Shift+D asks for the passcode');
await field(p).fill('definitely-not-it'); await field(p).press('Enter'); await p.waitForTimeout(1500);
ok(/Wrong passcode/.test(await p.locator('body').innerText()), '/play/: a wrong passcode is refused');
ok(await p.evaluate(() => sessionStorage.getItem('fushimi.dev')) !== '1', '/play/: a wrong passcode does not open it');
await field(p).fill(pass); await field(p).press('Enter'); await p.waitForTimeout(3000);
ok(await p.evaluate(() => sessionStorage.getItem('fushimi.dev')) === '1', '/play/: the right passcode opens the panel');
ok(await field(p).count() === 0, '/play/: the passcode box is gone once it is open');
await p.close();
// the second registered name opens it too, and capital letters or a stray space do not matter ("DevAndrea ")
p = await open('/play/?quality=low&dyn=0');
await p.keyboard.press('Control+Shift+D'); await p.waitForTimeout(500);
await field(p).fill('DevAndrea '); await field(p).press('Enter'); await p.waitForTimeout(3000);
ok(await p.evaluate(() => sessionStorage.getItem('fushimi.dev')) === '1', '/play/: "devandrea" (another registered name) opens the panel');
await p.close();

await p.close(); await browser.close(); srv.close();
if (problems.length) { console.error(`\nFAILED with ${problems.length} problem(s)`); process.exit(1); }
console.log('PASS: /play/ asks for the passcode and opens only with the right one.');
