#!/usr/bin/env node
/**
 * npm run verify:journey
 * Plays the whole journey with the keyboard: stands in front of every clue, presses E, works every machine, and waits for the
 * time travel it starts. FAILS (exit code 1) if a sealed machine moves, a clue cannot be read, a stage does not end in the next
 * era, the number of standing gates is wrong, the progress is not saved, or the game reports an error. Then it travels back and
 * forth in quick succession and checks that nothing is left half built and nothing piles up in memory.
 *
 * Options:  --quality=low|medium|high   (default low)
 *           --software                  software renderer instead of the real GPU (very slow)
 *           --url=http://localhost:5173 test an already running server instead of starting one
 */
import { arg, finish, flag, openGame } from './browser.mjs';

const { page, problems, hook: D, close } = await openGame({ quality: arg('quality', 'low'), gpu: !flag('software'), size: arg('size', '960x540') });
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
await page.mouse.click(480, 270); await page.waitForFunction(() => !document.body.classList.contains('menu'), null, { timeout: 5000 }).catch(() => fail('a click does not start the game'));
// the fire guardian greets a new visitor, gives three different hints on H, and one by itself after half a minute without progress
const guardian = async () => (await D('story')).guardian, ask = async () => { await page.keyboard.press('KeyH'); await wait(200); return guardian(); };
if (!(await guardian()).says) fail('the guardian does not speak at the start of a new game');
await page.waitForFunction(() => +getComputedStyle(document.getElementById('card')).opacity > 0.9, null, { timeout: LONG }).catch(() => fail('the stage title never shows'));

const plan = await D('plan'), stands = await D('stands');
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
  if (stage.id === 'stage-edo') {                                          // a wrong bell: the guardian says so and gives a hint
    const { parts } = await D('story'); await turn(parts[1]); await press(); const g = await guardian();
    if (!g.says || g.mood !== 'worried') fail(`after a wrong bell the guardian is ${g.mood} and says "${g.says}"`);
  }
  for (const part of stage.solution) { const { parts } = await D('story'); await turn(parts[part]); await press(); }
  if (next.era !== stage.era) await page.waitForFunction(() => window.__DEBUG_CAMERA__.eraState().active, null, { timeout: LONG }).catch(() => fail(`${stage.machine} started no time travel`));
  await page.waitForFunction((id) => { const t = window.__DEBUG_CAMERA__.story(); return t.stage === id && t.phase === 'idle'; }, next.id, { timeout: LONG }).catch(() => fail(`${stage.id} did not lead to ${next.id}`));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fushimi.progress') ?? 'null')?.stage);
  if (saved !== next.id) fail(`saved stage is ${saved}, expected ${next.id}`);
  console.log(`  ${stage.id} (${s.clues.length} clues, ${stage.machine}) -> ${next.id}: ${await checkGates(next.id)} gates stand`);
}

// the side path: the koi garden and the lookout can be walked to from the entrance in every era
for (const e of [0, 1, 2, 3]) for (const g of await D('reach', e)) if (g.d > (g.id === 'koi' ? 6.5 : 1)) fail(`${g.id} cannot be reached on foot in era ${e} (${g.d} m away)`);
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
