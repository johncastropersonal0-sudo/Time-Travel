#!/usr/bin/env node
/**
 * node claude-kit/scripts/capture-site-sequence.mjs [--gpu] [--quality=high] [--frames=20]
 *
 * The frames of the era slider on the launch page: the game's own time travel (gates rising or coming down, the light and the
 * growth shifting) filmed at the SAME viewpoint as the slide-*.jpg pictures, for each step edo>meiji, meiji>modern, modern>future.
 * Real-time screenshots, each tagged with the transition progress, then the nearest frame to each of N even steps is kept,
 * graded like the other pictures and saved as WebP in claude-kit/site/img/seq/t<step>-<nn>.webp. Pictures only: the game is not touched.
 * Do not save source files while it runs (the dev server reloads the page).
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { arg, finish, flag, openGame } from '../../scripts/browser.mjs';

const OUT = resolve('claude-kit/site/img/seq'); rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const N = Number(arg('frames', '30'));
const { browser, page, problems, hook: D, close } = await openGame({ quality: arg('quality', 'high'), gpu: flag('gpu'), size: '1440x810' });

const gradePage = await browser.newPage(); await gradePage.setContent('<canvas id="c"></canvas>');
const grade = async (buf) => gradePage.evaluate(async (b64) => {
  const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
  const c = document.getElementById('c'), w = c.width = img.width, h = c.height = img.height, g = c.getContext('2d');
  g.filter = 'contrast(1.14) saturate(1.2) brightness(1.05)'; g.drawImage(img, 0, 0); g.filter = 'none';
  g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.32; g.filter = `blur(${Math.round(w / 90)}px) brightness(1.25) contrast(1.3)`; g.drawImage(img, 0, 0); g.filter = 'none'; g.globalAlpha = 1;
  g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgba(255,170,90,0.22)'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'multiply'; const v = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.95); v.addColorStop(0, 'rgba(255,255,255,1)'); v.addColorStop(1, 'rgba(40,30,50,1)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  return c.toDataURL('image/webp', 0.78).split(',')[1];
}, buf.toString('base64'));

const HIDE = '#clock,#stage,#card,#fade,#year,#loc,#cross,#prompt,#note,#hud,#say,#skip,#toast,#info,#settings{display:none!important}';
// a journey that has ended: the mountain is free and the guardian is gone
await page.evaluate(() => { localStorage.setItem('fushimi.progress', JSON.stringify({ journey: 'closed-circle', stage: 'stage-return', found: [] })); localStorage.setItem('fushimi.ending', 'done'); });
page.removeAllListeners('framenavigated');
await page.reload();
await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 });
await page.waitForTimeout(1500);
await page.addStyleTag({ content: HIDE });
await D('weather', 'golden');

const ERAS = ['edo', 'meiji', 'modern', 'future'];
for (let step = 0; step < 3; step++) {
  const raw = [];
  for (let pass = 0; pass < 3; pass++) {                       // the same transition filmed three times: the frames land at different moments, so together they are dense
    await D('setEra', ERAS[step]); await D('teleport', 'senbon'); const s = await D('state'); await D('setYawPitch', s.yaw, 0.22);
    await page.waitForTimeout(3000);
    const shot = () => page.screenshot({ type: 'jpeg', quality: 92 });
    if (pass === 0) raw.push({ p: 0, buf: await shot() });
    await D('travelTo', ERAS[step + 1]);
    const t0 = Date.now();
    while (Date.now() - t0 < 30000) {
      const st = await D('eraState'); if (!st.active && st.era === step + 1) break;
      if (st.active && st.packState === 'ready') raw.push({ p: st.progress, buf: await shot() });
    }
    await page.waitForTimeout(1500);
    if (pass === 0) raw.push({ p: 1, buf: await shot() });
  }
  const pick = [];
  for (let j = 0; j < N; j++) { const want = j / (N - 1); let best = raw[0]; for (const r of raw) if (Math.abs(r.p - want) < Math.abs(best.p - want)) best = r; pick.push(best); }
  const distinct = new Set(pick).size;
  for (let j = 0; j < N; j++) writeFileSync(`${OUT}/t${step}-${String(j).padStart(2, '0')}.webp`, Buffer.from(await grade(pick[j].buf), 'base64'));
  console.log(`  step ${step} ${ERAS[step]} > ${ERAS[step + 1]}: ${raw.length} shots taken, ${distinct} distinct kept of ${N}`);
  if (distinct < N * 0.6) problems.push(`step ${step}: only ${distinct} distinct frames (screenshots too slow)`);
}
const trees = []; for (const e of ERAS) { await D('setEra', e); const s = await D('stats'); trees.push(s.trees); if (s.trees !== 1900) problems.push(`tree count in ${e} is ${s.trees}`); }
await close();
finish(problems, `${3 * N} frames in claude-kit/site/img/seq/; tree count ${trees.join('/')}.`);
