#!/usr/bin/env node
/**
 * node claude-kit/scripts/make-trailer.mjs [--gpu] [--quality=high] : a 30-second silent trailer from the real game.
 * Four slow walks up Senbon Torii (Edo, Meiji, today, 2126) joined by the game's own time-travel frames (claude-kit/site/img/seq), then a title card.
 * Frames are screenshots; the movie is assembled and recorded in a browser page (MediaRecorder, VP9 or VP8 WebM), so no ffmpeg is needed.
 * Writes claude-kit/site/media/trailer.webm and trailer-poster.jpg. Do not save source files while it runs (the dev server reloads the page).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { arg, flag, openGame } from '../../scripts/browser.mjs';

const OUT = resolve('claude-kit/site/media'); mkdirSync(OUT, { recursive: true });
const WALK = 100, TRANS = 30, TITLE = 110, FPS = 20, DRIFT = 3.2, XF = 10;
const TMP = process.env.TRAILER_TMP || '/private/tmp/claude-501/trailer-frames'; mkdirSync(TMP, { recursive: true });
const REUSE = flag('reuse') && existsSync(`${TMP}/w3-099.jpg`);
const { browser, page, hook: D, close } = REUSE ? { browser: null, page: null, hook: null, close: async () => {} } : await openGame({ quality: arg('quality', 'high'), gpu: flag('gpu'), size: '1440x810' });
if (!REUSE) {
const gradePage = await browser.newPage(); await gradePage.setContent('<canvas id="c"></canvas>');
const grade = async (buf) => gradePage.evaluate(async (b64) => {
  const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
  const c = document.getElementById('c'), w = c.width = img.width, h = c.height = img.height, g = c.getContext('2d');
  g.filter = 'contrast(1.14) saturate(1.2) brightness(1.05)'; g.drawImage(img, 0, 0); g.filter = 'none';
  g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.32; g.filter = `blur(${Math.round(w / 90)}px) brightness(1.25) contrast(1.3)`; g.drawImage(img, 0, 0); g.filter = 'none'; g.globalAlpha = 1;
  g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgba(255,170,90,0.22)'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}, buf.toString('base64'));
await page.evaluate(() => { localStorage.setItem('fushimi.progress', JSON.stringify({ journey: 'closed-circle', stage: 'stage-return', found: [] })); localStorage.setItem('fushimi.ending', 'done'); });
page.removeAllListeners('framenavigated'); await page.reload(); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 }); await page.waitForTimeout(1500);
await page.addStyleTag({ content: '#clock,#stage,#card,#fade,#year,#loc,#cross,#prompt,#note,#hud,#say,#skip,#toast,#info,#settings,#worldbar,#glow{display:none!important}' });
await D('weather', 'golden');

const ERAS = ['edo', 'meiji', 'modern', 'future'], walks = [];
for (const era of ERAS) {
  await D('setEra', era); await D('teleport', 'senbon'); const s = await D('state'); await page.waitForTimeout(3000); const list = [];
  for (let i = 0; i < WALK; i++) {
    const u = i / (WALK - 1), d = DRIFT * u, sway = Math.sin(u * Math.PI * 2) * 0.03;
    await D('placeAt', s.x - Math.sin(s.yaw) * d, s.z - Math.cos(s.yaw) * d, s.yaw + sway, 0.22 - 0.05 * u);
    writeFileSync(`${TMP}/w${ERAS.indexOf(era)}-${String(i).padStart(3, '0')}.jpg`, Buffer.from(await grade(await page.screenshot({ type: 'jpeg', quality: 92 })), 'base64')); list.push(i);
  }
  walks.push(list); console.log('walk', era, list.length);
}
}
await close();
const srv = createServer((req, res) => { const u = decodeURIComponent(req.url.slice(1)); const f = u.startsWith('seq/') ? resolve('claude-kit/site/img', u) : u === 'hero.jpg' ? resolve('claude-kit/site/img/hero.jpg') : `${TMP}/${u}`; try { const b = readFileSync(f); res.setHeader('Access-Control-Allow-Origin', '*'); res.end(b); } catch { res.statusCode = 404; res.end(); } }).listen(0); const PORT = srv.address().port;

// assemble and record in a clean page
const b2 = await (await import('playwright')).chromium.launch(); const rp = await b2.newPage({ viewport: { width: 1280, height: 720 } }); rp.on('crash', () => console.log('recorder page crashed')); await rp.setContent('<canvas id="c" width="1280" height="720"></canvas>');
const labels = [['江戸 · Edo', '1603 – 1867'], ['明治 · Meiji', '1868 – 1912'], ['現代 · Today', '2026'], ['未来 · 2126', 'reclaimed']];
const res = await rp.evaluate(async ({ PORT, WALK, TRANS, TITLE, FPS, XF, labels }) => {
  const urls = [], plan = [];                                                    // plan item: { a: blob index, b?: blob index, t?: 0..1 mix, label?, fade?, title?: 0..1 }
  const add = (u) => urls.push(`http://127.0.0.1:${PORT}/${u}`) - 1;
  const walkIdx = [0, 1, 2, 3].map((e) => Array.from({ length: WALK }, (_, i) => add(`w${e}-${String(i).padStart(3, '0')}.jpg`))), seqIdx = [0, 1, 2].map((s) => Array.from({ length: 30 }, (_, j) => add(`seq/t${s}-${String(j).padStart(2, '0')}.webp`))), heroIdx = add('hero.jpg');
  for (let e = 0; e < 4; e++) {
    for (let i = 0; i < WALK; i++) {
      const it = { a: walkIdx[e][i], label: e, u: i / (WALK - 1) };
      if (i >= WALK - XF && e < 3) { it.b = seqIdx[e][0]; it.t = (i - (WALK - XF) + 1) / (XF + 1); }
      if (i === 0 && e === 0) it.fadeIn = true;
      plan.push(it);
    }
    if (e < 3) for (let j = 0; j < TRANS; j++) plan.push({ a: seqIdx[e][j], label: j < 12 ? e : (j > 22 ? e + 1 : -1), u: j / 29 });
  }
  const lastWalk = walkIdx[3][WALK - 1];
  for (let i = 0; i < TITLE; i++) plan.push({ a: lastWalk, b: heroIdx, t: Math.min(1, i / 18), title: Math.min(1, Math.max(0, (i - 14) / 20)) });
  const cv = document.getElementById('c'), g = cv.getContext('2d'), cache = new Map();
  const bmp = async (i) => { if (!cache.has(i)) cache.set(i, fetch(urls[i]).then((r) => r.blob()).then((b) => createImageBitmap(b, { resizeWidth: 1280, resizeHeight: 720, resizeQuality: 'high' }))); return cache.get(i); };
  const draw = async (it, n) => {
    g.globalAlpha = 1; g.drawImage(await bmp(it.a), 0, 0, 1280, 720);
    if (it.b !== undefined) { g.globalAlpha = it.t; g.drawImage(await bmp(it.b), 0, 0, 1280, 720); g.globalAlpha = 1; }
    if (it.title !== undefined) { g.fillStyle = `rgba(7,11,29,${0.62 * Math.min(1, it.t)})`; g.fillRect(0, 0, 1280, 720); g.globalAlpha = it.title; g.textAlign = 'center'; g.fillStyle = '#f3e7cf'; g.font = '600 64px Georgia,"Hiragino Mincho ProN",serif'; g.fillText('Fushimi Inari · Time Travel', 640, 330); g.font = '600 34px Georgia,"Hiragino Mincho ProN",serif'; g.fillStyle = '#f0b36a'; g.fillText('伏見稲荷 · 時の旅', 640, 385); g.font = '24px Georgia,serif'; g.fillStyle = '#f3e7cf'; g.fillText('One mountain, four hundred years, and the name you lost.', 640, 450); g.font = '18px system-ui,sans-serif'; g.fillStyle = 'rgba(243,231,207,.75)'; g.fillText('Play free in your browser · a fan-made, fictional walk', 640, 500); g.globalAlpha = 1; }
    else if (it.label >= 0) { const k = it.u, a = Math.min(1, k * 6, (1 - k) * 6 + 0.0); g.globalAlpha = Math.max(0, Math.min(1, a)); g.textAlign = 'left'; g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(40, 600, 330, 84); g.fillStyle = '#f3e7cf'; g.font = '600 34px Georgia,"Hiragino Mincho ProN",serif'; g.fillText(labels[it.label][0], 58, 646); g.font = '20px Georgia,serif'; g.fillStyle = '#f0b36a'; g.fillText(labels[it.label][1], 58, 676); g.globalAlpha = 1; }
    if (it.fadeIn) { /* first frame only */ }
    const fade = n < 12 ? 1 - n / 12 : 0; if (fade > 0) { g.fillStyle = `rgba(7,11,29,${fade})`; g.fillRect(0, 0, 1280, 720); }
    const endFade = n > plan.length - 10 ? (n - (plan.length - 10)) / 10 : 0; if (endFade > 0) { g.fillStyle = `rgba(7,11,29,${endFade})`; g.fillRect(0, 0, 1280, 720); }
    for (const k of [...cache.keys()]) if (k !== it.a && k !== it.b && !(k >= it.a - 0 && false)) { /* keep small */ }
  };
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  const stream = cv.captureStream(FPS), rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_400_000 }), chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
  await draw(plan[0], 0); rec.start(500); const t0 = performance.now(); let last = -1, poster = null;
  for (;;) {
    const n = Math.floor((performance.now() - t0) / (1000 / FPS)); if (n >= plan.length) break;
    if (n !== last) { last = n; const pre = bmp(plan[Math.min(plan.length - 1, n + 4)].a); await draw(plan[n], n); if (n === 160 && !poster) poster = cv.toDataURL('image/jpeg', 0.9).split(',')[1]; for (const k of [...cache.keys()]) { /* evict old */ if (cache.size > 24 && k < plan[n].a - 40) cache.delete(k); } void pre; }
    else await new Promise((r) => setTimeout(r, 4));
  }
  const done = new Promise((r) => { rec.onstop = r; }); rec.stop(); await done;
  const blob = new Blob(chunks, { type: 'video/webm' }), buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768));
  return { mime, seconds: plan.length / FPS, items: plan.length, webm: btoa(s), poster };
}, { PORT, WALK, TRANS, TITLE, FPS, XF, labels });
writeFileSync(`${OUT}/trailer.webm`, Buffer.from(res.webm, 'base64')); writeFileSync(`${OUT}/trailer-poster.jpg`, Buffer.from(res.poster, 'base64'));
await b2.close(); srv.close();
console.log(`trailer: ${res.seconds} s, ${res.items} frames, ${res.mime}, ${(Buffer.from(res.webm, 'base64').length / 1048576).toFixed(1)} MB`);
