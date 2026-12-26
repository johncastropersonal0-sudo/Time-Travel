#!/usr/bin/env node
/**
 * Frame cost of one or two builds on the real GPU (uncapped, 1920x1080, dynamic resolution off).
 *   node claude-kit/scripts/compare-frame.mjs --a=<folder> [--b=<folder>] [--tiers=medium] [--rounds=3] [--views=senbon,...] [--weather=id] [--era=modern]
 * The folders are builds made with VITE_DEV_EDITION=1 (they contain the test hook). At every view the builds are measured directly after each other, with their
 * game loops stopped: draw the frame, wait until the GPU has finished it (one pixel is read back), 24 times a round; the fastest tenth counts. This does not
 * depend on the display, which macOS slows down when it is asleep. js is the game's own work per frame (last frame before the loop stopped).
 */
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path'; import { chromium } from 'playwright';
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? '').split('=').slice(1).join('=') || d;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const serve = (dir) => new Promise((ok) => { const s = http.createServer(async (q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/Time-Travel/, ''); if (p === '' || p === '/') p = '/index.html'; try { const b = await readFile(join(dir, p)); r.setHeader('content-type', TYPES[extname(p)] ?? 'application/octet-stream'); r.end(b); } catch { r.statusCode = 404; r.end(); } }); s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}/Time-Travel/`)); });
const dirs = { A: arg('a', ''), B: arg('b', '') }, on = ['A', 'B'].filter((k) => dirs[k]), pages = {};
const tiers = arg('tiers', 'medium').split(','), rounds = +arg('rounds', '3'), views = arg('views', 'senbon,honden,yotsutsuji,summit').split(','), weather = arg('weather', 'golden'), era = arg('era', 'modern');
const b = await chromium.launch({ channel: 'chromium', args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=metal', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
for (const k of on) {
  const url = await serve(dirs[k]), p = (pages[k] = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage());
  await p.addInitScript(() => {
    localStorage.setItem('fushimi.progress', '{"journey":"closed-circle","stage":"stage-modern","found":[]}');
    const raf = window.requestAnimationFrame.bind(window), held = []; window.__pause = false; window.requestAnimationFrame = (f) => { if (window.__pause) { held.push(f); return 0; } return raf(f); }; window.__go = (go) => { window.__pause = !go; if (go) for (const f of held.splice(0)) raf(f); };
  });
  await p.goto(`${url}?quality=${tiers[0]}&dyn=0&test${arg('query', '')}`); await p.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 });
  await p.evaluate(() => { document.getElementById('info').style.display = 'none'; }); await p.waitForTimeout(500); await p.evaluate(() => window.__go(false));
}
const f = (n) => n.toFixed(2).padStart(6);
for (const t of tiers) {
  const sum = { A: 0, B: 0, d: 0 };
  for (const k of on) { const p = pages[k]; await p.evaluate(() => window.__go(true)); await p.evaluate(([t, w, e]) => { const D = window.__DEBUG_CAMERA__; D.quality(t); D.adaptive(false); D.setEra(e); D.weather(w); }, [t, weather, era]); await p.waitForTimeout(2500); await p.evaluate(() => window.__go(false)); }
  for (const v of views) {
    const r = { A: [], B: [] }, js = { A: [], B: [] };
    for (let i = 0; i < rounds; i++) for (const k of i % 2 ? [...on].reverse() : on) {
      const p = pages[k]; const x = await p.evaluate(async ([v, first]) => {
        const D = window.__DEBUG_CAMERA__, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)); if (first) { window.__go(true); D.teleport(v); await wait(1500); window.__go(false); await wait(100); }
        const q = D.perf(), f = D.bench(24); return [f.low, q.cpuMs];
      }, [v, i === 0]); r[k].push(x[0]); js[k].push(x[1]);
    }
    const best = (x) => Math.min(...x), a = best(r.A); sum.A += a; let line = `${t.padEnd(7)}${v.padEnd(11)} A ${f(a)} ms (js ${f(best(js.A))})`;
    if (r.B.length) { const d = best(r.B) - a; sum.B += best(r.B); sum.d += d; line += `   B ${f(best(r.B))} ms (js ${f(best(js.B))})   ${d >= 0 ? '+' : ''}${d.toFixed(2)} ms`; }
    console.log(line);
  }
  const n = views.length; console.log(`${t.padEnd(7)}MEAN        A ${f(sum.A / n)} ms = ${(1000 * n / sum.A).toFixed(0)} fps${on.length > 1 ? `               B ${f(sum.B / n)} ms = ${(1000 * n / sum.B).toFixed(0)} fps   ${sum.d >= 0 ? '+' : ''}${(sum.d / n).toFixed(2)} ms` : ''}`);
}
await b.close(); process.exit(0);
