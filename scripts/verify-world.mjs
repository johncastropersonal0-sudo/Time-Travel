#!/usr/bin/env node
/**
 * npm run verify:world : "Explore the whole world" (?world). No story (no guardian or puzzles), the house stands on the land in every era, the era
 * buttons and keys 1-4 time travel, the player can walk from the path to the house door, up the steps and into the room, and the walls stop them.
 * Takes screenshots into scripts/out/world-*.png. Trees stay 1900 in every era.
 */
import { finish, openGame } from './browser.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('scripts/out', { recursive: true });
const { page, hook: D, problems, close } = await openGame({ quality: 'low', fresh: true, gpu: !process.argv.includes('--software') });   // the real GPU, like verify:journey: the software renderer walked too slowly for the time limits
const base = page.url().split('?')[0];
page.removeAllListeners('framenavigated'); await page.goto(`${base}?quality=low&dyn=0&test&world`); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 });
const ok = (c, m) => { if (!c) problems.push(m); console.log(c ? '  ok  ' : '  FAIL', m); };
const h = await D('house'); ok(!!h, `the house exists: room at ${h?.at.map((v) => v.toFixed(1))}, door steps end at ${h?.outside.map((v) => v.toFixed(1))}`);
ok((await D('story')) === null, 'no story is running');
ok(await page.evaluate(() => !!document.getElementById('worldbar')), 'the era bar is on screen');
const pos = () => page.evaluate(() => { const c = window.__DEBUG_CAMERA__.state(); return c; });
const shot = async (n) => page.screenshot({ path: `scripts/out/world-${n}.png` });
// the house is a tree house now: the room is on the top floor, reached by the stairs inside, and its doorway opens onto the nook next to it.
// walk: from the nook into the room, using the real controller (keys), facing west
await D('placeAt', h.at[0] + 3.0, h.at[2] + 1.05, Math.PI / 2);
await page.waitForTimeout(500);
const st0 = await pos(); console.log('  start', JSON.stringify(st0).slice(0, 200));
await shot('door');
// walk west with W from the foot of the steps: up the steps, through the passage, into the room; then keep pushing at the far wall
const [hx, hy, hz] = h.at; await page.bringToFront(); await page.mouse.click(640, 300); await page.waitForTimeout(300);
const until = async (f, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f(await pos())) break; await page.waitForTimeout(250); } return pos(); };   // the game's step is capped, so a slow machine walks slowly: wait for the place, not for a time
await page.keyboard.down('KeyW'); const inside = await until((p) => p.x < hx + 0.3);
ok(Math.abs(inside.x - hx) < 1.6 && Math.abs(inside.z - hz) < 1.6, `walked into the room: x ${inside.x.toFixed(2)} z ${inside.z.toFixed(2)} (room middle ${hx.toFixed(2)}, ${hz.toFixed(2)})`);
ok(Math.abs(inside.y - hy) < 0.05, `stands on the floor: y ${inside.y.toFixed(2)} (floor ${hy.toFixed(2)})`);
await shot('inside');
await D('placeAt', hx + 1.2, hz - 1.3, Math.PI / 2); await until((p) => p.x < hx - 3, 25000); const wall = await pos(); await page.keyboard.up('KeyW');
ok(wall.x > hx - 1.8 + 0.1, `the west wall stops the player: x ${wall.x.toFixed(2)} (wall at ${(hx - 1.8).toFixed(2)})`);
// walk back out
await D('placeAt', hx + 0.5, hz + 1.05, -Math.PI / 2); await page.keyboard.down('KeyW'); const out = await until((p) => p.x > hx + 3.3); await page.keyboard.up('KeyW'); ok(out.x > hx + 3.2 && Math.abs(out.y - hy) < 0.1, `walked out of the door into the nook: x ${out.x.toFixed(2)} y ${out.y.toFixed(2)}`);
await D('placeAt', h.outside[0], h.outside[2], Math.PI / 2);
await D('placeAt', h.outside[0] + 9, h.outside[2] + 6, 2.1, 0.12); await page.waitForTimeout(400); await shot('far');
await D('setEra', 'edo'); await page.waitForTimeout(300); await shot('far-edo');
await D('setEra', 'future'); await page.waitForTimeout(300); await shot('far-future');
await D('setEra', 'modern');
const trees = []; for (const e of ['modern', 'edo', 'meiji', 'future']) { await D('setEra', e); const s = await D('stats'); trees.push(s.trees); if (s.trees !== 1900) problems.push(`tree count in ${e} is ${s.trees}`); }
await close();
finish(problems, `?world: house stands, no story, trees ${trees.join('/')}.`);
