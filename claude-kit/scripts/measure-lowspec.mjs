#!/usr/bin/env node
/**
 * node claude-kit/scripts/measure-lowspec.mjs [--cpu=4] [--size=1280x720] : a stand-in for a weak computer. The CPU is slowed by --cpu times (Chrome DevTools CPU throttling),
 * the picture is smaller, and for each quality tier it records the time to load, the average frame, the 1% low (the stats overlay, key P, must be open: it is computed only then)
 * and the JS heap, in all four eras at Senbon Torii. Prints JSON. It is a simulation: the GPU is the real one of this machine, so a real weak GPU will be slower.
 */
import { arg, openGame } from '../../scripts/browser.mjs';
const CPU = Number(arg('cpu', '4')), SIZE = arg('size', '1280x720'), out = [];
for (const quality of ['low', 'medium']) {
  const { page, hook: D, close } = await openGame({ quality, gpu: true, size: SIZE });
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const t0 = Date.now(); page.removeAllListeners('framenavigated'); await page.reload(); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 600000 }); const loadS = (Date.now() - t0) / 1000;
  await page.evaluate(() => document.getElementById('info')?.style.setProperty('display', 'none')); await page.keyboard.press('KeyP');
  for (const era of ['edo', 'meiji', 'modern', 'future']) {
    await D('setEra', era); await D('teleport', 'senbon'); await page.waitForTimeout(7000);
    const p = await D('perf'), heap = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
    out.push({ quality, era, cpu: CPU, size: SIZE, loadS: +loadS.toFixed(1), avgMs: +p.avgMs.toFixed(1), fps: Math.round(1000 / p.avgMs), low1Ms: +p.low1Ms.toFixed(1), low1Fps: p.low1Ms ? Math.round(1000 / p.low1Ms) : null, heapMB: heap, textureMB: Math.round(p.textureMB) });
  }
  await close();
}
console.log(JSON.stringify(out));
