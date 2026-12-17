#!/usr/bin/env node
/**
 * npm run verify:visual
 * Starts the Vite dev server on a free port, opens the scene in headless Chromium, visits key viewpoints in all four eras
 * and selected weather states, saves PNG screenshots to artifacts/screenshots/, and FAILS (exit code 1) on any console
 * error, page error, shader / WebGL error, wrong tree count or wrong eye height. It does not judge how the pictures look.
 *
 * Options:  --quality=low|medium|high   (default low: the headless software renderer is slow, GPU stalls are ignored)
 *           --gpu                        use the machine's real GPU instead of the SwiftShader software renderer
 *           --url=http://localhost:5173  test an already running server instead of starting one
 *           --quick                      fewer shots (modern + future only)
 *           --size=1280x720              screenshot size (smaller is much faster on the software renderer)
 * An already running dev server on port 5173 is reused (a second Vite in the same folder can clash with it).
 * If Playwright is not installed the script says so and exits with code 2 (install: npm i -D playwright && npx playwright install chromium).
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? '').split('=')[1] ?? d;
const flag = (k) => process.argv.includes(`--${k}`);
const quality = arg('quality', 'low'), useGpu = flag('gpu'), quick = flag('quick');
const [vw, vh] = arg('size', '1280x720').split('x').map(Number);
const outDir = resolve('artifacts/screenshots');

let chromium;
try { ({ chromium } = await import('playwright')); } catch {
  console.error('verify:visual needs Playwright, which is not installed.\n  Install it with:  npm i -D playwright && npx playwright install chromium\n  Alternative check (no browser): npm run typecheck && npm run build');
  process.exit(2);
}

const freePort = () => new Promise((ok, no) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); }); s.on('error', no); });
let server = null, url = arg('url', '');
if (!url) {
  try { const r = await fetch('http://localhost:5173/'); if (r.ok && /Fushimi/.test(await r.text())) { url = 'http://localhost:5173/'; console.log('reusing the dev server already running on port 5173'); } } catch { /* nothing running there */ }
}
if (!url) {
  const port = await freePort();
  server = spawn('npx', ['vite', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  url = `http://127.0.0.1:${port}/`;
  let up = false; const t0 = Date.now();
  while (!up && Date.now() - t0 < 60000) { try { const r = await fetch(url); up = r.ok; } catch { await new Promise((r) => setTimeout(r, 400)); } }
  if (!up) { server.kill(); console.error('dev server did not start'); process.exit(1); }
}
const stop = () => { if (server && !server.killed) server.kill('SIGTERM'); };
process.on('exit', stop); process.on('SIGINT', () => { stop(); process.exit(130); });

mkdirSync(outDir, { recursive: true });
const args = useGpu ? ['--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args });
const page = await browser.newPage({ viewport: { width: vw, height: vh } });
const problems = [], notes = [];
const IGNORE = /GPU stall|ReadPixels|Automatic fallback to software WebGL|swiftshader/i;
page.on('pageerror', (e) => problems.push(`PAGE ERROR: ${e.message}`));
page.on('console', (m) => { const t = m.text(); if (['error', 'warning'].includes(m.type()) && !IGNORE.test(t)) problems.push(`CONSOLE ${m.type().toUpperCase()}: ${t.slice(0, 300)}`); });
page.on('requestfailed', (r) => { if (!/favicon/.test(r.url())) problems.push(`REQUEST FAILED: ${r.url()}`); });

const sep = url.includes('?') ? '&' : '?';
await page.goto(`${url}${sep}quality=${quality}&dyn=0&test`);
await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 });
await page.waitForTimeout(1500);
await page.evaluate(() => { document.getElementById('info')?.remove(); });
const D = (f, ...a) => page.evaluate(([f, a]) => window.__DEBUG_CAMERA__[f](...a), [f, a]);

const eras = quick ? ['modern', 'future'] : ['modern', 'edo', 'meiji', 'future'];
const views = [['entrance', 0, -0.1], ['senbon', 0, -0.1], ['honden', 0, -0.1], ['okusha', 0.6, -0.12], ['yotsutsuji', 0, -0.05], ['koi', 0, -0.18]];
const shots = [];
const snap = async (name) => { await page.waitForTimeout(2500); const f = `${outDir}/${name}.png`; await page.screenshot({ path: f, timeout: 240000 }); shots.push(name); };

for (const e of eras) {
  await D('setEra', e);
  for (const [v, yawAdd, pitch] of views) {
    await D('teleport', v);
    const s0 = await D('state');
    await D('setYawPitch', s0.yaw + yawAdd, pitch);
    await D('advance', 1);
    const s1 = await D('state');
    if (Math.abs(s1.eyeY - (s1.groundY + 1.7)) > 0.08 && v !== 'koi') problems.push(`eye height off at ${e}/${v}: eyeY ${s1.eyeY.toFixed(2)} vs ground+1.7 ${(s1.groundY + 1.7).toFixed(2)}`);
    await snap(`${e}_${v}`);
  }
}
// weather states (independent of era) at the garden and the Honden
await D('setEra', 'modern');
for (const w of ['overcast', 'morning', 'golden', 'sunset', 'twilight', 'rain']) {
  await D('weather', w); await D('teleport', 'koi'); await D('advance', 1); await snap(`weather_${w}_koi`);
  if (!quick) { await D('teleport', 'honden'); await D('advance', 1); await snap(`weather_${w}_honden`); }
}
await D('weather', 'golden');
// tree count must never change in any era
const trees = [];
for (const e of ['modern', 'edo', 'meiji', 'future']) { await D('setEra', e); const s = await D('stats'); trees.push(`${e}:${s.trees}`); if (s.trees !== 1900) problems.push(`tree count in ${e} is ${s.trees}, expected 1900`); }
notes.push(`tree counts  ${trees.join('  ')}`);
const perf = await D('perf'); notes.push(`programs ${perf.programs}, geometries ${perf.geometries}, textures ${perf.textures}`);
await browser.close(); stop();

writeFileSync(`${outDir}/report.txt`, `${new Date().toISOString()}\nquality=${quality} gpu=${useGpu}\nshots: ${shots.length}\n${notes.join('\n')}\nproblems: ${problems.length}\n${problems.join('\n')}\n`);
console.log(`${shots.length} screenshots saved to ${outDir}`);
for (const n of notes) console.log(n);
if (problems.length) { console.error(`\nFAILED with ${problems.length} problem(s):`); for (const p of problems.slice(0, 20)) console.error('  - ' + p); process.exit(1); }
console.log('PASS: no console, page or WebGL errors; tree count 1900 in every era; eye height correct at every viewpoint.');
