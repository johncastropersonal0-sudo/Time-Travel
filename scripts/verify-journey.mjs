#!/usr/bin/env node
/**
 * npm run verify:journey
 * Watches the opening of a new game and skips it once, then plays the whole journey with the keyboard: stands in front of every clue, presses E, works every machine, and waits for the
 * time travel it starts. FAILS (exit code 1) if a sealed machine moves, a clue cannot be read, a stage does not end in the next
 * era, the number of standing gates is wrong, the progress is not saved, or the game reports an error. Then it travels back and
 * forth in quick succession and checks that nothing is left half built and nothing piles up in memory.
 *
 * Options:  --quality=low|medium|high   (default low)
 *           --software                  software renderer instead of the real GPU (very slow)
 *           --url=http://localhost:5173 test an already running server instead of starting one
 */
import { arg, finish, flag, openGame } from './browser.mjs';

const { page, problems, hook: D, close } = await openGame({ quality: arg('quality', 'low'), gpu: !flag('software'), size: arg('size', '960x540'), fresh: true });
const fail = (m) => { problems.push(m); console.log('  FAIL', m); };
const wait = (ms) => page.waitForTimeout(ms);
const LONG = flag('software') ? 900000 : 90000;

/** Stand `dist` metres in front of `at` and look straight at it. */
const face = async (at, yaw, dist) => { await D('placeAt', at[0] + Math.sin(yaw) * dist, at[2] + Math.cos(yaw) * dist, yaw, 0); await wait(60); await turn(at); };
const turn = async (at) => { const s = await D('state'), dx = at[0] - s.x, dz = at[2] - s.z; await D('setYawPitch', Math.atan2(-dx, -dz), Math.atan2(at[1] - s.eyeY, Math.hypot(dx, dz))); await wait(180); };
const press = async () => { await page.keyboard.press('KeyE'); await wait(160); };
const settled = () => page.waitForFunction(() => !window.__DEBUG_CAMERA__.eraState().active, null, { timeout: LONG });
const checkGates = async (where) => { const g = await D('gates'), { era } = await D('eraState'); if (g.drawn !== g.expected[era]) fail(`${where}: ${g.drawn} gates stand, ${g.expected[era]} expected`); return g.drawn; };

// the instructions panel comes first; the title of the stage waits until it is closed
const on = (id) => page.evaluate((id) => { const e = document.getElementById(id); return !!e && +getComputedStyle(e).opacity > 0.9 && getComputedStyle(e).display !== 'none'; }, id);
if (await on('card')) fail('the stage title shows behind the instructions panel');
const enter = async () => { await page.mouse.click(480, 270); await page.waitForFunction(() => !document.body.classList.contains('menu'), null, { timeout: 5000 }).catch(() => fail('a click does not start the game')); };
const opening = async () => (await D('story')).opening, over = (ms) => page.waitForFunction(() => !window.__DEBUG_CAMERA__.story().opening, null, { timeout: ms });
/** metres walked with W held for a moment, and whether the mouse and the jump work */
const walked = async () => { const a = await D('state'); await page.keyboard.down('KeyW'); await wait(1200); await page.keyboard.up('KeyW'); const b = await D('state'); return Math.hypot(b.x - a.x, b.z - a.z); };
const free = async (after) => {
  const m = await walked(); if (m < 1) fail(`after the opening was ${after} W moves only ${m.toFixed(2)} m`);
  const a = await D('state'); await page.mouse.move(300, 300); await page.mouse.move(420, 300); await wait(200); const b = await D('state'); if (a.yaw === b.yaw) fail(`after the opening was ${after} the mouse does not turn the view`);
  await page.keyboard.press('Space'); await wait(120); if ((await D('state')).grounded) fail(`after the opening was ${after} Space does not jump`); await wait(1200);
  if (await page.evaluate(() => document.body.classList.contains('opening') || getComputedStyle(document.getElementById('lids')).display !== 'none')) fail(`after the opening was ${after} it still covers the screen`);
};
// a new game starts with the opening: controls locked, it ends by itself, it can be skipped, and both leave the player free
if (!(await opening())) fail('a new game does not start with the opening');
await enter();
if (await page.evaluate(() => localStorage.getItem('fushimi.progress'))) fail('the game is saved before the opening is over: a reload would skip it');
{ const m = await walked(), w = (await D('weather')).id; await page.keyboard.press('KeyV'); await page.keyboard.press('KeyR'); await wait(100); if (m > 0.01 || (await D('weather')).id !== w) fail('the controls are not locked during the opening'); }
// the name: the box opens after the player's "My name is…"; the game must not hear the keys typed into it; the mouse comes back when it closes
const boxOn = () => page.evaluate(() => document.getElementById('namebox')?.classList.contains('on') ?? false);
const answer = async (name) => {
  await page.waitForFunction(() => document.getElementById('namebox')?.classList.contains('on'), null, { timeout: LONG }).catch(() => fail('the name box does not open'));
  if (name === '') { await page.click('#namebox button:not(.ok)'); }
  else {
    const w = (await D('weather')).id; await page.click('#namebox input'); await page.keyboard.type(name, { delay: 20 });
    if ((await page.inputValue('#namebox input')) !== name) fail('the name field did not get every key that was typed'); if ((await D('weather')).id !== w) fail('a key typed in the name box reached the game (weather changed)');
    await page.keyboard.press('Enter');
  }
  await page.waitForFunction(() => !document.getElementById('namebox').classList.contains('on'), null, { timeout: 5000 }).catch(() => fail('the name box does not close'));
  if (await page.evaluate(() => getComputedStyle(document.getElementById('info')).display !== 'none')) fail('the instructions panel opened behind the name box');
};
const t0 = Date.now(), heard = new Set(); let named = false;
while (await opening() && Date.now() - t0 < LONG) { if (!named && await boxOn()) { named = true; await answer('Hana-VLMOHRQ'); } heard.add((await D('story')).guardian.says); await wait(250); }
if (!named) fail('the opening ended without asking for the name');
if ((await page.evaluate(() => localStorage.getItem('fushimi.name'))) !== 'Hana-VLMOHRQ') fail('the typed name is not kept in the browser');
if (await opening()) fail('the opening does not end'); else console.log(`  the opening ends by itself after ${((Date.now() - t0) / 1000).toFixed(0)} s, ${heard.size - 1} sentences`);
await free('finished');
await page.keyboard.press('KeyO'); await page.click('#s-restart'); await enter();
if (!(await opening())) fail('restarting the journey does not start the opening');
await wait(1500); await page.keyboard.press('Enter'); await over(1000).catch(() => fail('Enter does not skip the opening')); await answer('Aoi Tanaka'); await free('skipped');   // skipping still asks the name console.log('  the opening can be skipped; walking, looking and jumping work after both');
if (!(await page.evaluate(() => localStorage.getItem('fushimi.progress')))) fail('the new game is not saved after the opening');
// the fire guardian gives three different hints on H, and one by itself after half a minute without progress
const guardian = async () => (await D('story')).guardian, ask = async () => { await page.keyboard.press('KeyH'); await wait(200); return guardian(); };
await page.waitForFunction(() => +getComputedStyle(document.getElementById('card')).opacity > 0.9, null, { timeout: LONG }).catch(() => fail('the stage title never shows'));

const plan = await D('plan'), stands = await D('stands'), machines = new Set(plan.map((x) => x.machine));
{
  const help = [];
  for (let i = 0; i < 12 && help.length < 3; i++) { const { says } = await ask(); if (says && says !== help.at(-1)) help.push(says); }
  if (new Set(help).size !== 3) fail(`H gives ${new Set(help).size} different hints, 3 expected`);
  const on1 = await page.textContent('#say'); await page.keyboard.press('KeyL'); await wait(200); const off = await page.textContent('#say'); await page.keyboard.press('KeyL');
  if (!/[ぁ-ん]/.test(on1) || /[ぁ-ん]/.test(off)) fail('L does not switch the Japanese on and off');
}
for (const [n, stage] of plan.entries()) {
  const next = plan[(n + 1) % plan.length], s = await D('story'), machine = stands.find((x) => x.id === stage.machine);
  if (s.stage !== stage.id || s.era !== stage.era) fail(`expected ${stage.id} in era ${stage.era}, found ${s.stage} in era ${s.era}`);
  if (n === 1) await page.waitForFunction(() => window.__DEBUG_CAMERA__.story().guardian.says, null, { timeout: LONG }).then(() => console.log('  the guardian gives a hint by itself')).catch(() => fail('no hint although nothing happened for half a minute'));
  if (stage.clues.length) { await face(s.parts[0], machine.yaw, 2.4); await press(); if ((await D('story')).phase !== 'idle' || JSON.stringify((await D('story')).state) !== JSON.stringify(s.state)) fail(`${stage.machine} moved while still sealed`); }
  for (const c of s.clues) { await face(c.at, stands.find((x) => x.id === c.id).yaw, 1.9); await press(); if (!(await D('story')).found.includes(c.id)) fail(`could not read ${c.id}`); }
  await face(s.parts[0], machine.yaw, 2.4);
  if (stage.id === 'stage-edo') {                                          // a lever pulled for nothing and left: the guardian says so after a few seconds and gives a hint
    const { parts } = await D('story'); await turn(parts[1]); await press();
    await page.waitForFunction(() => window.__DEBUG_CAMERA__.story().guardian.mood === 'worried' && window.__DEBUG_CAMERA__.story().guardian.says, null, { timeout: 15000 }).catch(() => fail('a wrong setting left standing brings no worried hint'));
    await turn(parts[1]); await press();                                      // pulled back: the same as before
    if (JSON.stringify((await D('story')).state) !== JSON.stringify(s.state)) fail('pulling a lever twice does not undo it');
  }
  for (const part of stage.solution) { const { parts } = await D('story'); await face(parts[part], machine.yaw, 2.2); await press(); }   // each part is walked up to: the broken pieces lie metres away
  if (n < plan.length - 1 && next.era !== stage.era) await page.waitForFunction(() => window.__DEBUG_CAMERA__.eraState().active, null, { timeout: LONG }).catch(() => fail(`${stage.machine} started no time travel`));
  const lastStage = n === plan.length - 1;
  if (lastStage) {                                                          // the end of the journey is the ending, not the first stage again
    await page.waitForFunction(() => window.__DEBUG_CAMERA__.story().ending === 'portal', null, { timeout: LONG }).catch(() => fail(`${stage.id} did not open the portal of the ending`));
    const kept = await page.evaluate(() => [JSON.parse(localStorage.getItem('fushimi.progress') ?? 'null')?.stage, localStorage.getItem('fushimi.ending')]);
    if (kept[0] !== stage.id || kept[1] !== 'pending') fail(`during the ending the save says ${kept}, expected [${stage.id},pending]`);
    await D('endingJump', 'final'); await page.waitForSelector('#endscr .btns.in', { timeout: 60000 }).catch(() => fail('the last screen shows no buttons'));
    { const [big, mark, lan] = await page.evaluate(() => [document.querySelector('#endscr .name .carved')?.textContent, document.querySelector('#endscr .name .roman')?.textContent, document.querySelectorAll('#endscr figcaption')[4]?.textContent ?? '']);
      if (big !== 'Aoi Tanaka' || mark !== '光' || !lan.includes('Aoi Tanaka')) fail(`the last screen does not carry the player's name: "${big}" "${mark}" "${lan.slice(0, 40)}"`); }
    if ((await page.evaluate(() => localStorage.getItem('fushimi.ending'))) !== 'done') fail('the last screen did not save "done"');
    await page.click('#endscr button >> nth=1');                              // Begin again
    await page.waitForFunction((id) => window.__DEBUG_CAMERA__.story().stage === id, next.id, { timeout: LONG }).catch(() => fail('Begin again did not go back to the first stage'));
    if ((await page.evaluate(() => localStorage.getItem('fushimi.name'))) !== null) fail('Begin again kept the old name');
    await enter(); await wait(1500); await page.keyboard.press('Enter'); await over(3000).catch(() => fail('the opening of the new game was not skipped')); await answer('');   // "I do not remember"
    if ((await page.evaluate(() => localStorage.getItem('fushimi.name'))) !== null) fail('"I do not remember" kept a name');
    if ((await page.evaluate(() => localStorage.getItem('fushimi.ending'))) !== null) fail('Begin again left the ending state behind');
  } else {
    await page.waitForFunction((id) => { const t = window.__DEBUG_CAMERA__.story(); return t.stage === id && t.phase === 'idle'; }, next.id, { timeout: LONG }).catch(() => fail(`${stage.id} did not lead to ${next.id}`));
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fushimi.progress') ?? 'null')?.stage);
    if (saved !== next.id) fail(`saved stage is ${saved}, expected ${next.id}`);
  }
  console.log(`  ${stage.id} (${s.clues.length} clues, ${stage.machine}) -> ${next.id}: ${await checkGates(next.id)} gates stand`);
}

// the side path: the koi garden and the lookout can be walked to from the entrance in every era
for (const e of [0, 1, 2, 3]) for (const g of await D('reach', e)) if (g.d > (g.id === 'koi' ? 6.5 : machines.has(g.id) ? 2 : 1)) fail(`${g.id} cannot be reached on foot in era ${e} (${g.d} m away)`);
console.log('  every clue, machine, the koi garden and the lookout can be reached on foot in all four eras');

// hurried and reversed travel: every request lands, gates never drift, nothing is left behind
const once = async () => { for (const e of [1, 0, 2, 3, 0, 1, 2, 1, 3, 2, 0, 3, 1, 0]) { await D('travelTo', e); await D('advance', 0.3 + ((e * 7 + 3) % 5) * 1.4); } await D('advance', 20); await settled(); };
await once(); await checkGates('after hurried travel'); await wait(300);
const before = await D('perf'); await once(); await wait(300); const after = await D('perf');
if ((await D('eraState')).era !== 0) fail('hurried travel did not end in the era asked for last');
for (const k of ['programs', 'geometries', 'textures']) if (after[k] > before[k] + 2) fail(`${k} pile up: ${before[k]} -> ${after[k]}`);
console.log(`  hurried travel: ${await checkGates('after more hurried travel')} gates stand, geometries ${before.geometries} -> ${after.geometries}, textures ${before.textures} -> ${after.textures}, programs ${before.programs} -> ${after.programs}`);
await close();
finish(problems, 'every stage can be finished with the keyboard, each machine starts its own time travel, gates match the era, nothing leaks.');
