#!/usr/bin/env node
/** node claude-kit/scripts/measure-making-of.mjs : draw calls, triangles and frame time per era (at Senbon Torii) on the real GPU, quality medium; prints JSON for the making-of page. */
import { openGame } from '../../scripts/browser.mjs';
const { page, hook: D, close } = await openGame({ quality: (process.argv.find((a) => a.startsWith('--quality=')) ?? '--quality=medium').slice(10), gpu: true, size: '1920x1080', extraArgs: process.argv.includes('--uncapped') ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [] });
await page.evaluate(() => document.getElementById('info')?.style.setProperty('display', 'none'));
const out = {};
for (const era of ['modern', 'edo', 'meiji', 'future']) {
  await D('setEra', era); const lms = await D('landmarks'); await D('teleport', lms.find((l) => l.includes('senbo')) ?? lms[0]); await page.waitForTimeout(6000);
  out[era] = await D('perf');
}
console.log(JSON.stringify(out)); await close();
