#!/usr/bin/env node
/** node claude-kit/scripts/ablate-frame.mjs [--view=senbon] : switches one part off at a time (uncapped, real GPU) and prints the frame time. Shows what costs the most. */
import { arg, openGame } from '../../scripts/browser.mjs';
const { page, hook: D, close } = await openGame({ quality: arg('quality', 'medium'), gpu: true, size: '1920x1080', extraArgs: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
await page.evaluate(() => document.getElementById('info')?.style.setProperty('display', 'none'));
await D('setEra', 'modern'); await D('adaptive', false); await D('teleport', arg('view', 'senbon')); await page.waitForTimeout(1500);
const ms = async () => { await page.waitForTimeout(4500); const p = await D('perf'); return p.avgMs; };
const rows = [], base = await ms(); rows.push(['baseline', base]);
const top = (await D('breakdown', 14)).map((b) => b.name);
for (const f of ['shadow', 'bloom', 'rays', 'ao']) { await D('fx', f, false); await page.waitForTimeout(3000); rows.push([`${f} off`, await ms()]); await D('fx', f, true); await page.waitForTimeout(3000); }
for (const n of top) { await D('show', n, false); rows.push([`hide ${n}`, await ms()]); await D('show', n, true); }
await D('show', 'terrain', false); rows.push(['hide terrain', await ms()]);
console.log(rows.map(([k, v]) => `${k.padEnd(30)} ${v.toFixed(1).padStart(6)} ms  ${(v - base >= 0 ? '+' : '') + (v - base).toFixed(1)}`).join('\n')); await close();
