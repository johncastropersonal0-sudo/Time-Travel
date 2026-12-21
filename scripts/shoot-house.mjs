#!/usr/bin/env node
/** screenshots of the raised house: foot of the tower, doorway, kitchen, mother, window view -> scripts/out/house-*.png */
import { openGame } from './browser.mjs';
const { page, hook: D, close } = await openGame({ quality: 'low', fresh: true });
const base = page.url().split('?')[0];
page.removeAllListeners('framenavigated'); await page.goto(`${base}?quality=low&dyn=0&test&world`); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 }); await page.waitForTimeout(1500);
const h = await D('house'); console.log(JSON.stringify(h));
const shot = async (n) => { await page.waitForTimeout(900); await page.screenshot({ path: `scripts/out/house-${n}.png` }); };
await D('placeAt', h.outside[0], h.outside[2], Math.PI / 2); await shot('foot');
await D('placeAt', h.at[0] + 3.0, h.at[2] + 1.05, Math.PI / 2); await shot('door');
await D('placeAt', h.at[0] + 1.2, h.at[2] - 0.4, -0.2); await shot('kitchen');
await D('placeAt', h.at[0] - 0.2, h.at[2] + 0.1, -Math.PI); await shot('window');
await close();
