#!/usr/bin/env node
/** a screenshot of the house marker (beam and pointer) from the start of ?world and from 60 m away: scripts/out/marker-*.png */
import { openGame } from './browser.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('scripts/out', { recursive: true });
const { page, hook: D, close } = await openGame({ quality: 'low', fresh: true });
const base = page.url().split('?')[0];
page.removeAllListeners('framenavigated'); await page.goto(`${base}?quality=low&dyn=0&test&world`); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 }); await page.waitForTimeout(1500);
const h = await D('house');
await page.screenshot({ path: 'scripts/out/marker-start.png' });
console.log('start pointer:', await page.evaluate(() => [...document.querySelectorAll('div')].find((d) => /House \d+ m/.test(d.textContent) && d.children.length === 0)?.textContent ?? 'none'));
await D('placeAt', h.at[0] - 60, h.at[2], -Math.PI / 2); await page.waitForTimeout(900);
await page.screenshot({ path: 'scripts/out/marker-far.png' });
console.log('far pointer:', await page.evaluate(() => [...document.querySelectorAll('div')].find((d) => /House \d+ m/.test(d.textContent) && d.children.length === 0)?.textContent ?? 'none'));
await D('placeAt', h.outside[0], h.outside[2], Math.PI / 2); await page.waitForTimeout(900);
console.log('at the door pointer visible:', await page.evaluate(() => [...document.querySelectorAll('div')].some((d) => /House \d+ m/.test(d.textContent) && d.children.length === 0 && d.style.display !== 'none')));
await close();
