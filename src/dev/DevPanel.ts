import type * as THREE from 'three';
import type { EraTransitionManager, LightingRig } from '../era/Era';
import type { EraId } from '../materials/Weathering';
import { ERA_DATA } from '../era/EraData';
import { JOURNEY } from '../packs/registry';
import type { Controller } from '../player/Controller';
import type { Journey } from '../story/Journey';
import type { HUD } from '../ui/HUD';
import { HighView } from './HighView';
import { Body } from './Body';
import { Crowd } from './Crowd';
import { BIRDS, type BirdKind } from './Birds';
import { WINGS, WING_COLOURS, WING_SIZES, type WingColour, type WingKind } from './Wings';
import { Assistant, type Reply } from './Assistant';
import { buildSkyDeck } from './SkyDeck';
import { WEATHER, WEATHER_ORDER, type WeatherId } from '../world/Weather';
import type { World } from '../world/World';

/**
 * The owner's developer panel (Ctrl + Shift + D): eras, places, stages, flying, speed, weather, fog, and the fire guardian as an assistant that
 * takes typed requests (Assistant.ts). It is loaded only by the dev server (when `.env.local`, git-ignored, holds VITE_DEV_PASSCODE) and by the hidden
 * /dev/ edition of the launch site (claude-kit/scripts/build-site.mjs), which carries only a salted hash of the passcode. It opens after the passcode has been
 * typed. The normal build (/play/) does not contain it.
 */
export interface DevContext {
  world: World; era: EraTransitionManager; controller: Controller; camera: THREE.PerspectiveCamera; scene: THREE.Scene; journey: Journey | null; rig: LightingRig; hud: HUD;
  weather: () => WeatherId; setWeather: (id: WeatherId) => void; tier: () => string; setQuality: (q: 'low' | 'medium' | 'high' | 'auto') => void;
  /** puts the player at the door of the playable house (made on first use outside ?world) */
  toHouse: () => void;
  /** a zombie is stepped flat, pops back into shape, groans or is knocked over */
  squash: (kind: 'squash' | 'pop' | 'groan' | 'knock') => void;
}
const OPENED = 'fushimi.dev';          // this browser tab only: survives a reload, gone when the tab is closed

const CSS = `
#dev{position:fixed;left:12px;top:56px;bottom:84px;width:236px;overflow:auto;z-index:70;display:none;padding:12px 14px;border-radius:10px;background:rgba(12,14,18,.9);border:1px solid rgba(255,214,150,.35);color:#eee;font:12px/1.45 ui-monospace,Menlo,monospace}
body.dev #dev{display:block}body.dev #info{display:none!important}
#dev h2{margin:0 0 4px;font-size:13px}#dev h3{margin:11px 0 5px;font-size:11px;font-weight:600;opacity:.65}
#dev .b{display:flex;flex-wrap:wrap;gap:5px}
#dev button,#dev select,#dev input{font:inherit;color:#eee;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.28);border-radius:6px;padding:4px 8px}
#dev button{cursor:pointer}#dev button:hover,#dev button:focus-visible{background:rgba(255,255,255,.2)}#dev button.on{background:#8a4b1f;border-color:#ffb56b}
#dev select,#dev input{width:100%;box-sizing:border-box}#dev label{display:block;margin-top:6px}#dev .m{opacity:.7;min-height:1.4em;white-space:pre-wrap}
#dev .ask{margin:7px 0 4px}#dev .ask input{border-color:rgba(120,190,255,.7);background:rgba(60,120,220,.18)}#dev .log{margin-top:5px;max-height:9.5em;overflow:auto;white-space:pre-wrap;color:#cfe6ff}#dev .log b{color:#eee;font-weight:600}
body.dev #say.on{opacity:1}
body.bare #hud,body.bare #stage,body.bare #year,body.bare #prompt,body.bare #loc,body.bare #cross,body.bare #card,body.bare #note{visibility:hidden}
`;

/** the typed passcode against the secret: the secret is the passcode itself (dev server) or one or more `pbkdf2:<iterations>:<saltHex>:<hashHex>` joined by commas (the /dev/ edition) */
async function matches(typed: string, secret: string): Promise<boolean> {
  if (!secret.startsWith('pbkdf2:')) return typed === secret;
  typed = typed.trim().toLowerCase();                                                // the passcodes are lowercase: "dev" + a registered name
  for (const one of secret.split(',')) if (await matchesOne(typed, one)) return true;     // the /dev/ edition holds one hash per registered name
  return false;
}
async function matchesOne(typed: string, secret: string): Promise<boolean> {
  const [, iterations, salt, want] = secret.split(':');
  const bytes = (h: string): Uint8Array<ArrayBuffer> => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(typed), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: Number(iterations) }, key, 256));
  return Array.from(bits, (b) => b.toString(16).padStart(2, '0')).join('') === want;
}
export function installDevPanel(passcode: string, ctx: DevContext): void {
  const { world, era, controller, camera, journey, rig, setWeather, toHouse } = ctx;
  const high = new HighView(ctx.scene, camera, controller, world), legs = new Body(ctx.scene, camera, controller, world), crowd = new Crowd(ctx.scene, controller, world, legs, ctx.squash), keep = (): void => { const on = sessionStorage.getItem(OPENED) === '1'; high.update(on); legs.update(on); crowd.update(on); requestAnimationFrame(keep); }; keep();
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const box = document.createElement('div'); box.id = 'dev'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Developer panel'); document.body.append(box);
  let timer = 0, instant = false, sync = (): void => { /* no buttons yet */ };
  const guide = new Assistant(ctx, (r: Reply[]) => journey?.speech.say(r.map((x) => ({ mood: x.mood, en: x.en.length > 260 ? 'That is a longer answer. I wrote it in the panel for you.' : x.en, ja: '' }))));
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', to: HTMLElement = box): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.textContent = text; to.append(e); return e; };
  const row = (title: string): HTMLElement => { el('h3', title); const d = el('div'); d.className = 'b'; return d; };
  const button = (to: HTMLElement, text: string, run: (b: HTMLButtonElement) => void): HTMLButtonElement => { const b = el('button', text, to); b.type = 'button'; b.addEventListener('click', () => { run(b); b.blur(); }); return b; };   // blurred, or Space would press it again in the game

  const lock = (): void => {
    box.replaceChildren(); el('h2', 'Developer panel');
    const f = el('form'), i = el('input', '', f), m = el('div'); m.className = 'm'; i.type = 'password'; i.placeholder = 'passcode'; i.autocomplete = 'off'; i.setAttribute('aria-label', 'Passcode');
    f.addEventListener('submit', (e) => { e.preventDefault(); const typed = i.value; void matches(typed, passcode).then((ok) => { if (ok) { sessionStorage.setItem(OPENED, '1'); panel(); } else { i.value = ''; m.textContent = 'Wrong passcode.'; } }, () => { m.textContent = 'This browser cannot check the passcode here.'; }); });
    i.focus();
  };

  const panel = (): void => {
    box.replaceChildren(); el('h2', 'Developer panel'); el('div', 'Ctrl + Shift + D hides it').className = 'm';
    const on: [HTMLButtonElement, () => boolean][] = [], lit = (b: HTMLButtonElement, is: () => boolean): void => { on.push([b, is]); };
    sync = () => { for (const [b, is] of on) b.classList.toggle('on', is()); w.value = ctx.weather(); };
    // the guardian takes requests
    const f = el('form'), ask = el('input', '', f), log = el('div', 'Try: go to edo and make it rain'); f.className = 'ask'; log.className = 'log'; ask.type = 'text'; ask.placeholder = 'Ask the guardian…'; ask.autocomplete = 'off'; ask.spellcheck = false; ask.setAttribute('aria-label', 'Ask the guardian');
    f.addEventListener('submit', (e) => { e.preventDefault(); const t = ask.value.trim(); if (!t) return; ask.value = ''; log.replaceChildren(); el('b', `${t}\n`, log); const wait = el('i', '…', log); void guide.chat(t).then((r) => { wait.remove(); log.append(r.map((x) => x.en).join('\n')); sync(); }); });
    ask.addEventListener('keydown', (e) => { if (e.code === 'Escape') ask.blur(); });
    const eras = row('Time');
    for (const e of [1, 2, 0, 3] as EraId[]) button(eras, ERA_DATA[e].name.en, () => { if (instant) era.setImmediate(e); else era.travelTo(e, camera.position); });
    lit(button(eras, 'skip animation', () => { instant = !instant; sync(); }), () => instant);
    // + makes you that many times bigger, - that many times smaller; both ease there
    const signed = (n: number): string => n === 1 ? 'normal' : `${n > 0 ? '+' : '−'}${Math.abs(n)}×`, factor = (n: number): number => n > 0 ? n : -1 / n, title = row('Size');
    for (const n of [1, 2, 10, 50, 100, 500, 1000, 5000, -2, -10, -50, -100, -500, -1000]) lit(button(title, signed(n), () => { controller.sizeTo = factor(n); sync(); }), () => controller.sizeTo === factor(n));
    lit(button(title, 'body', () => { legs.shown = !legs.shown; sync(); }), () => legs.shown);
    lit(button(title, 'see yourself (T)', () => { legs.outside = !legs.outside; legs.front = false; sync(); }), () => legs.outside && !legs.front);
    lit(button(title, 'from the front (T again)', () => { legs.front = !(legs.outside && legs.front); legs.outside = true; sync(); }), () => legs.outside && legs.front);
    lit(button(title, 'zombies', () => { crowd.shown = !crowd.shown; sync(); }), () => crowd.shown);
    lit(button(title, 'zombies at normal size too', () => { crowd.always = !crowd.always; sync(); }), () => crowd.always); el('div', 'zombies come for you when you are big: step on them, or fly into them to knock them over. T shows you from behind, T again from the front').className = 'm';
    // wings: kind, colour, size
    const own = legs.wings, wing = row('Wings'); lit(button(wing, 'none', () => { own.set({ kind: 'none' }); sync(); }), () => own.choice.kind === 'none');
    for (const [id, w] of Object.entries(WINGS) as [WingKind, { name: string }][]) lit(button(wing, w.name, () => { own.set({ kind: id }); sync(); }), () => own.choice.kind === id);
    const bird = row('Be a bird'); lit(button(bird, 'a person', () => { legs.become('none'); sync(); }), () => legs.bird.kind === 'none');
    for (const [id, b] of Object.entries(BIRDS) as [BirdKind, { name: string }][]) lit(button(bird, b.name, () => { legs.become(id); if (!legs.outside) legs.outside = true; sync(); }), () => legs.bird.kind === id);
    const hue = row('Wing colour'); for (const id of ['own', ...Object.keys(WING_COLOURS)] as WingColour[]) lit(button(hue, id === 'own' ? 'their own' : id, () => { own.set({ colour: id }); sync(); }), () => own.choice.colour === id);
    const big = row('Wing size'); for (const [n, v] of WING_SIZES) lit(button(big, n, () => { own.set({ size: v }); legs.bird.wings.choice.size = Math.min(v, 2.6); sync(); }), () => own.choice.size === v); legs.bird.wings.choice.size = Math.min(own.choice.size, 2.6);
    lit(button(big, 'falling feathers', () => { own.set({ shed: !own.choice.shed }); sync(); }), () => own.choice.shed); el('div', 'press T to see your wings; turn on fly and hold Space to beat them').className = 'm';
    const places = row('Go to');
    for (const l of world.landmarks) button(places, l.en.replace(/ \(.*| &.*| Gate.*/g, ''), () => controller.place(l.x, l.z, l.yaw));
    if (journey && JOURNEY) {
      const stages = row('Journey stage');
      JOURNEY.stages.forEach((s, i) => button(stages, String(i + 1), () => journey.jump(i)).title = s.title.en);
      button(stages, 'read all clues', () => journey.readAll()); button(stages, 'solve', () => journey.solve());
      button(stages, 'play ending', () => { controller.size = controller.sizeTo = 1; journey.playEnding(); sync(); }).title = 'the portal, the bedroom, the farewell and the last screen';
      lit(button(stages, 'ending skippable', () => { journey.ending.skippable = !journey.ending.skippable; sync(); }), () => journey.ending.skippable);
    }
    const move = row('Moving');
    lit(button(move, 'fly', () => { controller.fly = !controller.fly; sync(); }), () => controller.fly);
    for (const k of [1, 3, 8, 10, 50, 100, 500, 1000, 5000, 10000]) lit(button(move, `${k}×`, () => { controller.boost = k; sync(); }), () => controller.boost === k);
    el('div', 'flying: Space up, C down').className = 'm';
    const deck = buildSkyDeck(world, controller), sky = row('Secret');
    button(sky, 'the house', toHouse).title = 'the little house of the ending, with its path to the door';
    button(sky, 'sky deck', () => { deck.go(); }).title = 'a place high above the mountain that only exists for you'; button(sky, 'back down', () => { if (!deck.leave()) journey?.speech.say([{ mood: 'calm', en: 'The deck is locked, boss. Find the lock beside the middle, press E and answer its question. (R also takes you back.)', ja: '' }]); });
    el('h3', 'Weather'); const w = el('select'); w.setAttribute('aria-label', 'Weather');
    for (const id of WEATHER_ORDER) { const o = el('option', WEATHER[id].en, w); o.value = id; }
    w.addEventListener('change', () => { setWeather(w.value as WeatherId); w.blur(); });
    const show = row('Picture');
    lit(button(show, 'hide all text', () => { document.body.classList.toggle('bare'); sync(); }), () => document.body.classList.contains('bare'));
    lit(button(show, 'remove sun', () => { rig.noSun = !rig.noSun; rig.reapply(); sync(); }), () => rig.noSun);
    lit(button(show, 'remove fog', () => { rig.noFog = !rig.noFog; rig.reapply(); sync(); }), () => rig.noFog);
    const tall = (m: number): string => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : m >= 1 ? `${m.toFixed(1)} m` : m >= 0.01 ? `${(m * 100).toFixed(1)} cm` : `${(m * 1000).toFixed(1)} mm`;
    el('h3', 'Position'); const at = el('div'); at.className = 'm';
    clearInterval(timer); timer = window.setInterval(() => { if (!document.body.classList.contains('dev')) return; const p = controller.pos; at.textContent = `x ${p.x.toFixed(1)}  z ${p.z.toFixed(1)}\nheight ${p.y.toFixed(1)}  turn ${controller.yaw.toFixed(2)}\neyes ${tall(controller.eyeY - p.y)} up${crowd.stepped ? `\nzombies squashed: ${crowd.stepped}` : ''}${crowd.knocked ? `\nknocked over: ${crowd.knocked}` : ''}`; guide.watch(0.25); }, 250);
    sync(); ask.focus(); journey?.assist(true); guide.hello();
  };

  box.addEventListener('keydown', (e) => { if (!(e.ctrlKey && e.shiftKey)) e.stopPropagation(); });      // typing the passcode must not move the player
  addEventListener('keydown', (e) => { if (e.code === 'KeyT' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && sessionStorage.getItem(OPENED) === '1') { legs.look(); sync(); } });
  addEventListener('keydown', (e) => {
    if (!(e.ctrlKey && e.shiftKey && e.code === 'KeyD') || e.repeat) return;
    e.preventDefault(); e.stopPropagation();
    if (!document.body.classList.toggle('dev')) { journey?.assist(false); return; }
    document.exitPointerLock?.();
    if (sessionStorage.getItem(OPENED) === '1') panel(); else lock();
  }, true);
}
