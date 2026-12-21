#!/usr/bin/env node
/**
 * node claude-kit/scripts/make-trailer.mjs [--gpu] [--quality=high] : a 30-second trailer with generated music from the real game.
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
const REUSE = existsSync(`${TMP}/w3-099.jpg`) && flag("reuse");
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
const b2 = await (await import('playwright')).chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); const rp = await b2.newPage({ viewport: { width: 1280, height: 720 } }); rp.on('crash', () => console.log('recorder page crashed')); await rp.setContent('<canvas id="c" width="1280" height="720"></canvas>');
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
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  const ac = new AudioContext(), dest = ac.createMediaStreamDestination(); await ac.resume();
  const T0 = ac.currentTime + 0.15, DUR = plan.length / FPS, st = (f) => (f / FPS);                      // times in seconds from the start of the picture
  const master = ac.createGain(); master.gain.setValueAtTime(0.0001, T0); master.gain.exponentialRampToValueAtTime(0.9, T0 + 2.5); master.gain.setValueAtTime(0.9, T0 + DUR - 3); master.gain.exponentialRampToValueAtTime(0.0001, T0 + DUR - 0.2);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; master.connect(lp);
  const rev = ac.createConvolver(), ir = ac.createBuffer(2, ac.sampleRate * 2.6, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.6); } rev.buffer = ir;
  const wet = ac.createGain(); wet.gain.value = 0.38; lp.connect(dest); lp.connect(rev); rev.connect(wet); wet.connect(dest);
  const D = 146.83, HIRA = [0, 2, 3, 7, 8];                                   // D hirajoshi: D E F A Bb
  const hz = (deg, oct) => D * Math.pow(2, (HIRA[((deg % 5) + 5) % 5] + 12 * (oct + Math.floor(deg / 5))) / 12);
  const pluck = (t, f, v, len = 1.6) => { const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), fl = ac.createBiquadFilter(); o.type = 'triangle'; o2.type = 'sawtooth'; o.frequency.value = f; o2.frequency.value = f * 2.003; fl.type = 'lowpass'; fl.frequency.setValueAtTime(f * 7, t); fl.frequency.exponentialRampToValueAtTime(f * 1.4, t + 0.5); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len); const g2 = ac.createGain(); g2.gain.value = 0.25; o.connect(fl); o2.connect(g2); g2.connect(fl); fl.connect(g); g.connect(master); o.start(t); o2.start(t); o.stop(t + len + 0.1); o2.stop(t + len + 0.1); };
  const bellAt = (t, f, v) => { for (const [m, a, d] of [[1, 1, 5], [2.76, 0.5, 3.2], [5.4, 0.22, 2], [8.93, 0.1, 1.2]]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * a, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(master); o.start(t); o.stop(t + d + 0.1); } };
  const pad = (t, len, freqs, v) => { for (const f of freqs) for (const det of [-4, 4]) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 900; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + Math.min(3, len / 3)); g.gain.setValueAtTime(v, t + len - 2); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(fl); fl.connect(g); g.connect(master); o.start(t); o.stop(t + len + 0.1); } };
  pad(T0, DUR, [D / 2, D * 0.75], 0.018); pad(T0 + st(0), DUR, [D * 1.5], 0.006);
  const melody = [[0, 4, 0], [2, 3, 0], [4, 2, 1], [5, 4, 0], [7, 3, 1], [9, 2, 0], [10, 4, 1], [12, 3, 0], [14, 2, 1], [15, 0, 1], [17, 4, 0], [19, 3, 1], [21, 2, 1], [23, 1, 1], [25, 0, 1]];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 48; k++) { const t = 0.8 + k * 0.5 + rnd() * 0.12; if (t > DUR - 6) break; if (rnd() < 0.18) continue; const deg = [0, 2, 3, 4, 5, 7, 8][Math.floor(rnd() * 7)] - (t > 19.5 ? 0 : 2); pluck(T0 + t, hz(deg, 1), 0.07 + rnd() * 0.05); }
  for (const [t, d, o] of melody) if (t < DUR - 6) pluck(T0 + t + 0.4, hz(d + (t > 19 ? 1 : 0), o), 0.12, 2.2);
  for (const t of [5.2, 11.7, 18.2]) { bellAt(T0 + t, D * 4, 0.12); pluck(T0 + t + 0.15, hz(4, 2), 0.1, 2.5); }
  for (let k = 0; k < 20; k++) pluck(T0 + 19.7 + k * 0.2, hz([0, 2, 3, 4, 3, 2, 4, 5][k % 8], 2), 0.035, 0.9);   // the 2126 shimmer
  const title = 24.4; pad(T0 + title, DUR - title + 0.3, [D, D * 1.5, D * 2.38], 0.022); bellAt(T0 + title + 0.1, D * 2, 0.16); for (const [i, d] of [0, 2, 3, 4].entries()) pluck(T0 + title + 0.5 + i * 0.35, hz(d + 2, 1), 0.12, 3);
  const stream = new MediaStream([...cv.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]), rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_400_000, audioBitsPerSecond: 128_000 }), chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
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
