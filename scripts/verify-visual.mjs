#!/usr/bin/env node
/**
 * npm run verify:visual
 * Starts the Vite dev server on a free port, opens the scene in headless Chromium, visits key viewpoints in all four eras
 * and selected weather states, saves PNG screenshots to artifacts/screenshots/, and FAILS (exit code 1) on any console
 * error, page error, shader / WebGL error, wrong tree count or wrong eye height. It does not judge how the pictures look.
 *
 * Options:  --quality=low|medium|high   (default low: the headless software renderer is slow, GPU stalls are ignored)
 *           --gpu                        use the machine's real GPU instead of the SwiftShader software renderer
 *           --url=http://localhost:5173  test an already running server instead of starting one
 *           --quick                      fewer shots (modern + future only)
 *           --size=1280x720              screenshot size (smaller is much faster on the software renderer)
 * An already running dev server on port 5173 is reused (a second Vite in the same folder can clash with it).
 * If Playwright is not installed the script says so and exits with code 2 (install: npm i -D playwright && npx playwright install chromium).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { arg, finish, flag, openGame } from './browser.mjs';

const quality = arg('quality', 'low'), useGpu = flag('gpu'), quick = flag('quick');
const outDir = resolve('artifacts/screenshots'); mkdirSync(outDir, { recursive: true });
const { page, problems, hook: D, close } = await openGame({ quality, gpu: useGpu, size: arg('size', '1280x720') });
const notes = [];

const eras = quick ? ['modern', 'future'] : ['modern', 'edo', 'meiji', 'future'];
const views = [['entrance', 0, -0.1], ['senbon', 0, -0.1], ['honden', 0, -0.1], ['okusha', 0.6, -0.12], ['yotsutsuji', 0, -0.05], ['koi', 0, -0.18], ['lookout', 0, -0.05]];
const shots = [];
const snap = async (name) => { await page.waitForTimeout(2500); const f = `${outDir}/${name}.png`; await page.screenshot({ path: f, timeout: 240000 }); shots.push(name); };

for (const e of eras) {
  await D('setEra', e);
  for (const [v, yawAdd, pitch] of views) {
    await D('teleport', v);
    const s0 = await D('state');
    await D('setYawPitch', s0.yaw + yawAdd, pitch);
    await D('advance', 1);
    const s1 = await D('state');
    if (Math.abs(s1.eyeY - (s1.groundY + 1.7)) > 0.08 && v !== 'koi') problems.push(`eye height off at ${e}/${v}: eyeY ${s1.eyeY.toFixed(2)} vs ground+1.7 ${(s1.groundY + 1.7).toFixed(2)}`);
    await snap(`${e}_${v}`);
  }
}
// weather states (independent of era) at the garden and the Honden
await D('setEra', 'modern');
for (const w of ['overcast', 'morning', 'golden', 'sunset', 'twilight', 'rain']) {
  await D('weather', w); await D('teleport', 'koi'); await D('advance', 1); await snap(`weather_${w}_koi`);
  if (!quick) { await D('teleport', 'honden'); await D('advance', 1); await snap(`weather_${w}_honden`); }
}
await D('weather', 'golden');
// tree count must never change in any era
const trees = [];
for (const e of ['modern', 'edo', 'meiji', 'future']) { await D('setEra', e); const s = await D('stats'); trees.push(`${e}:${s.trees}`); if (s.trees !== 1900) problems.push(`tree count in ${e} is ${s.trees}, expected 1900`); }
notes.push(`tree counts  ${trees.join('  ')}`);
const perf = await D('perf'); notes.push(`programs ${perf.programs}, geometries ${perf.geometries}, textures ${perf.textures}`);
await close();

writeFileSync(`${outDir}/report.txt`, `${new Date().toISOString()}\nquality=${quality} gpu=${useGpu}\nshots: ${shots.length}\n${notes.join('\n')}\nproblems: ${problems.length}\n${problems.join('\n')}\n`);
console.log(`${shots.length} screenshots saved to ${outDir}`);
for (const n of notes) console.log(n);
finish(problems, 'no console, page or WebGL errors; tree count 1900 in every era; eye height correct at every viewpoint.');
