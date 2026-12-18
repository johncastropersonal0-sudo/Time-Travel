#!/usr/bin/env node
/**
 * node claude-kit/scripts/capture-site-shots.mjs [--gpu] [--quality=high] [--weather=golden]
 *
 * Clean pictures of the game for the launch website: no HUD, no labels, no crosshair. The hero and guardian shots keep the fire
 * guardian; the era shots are taken after a finished journey (the mountain is free, no guardian). Saves JPEGs to claude-kit/site/img/
 * and renders the 1200x630 social card (og-image.jpg) from the hero shot.
 * Uses the same Playwright helper and `?test` hook as `npm run verify:visual`, so it needs the dev server (it reuses one on
 * port 5173, or starts its own). Fails on console / page / WebGL errors and on a tree count other than 1900 in any era.
 * Do not save source files while it runs: the dev server reloads the page.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { arg, finish, flag, openGame } from '../../scripts/browser.mjs';

const OUT = resolve('claude-kit/site/img'); mkdirSync(OUT, { recursive: true });
const quality = arg('quality', 'high');
const { browser, page, problems, hook: D, close } = await openGame({ quality, gpu: flag('gpu'), size: '1920x1080' });


/** the finishing touch: contrast, warmth, a soft glow on the bright parts and a vignette. Pictures only; the game is not touched. */
const gradePage = await browser.newPage();
await gradePage.setContent('<canvas id="c"></canvas>');
const grade = async (buf) => gradePage.evaluate(async (b64) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.getElementById('c'), w = c.width = img.width, h = c.height = img.height, g = c.getContext('2d');
  g.filter = 'contrast(1.14) saturate(1.2) brightness(1.05)'; g.drawImage(img, 0, 0); g.filter = 'none';
  g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.32; g.filter = `blur(${Math.round(w / 90)}px) brightness(1.25) contrast(1.3)`; g.drawImage(img, 0, 0); g.filter = 'none'; g.globalAlpha = 1;
  g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgba(255,170,90,0.22)'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'multiply'; const v = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.95); v.addColorStop(0, 'rgba(255,255,255,1)'); v.addColorStop(1, 'rgba(40,30,50,1)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
}, buf.toString('base64'));

// everything that is drawn as page text over the game
await page.addStyleTag({ content: '#stage,#card,#fade,#year,#loc,#cross,#prompt,#note,#hud,#say,#skip,#toast,#info,#settings{display:none!important}' });

/** [file, era, landmark, extra turn (radians), pitch, card width (0 = keep 1920)] */
const WITH_GUARDIAN = [
  ['hero', 'modern', 'senbon', 0, -0.04, 0, 'golden'],
  ['guardian', 'modern', 'okusha', 0.6, -0.1, 1280, 'golden'],
];
const FREE_MOUNTAIN = [
  // the era slider: the SAME viewpoint and light in every era, so only time changes
  ['slide-modern', 'modern', 'senbon', 0, -0.05, 1600, 'golden'],
  ['slide-edo', 'edo', 'senbon', 0, -0.05, 1600, 'golden'],
  ['slide-meiji', 'meiji', 'senbon', 0, -0.05, 1600, 'golden'],
  ['slide-future', 'future', 'senbon', 0, -0.05, 1600, 'golden'],
  ['lookout', 'modern', 'lookout', 0, 0.03, 1280, 'golden'],
];
const shoot = async (list) => {
  for (const [file, era, at, turn, pitch, width, weather] of list) {
    await D('weather', weather);
    await D('setEra', era);
    await D('teleport', at);
    const s = await D('state');
    await D('setYawPitch', s.yaw + turn, pitch);
    await D('advance', 1);
    await page.waitForTimeout(3000);                                      // let shadows, AO and the adaptive pieces settle
    const path = `${OUT}/${file}.jpg`;
    writeFileSync(path, Buffer.from(await grade(await page.screenshot({ type: 'png', timeout: 240000 })), 'base64'));
    if (width && process.platform === 'darwin') execFileSync('sips', ['-Z', String(width), path], { stdio: 'ignore' });
    console.log('  saved', `${file}.jpg`, `${era}/${at}`);
  }
};
const HIDE = '#stage,#card,#fade,#year,#loc,#cross,#prompt,#note,#hud,#say,#skip,#toast,#info,#settings{display:none!important}';

await shoot(WITH_GUARDIAN);
// a journey that has ended: the mountain is free and the guardian is gone (Journey.begin reads these two keys)
await page.evaluate(() => { localStorage.setItem('fushimi.progress', JSON.stringify({ journey: 'closed-circle', stage: 'stage-return', found: [] })); localStorage.setItem('fushimi.ending', 'done'); });
page.removeAllListeners('framenavigated');                               // this reload is ours, not the dev server's
await page.reload();
await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 });
await page.waitForTimeout(1500);
await page.addStyleTag({ content: HIDE });
await shoot(FREE_MOUNTAIN);

// the rule of the project: 1900 trees in every era
const trees = [];
for (const e of ['modern', 'edo', 'meiji', 'future']) { await D('setEra', e); const s = await D('stats'); trees.push(`${e}:${s.trees}`); if (s.trees !== 1900) problems.push(`tree count in ${e} is ${s.trees}, expected 1900`); }
console.log('tree counts ', trees.join('  '));

// the social card: the hero picture with the title, rendered by the same browser
const hero = readFileSync(`${OUT}/hero.jpg`).toString('base64');
const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await card.setContent(`<!DOCTYPE html><html><body style="margin:0">
<div style="position:relative;width:1200px;height:630px;overflow:hidden;background:#070b1d;font-family:ui-serif,Georgia,'Hiragino Mincho ProN','Yu Mincho',serif;color:#f3e7cf">
<img src="data:image/jpeg;base64,${hero}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 60%">
<div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(7,11,29,.92) 0%,rgba(7,11,29,.65) 42%,rgba(7,11,29,0) 70%)"></div>
<div style="position:absolute;left:72px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:14px;max-width:560px">
<div style="font-size:22px;letter-spacing:.42em;color:#f0b36a">伏見稲荷 · 時の旅</div>
<div style="font-size:76px;font-weight:600;line-height:1.02;letter-spacing:.02em;text-shadow:0 0 30px rgba(255,190,100,.35)">Fushimi Inari<br>Time Travel</div>
<div style="font-size:25px;line-height:1.45;opacity:.9">One mountain, four hundred years,<br>and the name you lost.</div>
<div style="margin-top:10px;display:inline-flex;align-self:flex-start;padding:10px 22px;border:1px solid rgba(255,214,150,.6);border-radius:999px;font-size:19px;letter-spacing:.06em;background:rgba(217,68,35,.85)">Play in your browser</div>
</div></div></body></html>`);
await card.screenshot({ path: `${OUT}/og-image.jpg`, type: 'jpeg', quality: 86 });
await card.close();
console.log('  saved og-image.jpg 1200x630');

await close();
try { unlinkSync(`${OUT}/.DS_Store`); } catch { /* not there */ }
finish(problems, `${WITH_GUARDIAN.length + FREE_MOUNTAIN.length} pictures and the social card in claude-kit/site/img/; tree count 1900 in every era.`);
