#!/usr/bin/env node
/**
 * npm run verify:start : the launch page's "Explore the mountain" door opens the game with ?start=<era>.
 * Checks: a new player starts at that era's stage (and the opening plays); the address is cleaned so a reload keeps the progress;
 * a saved player is moved to the asked stage and a reload keeps it; an unknown value or the last stage is ignored; trees stay 1900.
 */
import { arg, finish, flag, openGame } from './browser.mjs';
const { page, hook: D, problems, close } = await openGame({ quality: arg('quality', 'low'), gpu: !flag('software'), fresh: true });
const base = page.url().split('?')[0], q = (extra) => `${base}?quality=low&dyn=0&test${extra}`;
const load = async (extra) => { page.removeAllListeners('framenavigated'); await page.goto(q(extra)); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 }); await page.waitForTimeout(1200); return D('story'); };
const stage = (s) => s?.stage ?? s?.id ?? JSON.stringify(s).slice(0, 80);
const ok = (cond, msg) => { if (!cond) problems.push(msg); console.log(cond ? '  ok  ' : '  FAIL', msg); };

await page.evaluate(() => localStorage.clear());
for (const [v, want, eraIdx] of [['edo', 'stage-edo', 1], ['meiji', 'stage-meiji', 2], ['future', 'stage-future', 3], ['modern', 'stage-modern', 0]]) {
  await page.evaluate(() => localStorage.clear());
  const s = await load(`&start=${v}`), e = await D('eraState');
  ok(stage(s) === want, `new player, ?start=${v}: stage is ${stage(s)} (want ${want})`);
  ok(e.era === eraIdx, `new player, ?start=${v}: era is ${e.era} (want ${eraIdx})`);
  ok(!page.url().includes('start='), `?start=${v}: the address is cleaned (${page.url().replace(base, '')})`);
}
// a saved player: moved to the asked stage, and a reload (no parameter) keeps it
await page.evaluate(() => localStorage.setItem('fushimi.progress', '{"journey":"closed-circle","stage":"stage-modern","found":[]}'));
let s = await load('&start=meiji'); ok(stage(s) === 'stage-meiji', `saved player, ?start=meiji: stage is ${stage(s)}`);
s = await load(''); ok(stage(s) === 'stage-meiji', `reload without the parameter keeps it: ${stage(s)}`);
// ignored: unknown value, and the ending stage
s = await load('&start=nonsense'); ok(stage(s) === 'stage-meiji', `?start=nonsense is ignored: ${stage(s)}`);
s = await load('&start=return'); ok(stage(s) === 'stage-meiji', `?start=return (the ending) is ignored: ${stage(s)}`);
const trees = []; for (const e of ['modern', 'edo', 'meiji', 'future']) { await D('setEra', e); const st = await D('stats'); trees.push(st.trees); if (st.trees !== 1900) problems.push(`tree count in ${e} is ${st.trees}`); }
await close();
finish(problems, `?start=<era> begins the story at that era, cleans the address, keeps saved progress on reload and ignores bad values; trees ${trees.join('/')}.`);
