/** Shared by the browser checks: finds or starts the dev server, opens the game in Chromium and collects every problem it reports. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';

export const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? '').split('=')[1] ?? d;
export const flag = (k) => process.argv.includes(`--${k}`);

const freePort = () => new Promise((ok, no) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); }); s.on('error', no); });
const IGNORE = /GPU stall|ReadPixels|Automatic fallback to software WebGL|swiftshader/i;

/** `fresh`: a new game, which starts with the opening; otherwise the first stage has already begun */
export async function openGame({ quality = 'low', gpu = false, size = '1280x720', fresh = false, extraArgs = [] } = {}) {
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch {
    console.error('This check needs Playwright, which is not installed.\n  Install it with:  npm i -D playwright && npx playwright install chromium\n  Alternative check (no browser): npm run typecheck && npm run test:packs && npm run build');
    process.exit(2);
  }
  let server = null, url = arg('url', '');
  if (!url) {
    try { const r = await fetch('http://localhost:5173/'); if (r.ok && /Fushimi/.test(await r.text())) { url = 'http://localhost:5173/'; console.log('reusing the dev server already running on port 5173'); } } catch { /* nothing running there */ }
  }
  if (!url) {
    const port = await freePort();
    server = spawn('npx', ['vite', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: ['ignore', 'ignore', 'ignore'] });
    url = `http://127.0.0.1:${port}/`;
    let up = false; const t0 = Date.now();
    while (!up && Date.now() - t0 < 60000) { try { const r = await fetch(url); up = r.ok; } catch { await new Promise((r) => setTimeout(r, 400)); } }
    if (!up) { server.kill(); console.error('dev server did not start'); process.exit(1); }
  }
  const stop = () => { if (server && !server.killed) server.kill('SIGTERM'); };
  process.on('exit', stop); process.on('SIGINT', () => { stop(); process.exit(130); });

  const [width, height] = size.split('x').map(Number);
  const args = gpu ? [...extraArgs, '--ignore-gpu-blocklist', '--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const browser = await chromium.launch({ args, ...(gpu ? { channel: 'chromium' } : {}) });   // the full Chromium: the headless shell has no GPU
  const page = await browser.newPage({ viewport: { width, height } }), problems = [];
  page.on('pageerror', (e) => problems.push(`PAGE ERROR: ${e.message}`));
  page.on('console', (m) => { const t = m.text(); if (['error', 'warning'].includes(m.type()) && !IGNORE.test(t)) problems.push(`CONSOLE ${m.type().toUpperCase()}: ${t.slice(0, 300)}`); });
  page.on('requestfailed', (r) => problems.push(`REQUEST FAILED: ${r.url()}`));
  if (!fresh) await page.addInitScript(() => { localStorage.getItem('fushimi.progress') ?? localStorage.setItem('fushimi.progress', '{"journey":"closed-circle","stage":"stage-modern","found":[]}'); });
  await page.goto(`${url}${url.includes('?') ? '&' : '?'}quality=${quality}&dyn=0&test`);
  await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 });
  await page.waitForTimeout(1500);
  page.on('framenavigated', () => { console.error('\nSTOPPED: the page reloaded during the check (the dev server does that when a source file is saved). Run it again.'); process.exit(3); });
  await page.evaluate(() => { document.getElementById('info')?.style.setProperty('display', 'none'); });
  const hook = (f, ...a) => page.evaluate(([f, a]) => window.__DEBUG_CAMERA__[f](...a), [f, a]);
  return { browser, page, problems, hook, close: async () => { await browser.close(); stop(); } };
}

/** Prints the problems and ends the process with the right exit code. */
export function finish(problems, passed) {
  if (problems.length) { console.error(`\nFAILED with ${problems.length} problem(s):`); for (const p of problems.slice(0, 20)) console.error('  - ' + p); process.exit(1); }
  console.log(`PASS: ${passed}`);
}
