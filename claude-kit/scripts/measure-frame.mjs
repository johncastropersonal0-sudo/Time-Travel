#!/usr/bin/env node
/** node claude-kit/scripts/measure-frame.mjs [--quality=medium] : frame cost (ms) on the real GPU at four views, to compare before and after a change. 180 fps = 5.5 ms. */
import { arg, openGame } from '../../scripts/browser.mjs';
const { page, hook: D, close } = await openGame({ quality: arg('quality', 'medium'), gpu: true, size: '1920x1080', extraArgs: process.argv.includes('--uncapped') ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [] });
await page.evaluate(() => { for (const id of ['info']) document.getElementById(id)?.style.setProperty('display', 'none'); });
const views = [['summit', 'summit-looking-down', 0, 0.3], ['senbon', 'senbon', 0, -0.1], ['honden', 'honden', 0, -0.1], ['yotsutsuji', 'yotsutsuji', 0, -0.05]];
const out = [];
for (const [name, lm, turn, pitch] of views) {
  await D('setEra', 'modern'); const lms = await D('landmarks'); const id = lms.find((l) => l.includes(name.slice(0, 5))) ?? lms[0]; await D('teleport', id);
  const s = await D('state'); await D('setYawPitch', s.yaw + turn, pitch);
  if (name === 'summit') { await D('placeAt', s.x, s.z, s.yaw, 0.0); await D('setFly', true); await D('setYawPitch', s.yaw, -0.25); }
  await page.waitForTimeout(6000); const p = await D('perf'); out.push(`${id.padEnd(12)} avg ${p.avgMs.toFixed(2)} ms  render ${p.renderMs.toFixed(2)}  cpu ${p.cpuMs.toFixed(2)}  worst1% ${p.low1Ms.toFixed(2)}`);
}
console.log(out.join('\n')); await close();
