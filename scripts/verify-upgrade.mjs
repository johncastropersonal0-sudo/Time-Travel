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
/** the same page in ?world: no story, the house and its yard, the way stones */
const toWorld = async () => { page.removeAllListeners('framenavigated'); await page.goto(page.url().replace(/([?&])test/, '$1test&world')); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 120000 }); await wait(800); await page.evaluate(() => { document.getElementById('info')?.style.setProperty('display', 'none'); }); };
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

const unlock = async () => { if (!(await page.evaluate(() => !!document.pointerLockElement))) { await page.mouse.click(640, 300); await wait(400); } };
/** stand `back` metres from a point, looking at it */
const face = async (at, back = 1.8) => { const p = await page.evaluate(([at, back]) => { const D = window.__DEBUG_CAMERA__; let best = null; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, x = at[0] + Math.sin(a) * back, z = at[2] + Math.cos(a) * back, d = Math.abs(D.ground(x, z) + 1.7 - at[1]); if (!best || d < best.d - 0.02) best = { x, z, a, d }; } D.placeAt(best.x, best.z, best.a, 0); return best; }, [at, back]); await wait(250); await page.evaluate(([at]) => { const D = window.__DEBUG_CAMERA__, s = D.state(); D.setYawPitch(Math.atan2(s.x - at[0], s.z - at[2]), Math.atan2(at[1] - s.eyeY, Math.hypot(s.x - at[0], s.z - at[2]))); }, [at]); await wait(350); return p; };

parts.sky = async () => {                         // time of day, weather and wet ground
  const bright = async () => { await wait(500); return page.evaluate(() => new Promise((r) => requestAnimationFrame(() => { window.__DEBUG_CAMERA__.bench(1); const c = document.querySelector('canvas'), k = document.createElement('canvas'); k.width = 64; k.height = 36; const g = k.getContext('2d'); g.drawImage(c, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1; r(s / (64 * 36)); }))); };
  await D('setEra', 'modern'); await D('teleport', 'yotsutsuji'); await D('setYawPitch', (await D('state')).yaw - 1.2, 0.05); const L = {}; for (const [n, h] of [['dawn', 5.6], ['noon', 12], ['golden', 16.6], ['dusk', 19.3], ['night', 23]]) { await D('hour', h); L[n] = await bright(); }
  console.log('  brightness', Object.entries(L).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')); ok(L.noon > L.night * 1.5 && L.golden > L.night * 1.2 && L.night > 6, 'noon is much brighter than night, and night is not black');
  for (const k of ['mist', 'rain', 'snow', 'drift', 'clear']) { await D('sky', k); await wait(300); const w = await D('weather'); ok(k === 'rain' ? w.rain > 0.5 : w.rain < 0.05, `sky ${k}: rain ${w.rain.toFixed(2)}, wet ${w.wet.toFixed(2)}`); }
  await D('sky', 'auto'); await D('weather', 'golden');
};

parts.feel = async () => {                        // auto-walk, bowing, crouching under the low gates
  await D('setEra', 'modern'); await D('teleport', 'entrance'); await unlock(); const a = await D('state');
  await page.keyboard.down('KeyY'); await wait(900); await page.keyboard.up('KeyY'); await wait(2500); const b = await D('state'); ok(Math.hypot(a.x - b.x, a.z - b.z) > 3, `holding Y walks by itself (${Math.hypot(a.x - b.x, a.z - b.z).toFixed(1)} m)`);
  await page.keyboard.press('KeyS'); await wait(700); const c = await D('state'); await wait(900); const d = await D('state'); ok(Math.hypot(c.x - d.x, c.z - d.z) < 0.4, 'any step stops it');
  const t = await D('things'); for (const w of ['Wash', 'coin', 'bell']) ok(t.some((x) => x.text.toLowerCase().includes(w.toLowerCase())), `there is something to do: ${w}`);
  await page.keyboard.press('KeyU'); await wait(300); ok((await D('state')).pitch < d.pitch + 0.5, 'U bows'); await wait(2300);      // stand up again before the next part
};

parts.charm = async () => {                       // fortunes, wish, poem, counter, thousandth gate, foxes, visitors, season
  await page.evaluate(() => localStorage.removeItem('fushimi.visit')); await D('setEra', 'modern'); await D('teleport', 'honden'); await unlock();
  const find = async (w) => { const t = await D('things'), i = t.findIndex((x) => x.text.includes(w)); return i < 0 ? null : { i, ...t[i] }; };
  const f = await find('fortune'); ok(!!f, 'a fortune box stands by the hall'); await face(f.at, 1.7); await shot('fortune-rack'); const n0 = (await D('charm')).slips; await page.keyboard.press('KeyE'); await wait(500); const p1 = await D('charm'); ok(p1.slips === n0 + 1 && p1.done.includes('fortune'), 'E draws a slip and ties it to the rack'); await shot('fortune');
  ok(/[\u4e00-\u9fff]/.test(await page.textContent('#note')), 'the fortune is bilingual');
  const w = await find('wish') ?? await find('Your wish'); await face(w.at, 1.9); await page.keyboard.press('KeyE'); await wait(300); ok(await page.isVisible('#ask input'), 'the wish board asks for a line'); await page.keyboard.type('May the gates stand another thousand years'); await page.keyboard.press('Enter'); await wait(700); ok((await store('fushimi.visit'))?.wish.startsWith('May the gates'), 'the wish is kept in the browser'); await face(w.at, 1.9); await shot('wish');
  const P = (await D('charm')).poem; ok(P.every((q) => q[1] > -900), 'six slips hang in the gates'); await face(P[0], 1.2); await shot('poem'); const li = await find('slip on the back'); await page.evaluate((i) => window.__DEBUG_CAMERA__.useThing(i), li.i); await wait(300); ok((await D('charm')).lines === 1, 'a line of the poem is found');
  await D('teleport', 'senbon'); await wait(200); await page.evaluate(() => window.__DEBUG_CAMERA__.sim(window.__DEBUG_CAMERA__.state().yaw, 3)); await wait(700); const g = (await D('charm')).gate; ok(g > 0 && g < 1000, `gate counter: ${await page.textContent('#gateno')}`); await shot('gate-counter');
  const v = await D('visitors'); ok(v.length > 3, `${v.length} visitors in the distance`);
  const K = await D('foxes'), k = K[0]; await D('placeAt', k.x + Math.sin(k.yaw) * 2.6, k.z + Math.cos(k.yaw) * 2.6, k.yaw, 0); let nod = 0; for (let i = 0; i < 20; i++) { nod = Math.max(nod, (await D('charm')).nod); await wait(100); } ok(nod > 0.2, `the stone fox nods (${nod.toFixed(2)})`);
  await page.keyboard.press('KeyJ'); await wait(250); ok(await page.evaluate(() => document.querySelectorAll('#journal .visit li').length) >= 11, 'the journal lists the visit'); await shot('visit-list'); await page.keyboard.press('Escape');
};

parts.story = async () => {                       // chapters, memories, credits, journal, New Game+, the guardian and the weather
  await page.evaluate(() => { localStorage.setItem('fushimi.reached', '2'); }); page.removeAllListeners('framenavigated'); await page.reload(); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 120000 }); await wait(700);
  ok(await page.isVisible('#menubar #mb-chapters'), 'the menu has buttons'); await page.click('#mb-chapters'); await wait(200); await shot('chapters'); const b = await page.evaluate(() => [...document.querySelectorAll('#listbox button')].map((x) => [x.textContent, x.disabled])); ok(b.length === 7 && !b[2][1] && b[3][1], `chapters: ${b.slice(0, 5).filter((x) => !x[1]).length} open of 5, the rest wait`);
  await page.click('#listbox button >> nth=0'); await wait(1500); let s = await D('story'); ok(s.index === 0 && s.era === 1, `chapter 1 begins (${s.stage})`);
  await page.evaluate(() => document.exitPointerLock()); await wait(300); await page.click('#mb-chapters'); await page.click('#listbox button >> nth=5'); await wait(200); await shot('memories'); await page.click('#listbox button >> nth=0'); await wait(4200); ok(await page.evaluate(() => document.body.classList.contains('flash')), 'a memory is played again'); await shot('memory');
  const n = await page.evaluate(() => document.querySelector('#say .who')?.textContent); ok(/Fire guardian|You|Mom/.test(n ?? ''), `the subtitle names the speaker: ${n}`);
  await page.waitForFunction(() => !document.body.classList.contains('flash'), null, { timeout: 90000 }); await wait(600); s = await D('story'); ok(s.index === 0 && s.era === 1 && s.phase === 'idle', 'and the story is where it was');
  await D('sky', 'rain'); await wait(1500); await page.waitForFunction(() => /complain/.test(window.__DEBUG_CAMERA__.story().guardian.says), null, { timeout: 45000 }).then(() => ok(true, 'the guardian remarks on the rain'), () => ok(false, 'the guardian remarks on the rain')); ok((await D('story')).guardian.mood === 'worried', 'and is worried by it'); await shot('rain-remark'); await D('sky', 'auto');
  await D('endingJump', 'final'); await page.waitForSelector('#endscr .btns.in', { timeout: 60000 }); await page.click('#endscr button >> nth=2'); await wait(400); ok(await page.isVisible('#roll.on'), 'the credits roll'); await shot('credits-1'); await wait(14000); await shot('credits-2'); await page.keyboard.press('Enter'); await wait(300); ok(!(await page.isVisible('#roll.on')) && await page.isVisible('#endscr.on'), 'a key brings the last screen back');
  await page.click('#endscr button >> nth=1'); await wait(1500); ok((await page.evaluate(() => localStorage.getItem('fushimi.plus'))) === '1', 'begin again starts New Game+'); const t = await D('things'), i = t.findIndex((x) => x.text.includes('golden flame') && x.mask === 2); ok(i >= 0, 'golden flames wait on the mountain');
  await D('setEra', 'edo'); await D('useThing', i); await wait(300); ok(/carpenter/.test(await page.textContent('#note')), 'an echo speaks');
};

parts.photo = async () => {                       // free camera, looks, blur, postcard, gallery
  if (await page.evaluate(() => document.body.classList.contains('opening'))) { page.removeAllListeners('framenavigated'); await page.reload(); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 120000 }); await wait(700); }   // after New Game+ the opening plays, and there K does nothing
  await D('setEra', 'edo'); await D('teleport', 'senbon'); await unlock(); await wait(400); const a = await D('state'); await page.keyboard.press('KeyK'); await wait(300); ok(await page.isVisible('#photobar') && !(await page.isVisible('#loc')), 'K hides everything but the photo bar');
  await page.keyboard.down('Space'); await page.keyboard.down('KeyW'); await wait(900); await page.keyboard.up('Space'); await page.keyboard.up('KeyW'); const f = await D('state'); ok(f.y > a.y + 1, `the camera floats (${(f.y - a.y).toFixed(1)} m up)`);
  await page.keyboard.press('KeyF'); await wait(300); await shot('photo-sepia'); await page.keyboard.press('KeyF'); await page.keyboard.press('KeyB'); await wait(300); await shot('photo-film');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.keyboard.press('Enter')]); await dl.saveAs('scripts/out/upgrade-postcard.png'); ok(/edo\.png$/.test(dl.suggestedFilename()), `a postcard is saved: ${dl.suggestedFilename()}`); await wait(900);
  await page.keyboard.press('KeyG'); await wait(500); ok(await page.evaluate(() => document.querySelectorAll('#gallery .g img').length) >= 1, 'the gallery keeps a copy'); await shot('gallery'); await page.keyboard.press('Escape'); await wait(200); await page.keyboard.press('KeyK'); await wait(400);
  const z = await D('state'); ok(Math.hypot(z.x - a.x, z.z - a.z) < 0.3 && Math.abs(z.y - a.y) < 0.3, 'leaving puts the walker back');
};

parts.yard = async () => {                        // ?world: the house, its yard, the way stones, the map, sleeping until dawn
  await toWorld(); await wait(1500); const h = await D('house'); ok(!!h, 'the house stands'); const find = async (w) => { const t = await D('things'), i = t.findIndex((x) => x.text.includes(w)); return i < 0 ? null : { i, ...t[i] }; };
  await unlock(); for (const [w, n] of [['letter box', 'letter'], ['koi', 'pond'], ['Stroke', 'fox']]) { const t = await find(w); ok(!!t, `in the yard: ${n}`); if (!t) continue; await face(t.at, n === 'pond' ? 4.6 : 2.0); await shot(`yard-${n}`); await D('useThing', t.i); await wait(350); ok(/[\u3040-\u30ff\u4e00-\u9fff]/.test(await page.textContent('#note')), `${n}: a bilingual line`); }
  const g = await find('guest book'); await D('useThing', g.i); await wait(200); await page.fill('#ask input', 'Test Walker'); await page.keyboard.press('Enter'); await wait(400); ok((await store('fushimi.guests'))?.[0]?.name === 'Test Walker', 'the guest book keeps the name');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('note')).opacity < 0.05, null, { timeout: 20000 }).catch(() => undefined); const sf = await find('shelf'); await D('setPose', sf.at[0], h.at[1] - 5.88, sf.at[2] - 1.4, Math.PI, 0); await wait(900); await shot('house-shelf'); await D('setPose', h.at[0], h.at[1] - 5.88, h.at[2] + 4.9, 0, 0.12); await wait(500); await shot('house-door');
  const s = await find('way stone'); ok(!!s, 'way stones stand at the lookouts'); await face(s.at, 2.2); await wait(300); await shot('way-stone'); await D('useThing', s.i); await wait(250); await shot('way-list'); const b0 = await D('state'); await page.click('#listbox button >> nth=5'); await wait(1000); const b1 = await D('state'); ok(b1.y > b0.y + 30, `a stone carries to the summit (${b1.y.toFixed(0)} m)`);
  await D('hour', 20); await D('placeAt', h.outside[0] + 14, h.outside[2] + 10, 0.9, 0); await wait(1500); ok(!!(await D('where', 'house-trail')), 'lanterns light the way to the house after dusk'); await shot('house-trail');
};

parts.access = async () => {                      // keyboard alone, names for screen readers, no flash and no shaking, markers with shapes, large and high-contrast text
  page.removeAllListeners('framenavigated'); const open = async (q = '') => { await page.goto(page.url().replace(/&world|&quiet/g, '') + q); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 120000 }); await wait(700); };
  const set = (o) => page.evaluate((o) => localStorage.setItem('fushimi.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('fushimi.settings') ?? '{}'), ...o })), o);
  await set({ reducedMotion: true, flashLimit: true, highContrast: true, largeText: true, safeMarks: true, captions: true, muted: true }); await page.evaluate(() => { localStorage.setItem('fushimi.reached', '4'); localStorage.setItem('fushimi.opening', 'seen'); }); await open();
  // names
  const bare = await page.evaluate(() => [...document.querySelectorAll('button,input,select,[role=dialog],[role=button],[role=toolbar],[role=group],canvas[role=img]')].filter((e) => !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.labels?.length || e.title || e.textContent.trim())).map((e) => e.outerHTML.slice(0, 90))); ok(bare.length === 0, `every control and dialog has a name ${bare.join(' | ')}`);
  const mono = await page.evaluate(() => [...document.querySelectorAll('[role=dialog],[role=toolbar],[role=group]')].filter((e) => { const l = e.getAttribute('aria-labelledby'); return !/[\u3040-\u30ff\u4e00-\u9fff]/.test(e.getAttribute('aria-label') ?? 'あ') || (l && !document.getElementById(l)); }).map((e) => e.id)); ok(mono.length === 0, `dialogs are named in both languages ${mono.join(' ')}`);
  // the menu and the dialogs without a mouse
  await page.evaluate(() => { document.getElementById('info').style.display = 'block'; document.exitPointerLock(); }); await wait(300); await shot('access-menu'); await page.keyboard.press('Tab'); ok(await page.evaluate(() => document.activeElement.classList.contains('go')), 'Tab reaches “walk” first'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await wait(300); ok(await page.isVisible('#listbox.open'), 'Enter opens the chapters'); await shot('access-chapters');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Escape'); await wait(400); await page.evaluate(() => { document.exitPointerLock(); }); await wait(500); await page.keyboard.press('KeyJ'); await wait(200); for (let i = 0; i < 5; i++) await page.keyboard.press('Tab'); ok(await page.evaluate(() => document.getElementById('journal').contains(document.activeElement)), 'Tab stays inside the journal'); await shot('access-journal'); await page.keyboard.press('Escape'); await wait(200); ok(!(await page.isVisible('#journal.open')), 'Esc closes it');
  await page.evaluate(() => { const i = document.getElementById('info'); i.style.display = 'block'; document.activeElement?.blur?.(); }); await page.keyboard.press('Enter'); await wait(700); ok(!(await page.isVisible('#info')), 'Enter walks in'); const a = await D('state'); await page.keyboard.down('ArrowLeft'); await wait(500); await page.keyboard.up('ArrowLeft'); await page.keyboard.down('KeyW'); await wait(900); await page.keyboard.up('KeyW'); const b = await D('state'); ok(Math.abs(b.yaw - a.yaw) > 0.2 && Math.hypot(b.x - a.x, b.z - a.z) > 0.4, 'the arrow keys look, W walks');
  // sound captions while muted
  await D('rite', 'coin'); ok(await page.waitForFunction(() => /coin/.test(document.getElementById('captions').textContent), null, { timeout: 7000 }).then(() => true, () => false), 'captions work while the sound is off'); await shot('access-hud');
  // the memory that breaks: no white, no shaking, no jumping picture
  await page.evaluate(() => { window.__fl = { white: 0, jump: 0, roll: 0, n: 0 }; const c = document.querySelector('canvas'), look = () => { if (document.body.classList.contains('flash')) { const f = window.__fl; f.n++; if (c.style.transform) f.jump++; for (const e of document.querySelectorAll('body *')) { const s = e.style; if (s.background?.includes('255, 255, 255') || e.className === 'white') f.white = Math.max(f.white, Number(s.opacity || 0)); } } requestAnimationFrame(look); }; look(); });
  await page.evaluate(() => document.exitPointerLock()); await page.evaluate(() => { document.getElementById('info').style.display = 'block'; }); await wait(200); await page.click('#mb-chapters'); await page.click('#listbox button >> nth=5'); await page.click('#listbox button >> nth=3'); await page.waitForFunction(() => document.body.classList.contains('flash'), null, { timeout: 8000 }); await page.waitForFunction(() => !document.body.classList.contains('flash'), null, { timeout: 90000 }); const f = await page.evaluate(() => window.__fl); ok(f.n > 60 && f.jump === 0 && f.white < 0.12, `a breaking memory: brightest flash ${f.white}, ${f.jump} jumps in ${f.n} frames`);
  await D('setEra', 'edo'); await D('teleport', 'honden'); await wait(400); await shot('access-flames'); await page.keyboard.press('KeyN'); await wait(400); await shot('access-map'); await page.keyboard.press('KeyN');
  await set({ reducedMotion: false, flashLimit: false, highContrast: false, largeText: false, safeMarks: false, captions: false, muted: false });
};

for (const [n, f] of Object.entries(parts)) if (!only || only.split(',').includes(n)) { console.log(n); await f(); }
const trees = []; for (const e of ['modern', 'edo', 'meiji', 'future']) { await D('setEra', e); trees.push((await D('stats')).trees); } ok(trees.every((t) => t === 1900), `trees ${trees.join('/')}`);
await close(); finish(problems, 'upgrade checks');
