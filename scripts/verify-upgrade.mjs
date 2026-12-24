#!/usr/bin/env node
/**
 * node scripts/verify-upgrade.mjs [--only=settings,...] [--shots] : checks of the game upgrade (PROGRESS.md, "Game upgrade"), one part per step.
 * One page is loaded and shared by all parts, so a run takes about a minute. Pictures go to scripts/out/upgrade-*.png.
 * Options: --url=http://127.0.0.1:5199/ (a running server), --quality=low|medium|high, --world (the ?world mode), --gpu.
 */
import { mkdirSync } from 'node:fs'; import { arg, finish, flag, openGame } from './browser.mjs';
mkdirSync('scripts/out', { recursive: true });
const { page, hook: D, problems, close } = await openGame({ quality: arg('quality', 'low'), gpu: !flag('software'), size: arg('size', '1280x720'), extraArgs: ['--disable-audio-output'] });   // sound is measured, not played: a real output device stops its clock when the computer rests
const ok = (c, m) => { if (!c) problems.push(m); console.log(c ? '  ok  ' : '  FAIL', m); }, wait = (ms) => page.waitForTimeout(ms);
const shot = async (n) => page.screenshot({ path: `scripts/out/upgrade-${n}.png` });
const store = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const only = arg('only', ''), parts = {};

parts.settings = async () => {
  await page.keyboard.press('KeyO'); ok((await D('settings')).open, 'O opens the settings');
  await page.evaluate(() => document.querySelectorAll('#settings details').forEach((d) => { d.open = true; })); await wait(400);
  ok(/fps/.test(await page.textContent('#settings .live')), `live fps is shown: ${await page.textContent('#settings .live')}`);
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('#settings select,#settings input')].filter((e) => !e.labels?.length).length); ok(unnamed === 0, 'every control has a label');
  ok(await page.evaluate(() => [...document.querySelectorAll('#settings label.row > span')].every((s) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(s.textContent))), 'every setting is named in Japanese too');
  await page.selectOption('#s-language', 'en'); await page.check('#s-flashLimit'); await page.uncheck('#s-cameraSway'); await page.check('#s-highContrast'); await page.check('#s-largeText'); await shot('settings-contrast'); await page.uncheck('#s-highContrast'); await page.uncheck('#s-largeText');
  const s = await store('fushimi.settings'); ok(s.language === 'en' && s.flashLimit === true && s.cameraSway === false, 'choices are kept in the browser');
  await page.selectOption('#s-batterySaver', '30'); let b = await D('settings'); ok(b.quality === 'low' && b.fpsCap === '30' && b.renderScale <= 0.7, 'battery saver 30 fps: low graphics, 30 fps, a smaller picture');
  await page.selectOption('#s-batterySaver', '60'); b = await D('settings'); ok(b.fpsCap === '60', 'battery saver 60 fps'); await page.selectOption('#s-batterySaver', 'off'); b = await D('settings'); ok(b.fpsCap === 'off' && b.renderScale === 1, 'switching it off puts the old choices back');
  // keys: use on U, a clash changes the two places, a reserved key is refused, reset
  const press = async (id, key) => { await page.click(`#settings button[data-key=${id}]`); await page.keyboard.press(key); return page.textContent('#settings .msg'); };
  await press('mute', 'KeyU'); ok((await store('fushimi.keys')).mute === 'KeyU', 'mute is on U now');
  ok(/changed places/.test(await press('hint', 'KeyE')), 'a key in use gives a warning and the two change places'); ok(/cannot be used/.test(await press('jump', 'Digit1')), 'a reserved key is refused with a warning'); await shot('settings-keys');
  await page.keyboard.press('Escape'); ok(!(await D('settings')).open, 'Esc closes the settings');
  const was = (await D('settings')).muted; await page.keyboard.press('KeyM'); ok((await D('settings')).muted === was, 'M does nothing any more'); await page.keyboard.press('KeyU'); ok((await D('settings')).muted !== was, 'U mutes'); await page.keyboard.press('KeyU');
  await page.keyboard.press('KeyO'); await page.evaluate(() => { document.querySelectorAll('#settings details').forEach((d) => { d.open = true; }); }); await page.click('#s-keys-reset'); ok(Object.keys(await store('fushimi.keys')).length === 0, 'reset to defaults'); await page.selectOption('#s-language', 'both'); await page.uncheck('#s-flashLimit'); await page.check('#s-cameraSway');
  await page.keyboard.press('Escape'); await page.keyboard.press('KeyM'); ok((await D('settings')).muted !== was, 'M mutes again'); await page.keyboard.press('KeyM');
};

parts.sound = async () => {
  await page.evaluate(() => { window.__caps = []; new MutationObserver(() => window.__caps.push(document.getElementById('captions').textContent)).observe(document.getElementById('captions'), { childList: true, characterData: true, subtree: true }); });
  await page.keyboard.press('KeyO'); await page.evaluate(() => document.querySelectorAll('#settings details').forEach((d) => { d.open = true; })); await page.check('#s-captions'); await page.uncheck('#s-muted'); await page.keyboard.press('Escape'); await wait(1500);
  const level = async (ms = 1200) => { await wait(ms); let r = 0, p = 0; for (let i = 0; i < 6; i++) { const a = await D('audio'); r = Math.max(r, a.rms); p = Math.max(p, a.peak); await wait(90); } return { r, p }; };
  ok((await D('audio')).running, 'the sound runs after the first key');
  for (const e of ['edo', 'meiji', 'modern', 'future']) { await D('setEra', e); await D('teleport', 'honden'); const l = await level(); ok(l.r > 0.001 && l.p < 0.95, `${e}: rms ${l.r.toFixed(4)}, peak ${l.p.toFixed(3)} (audible, not clipping)`); }
  await D('setEra', 'edo'); await D('teleport', 'koi'); const near = await level(2200); await D('teleport', 'summit'); const far = await level(2200); ok(near.r > far.r, `the pond is louder than the summit (${near.r.toFixed(4)} > ${far.r.toFixed(4)})`);
  await D('weather', 'rain'); const wet = await level(2500); ok(wet.r > far.r, `rain is heard (${wet.r.toFixed(4)})`); await D('weather', 'golden');
  for (const k of ['coin', 'clapHands', 'suzu', 'bow', 'ladle', 'light', 'birds']) { await D('rite', k); await wait(1250); }
  await page.mouse.click(640, 300); await page.keyboard.down('KeyW'); await wait(2500); await page.keyboard.up('KeyW');
  await D('travelTo', 'modern'); await wait(3200); await shot('captions');
  const caps = [...new Set(await page.evaluate(() => window.__caps))]; console.log('  captions seen:', caps.length, caps.map((c) => c.split('  ')[0]).join(' ')); ok(caps.length >= 10 && caps.every((c) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(c)), 'captions are bilingual');
  for (const w of ['bell rings', 'coin', 'footsteps', 'rain']) ok(caps.some((c) => c.includes(w)), `caption for: ${w}`);
  await page.keyboard.press('KeyM'); await wait(900); const off = await level(600); ok(off.r < 1e-4, `M silences everything (${off.r.toExponential(1)})`); await page.keyboard.press('KeyM');
  await page.evaluate(() => { const v = document.getElementById('s-volume'); v.value = '0'; v.dispatchEvent(new Event('input')); }); await wait(700); ok((await level(500)).r < 1e-4, 'master volume 0 is silent'); await page.evaluate(() => { const v = document.getElementById('s-volume'); v.value = '0.8'; v.dispatchEvent(new Event('change')); });
  await page.waitForFunction(() => !window.__DEBUG_CAMERA__.eraState().active, null, { timeout: 60000 });
};

for (const [n, f] of Object.entries(parts)) if (!only || only.split(',').includes(n)) { console.log(n); await f(); }
const trees = []; for (const e of ['modern', 'edo', 'meiji', 'future']) { await D('setEra', e); trees.push((await D('stats')).trees); } ok(trees.every((t) => t === 1900), `trees ${trees.join('/')}`);
await close(); finish(problems, 'upgrade checks');
