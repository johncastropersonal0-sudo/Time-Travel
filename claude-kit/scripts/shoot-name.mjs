#!/usr/bin/env node
/** node claude-kit/scripts/shoot-name.mjs : pictures of the name box, the last gate with three names (short, long, Japanese) and the last screen -> claude-kit/name/renders/ */
import { mkdirSync } from 'node:fs';
import { openGame } from '../../scripts/browser.mjs';
const OUT = 'claude-kit/name/renders'; mkdirSync(OUT, { recursive: true });
const { page, problems, hook: D, close } = await openGame({ quality: 'low', gpu: true, size: '1280x720', fresh: true });
const wait = (ms) => page.waitForTimeout(ms);
page.removeAllListeners('framenavigated');                      // our own reloads are fine
const hide = '#stage,#card,#year,#loc,#cross,#prompt,#hud{display:none!important}';
await page.mouse.click(640, 360);
await page.waitForSelector('#namebox.on', { timeout: 150000 });
await page.fill('#namebox input', ''); await page.screenshot({ path: `${OUT}/name-box-empty.png` });
await page.click('#namebox input'); await page.keyboard.type('Aoi', { delay: 20 }); await page.screenshot({ path: `${OUT}/name-box.png` });
await page.keyboard.press('Enter'); await wait(1500);
await page.screenshot({ path: `${OUT}/after-name-slip.png` });

const face = async (at, yaw, dist) => { await D('placeAt', at[0] + Math.sin(yaw) * dist, at[2] + Math.cos(yaw) * dist, yaw, 0); await wait(60); const s = await D('state'), dx = at[0] - s.x, dz = at[2] - s.z; await D('setYawPitch', Math.atan2(-dx, -dz), Math.atan2(at[1] - s.eyeY, Math.hypot(dx, dz))); await wait(180); };
const press = async () => { await page.keyboard.press('KeyE'); await wait(160); };
for (const [file, name] of [['gate-short', 'Aoi'], ['gate-long', 'Hana-Sakura-Tanaka-Kobayashi'], ['gate-japanese', '山田 太郎']]) {
  await page.evaluate((n) => { localStorage.setItem('fushimi.name', n.slice(0, 16)); localStorage.setItem('fushimi.progress', '{"journey":"closed-circle","stage":"stage-return","found":[]}'); localStorage.removeItem('fushimi.ending'); }, name);
  await page.reload(); await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 300000 }); await wait(1500);
  await page.addStyleTag({ content: hide }); await page.evaluate(() => document.getElementById('info')?.style.setProperty('display', 'none'));
  const plan = (await D('plan')).at(-1), stands = await D('stands'), s = await D('story'), machine = stands.find((x) => x.id === plan.machine);
  for (const c of s.clues) { await face(c.at, stands.find((x) => x.id === c.id).yaw, 1.9); await press(); }
  await face(s.parts[0], machine.yaw, 2.4);
  for (const part of plan.solution) { const { parts } = await D('story'); await face(parts[part], machine.yaw, 2.2); await press(); }
  await wait(500);
  for (const [tag, off] of [['a', -0.75], ['b', 0.75]]) {                    // from the side, so the guardian does not hang in front of the plaque
    const at = s.parts[0], yaw = machine.yaw + off, d = 1.9; await D('placeAt', at[0] + Math.sin(yaw) * d, at[2] + Math.cos(yaw) * d, yaw, 0); await wait(1800);
    const q = await D('state'), dx = at[0] - q.x, dz = at[2] - q.z; await D('setYawPitch', Math.atan2(-dx, -dz), 0.12); await wait(900);
    await page.screenshot({ path: `${OUT}/${file}-${tag}.png` });
  }
}
await D('endingJump', 'final'); await page.waitForSelector('#endscr .btns.in', { timeout: 60000 }); await wait(500);
await page.screenshot({ path: `${OUT}/last-screen.png` });
await close(); if (problems.length) { console.error(problems.slice(0, 10).join('\n')); process.exit(1); } console.log('done');
