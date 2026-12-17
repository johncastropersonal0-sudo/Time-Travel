import type * as THREE from 'three';
import type { EraTransitionManager, LightingRig } from '../era/Era';
import type { EraId } from '../materials/Weathering';
import { ERA_DATA } from '../era/EraData';
import { JOURNEY } from '../packs/registry';
import type { Controller } from '../player/Controller';
import type { Journey } from '../story/Journey';
import { WEATHER, WEATHER_ORDER, type WeatherId } from '../world/Weather';
import type { World } from '../world/World';

/**
 * The owner's developer panel (Ctrl + Shift + D): eras, places, stages, flying, speed, weather, fog. It is loaded only by the dev server, and only
 * when `.env.local` (git-ignored) holds VITE_DEV_PASSCODE; it opens after that passcode has been typed. A built game does not contain it.
 */
export interface DevContext {
  world: World; era: EraTransitionManager; controller: Controller; camera: THREE.Camera; journey: Journey | null; rig: LightingRig; setWeather: (id: WeatherId) => void;
}
const OPENED = 'fushimi.dev';          // this browser tab only: survives a reload, gone when the tab is closed

const CSS = `
#dev{position:fixed;left:12px;top:56px;bottom:84px;width:236px;overflow:auto;z-index:70;display:none;padding:12px 14px;border-radius:10px;background:rgba(12,14,18,.9);border:1px solid rgba(255,214,150,.35);color:#eee;font:12px/1.45 ui-monospace,Menlo,monospace}
body.dev #dev{display:block}body.dev #info{display:none!important}
#dev h2{margin:0 0 4px;font-size:13px}#dev h3{margin:11px 0 5px;font-size:11px;font-weight:600;opacity:.65}
#dev .b{display:flex;flex-wrap:wrap;gap:5px}
#dev button,#dev select,#dev input[type=password]{font:inherit;color:#eee;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.28);border-radius:6px;padding:4px 8px}
#dev button{cursor:pointer}#dev button:hover,#dev button:focus-visible{background:rgba(255,255,255,.2)}#dev button.on{background:#8a4b1f;border-color:#ffb56b}
#dev select,#dev input[type=password]{width:100%;box-sizing:border-box}#dev label{display:block;margin-top:6px}#dev .m{opacity:.7;min-height:1.4em;white-space:pre-wrap}
body.bare #hud,body.bare #stage,body.bare #year,body.bare #prompt,body.bare #loc,body.bare #cross,body.bare #card,body.bare #note{visibility:hidden}
`;

export function installDevPanel(passcode: string, ctx: DevContext): void {
  const { world, era, controller, camera, journey, rig, setWeather } = ctx;
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const box = document.createElement('div'); box.id = 'dev'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Developer panel'); document.body.append(box);
  let timer = 0;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', to: HTMLElement = box): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.textContent = text; to.append(e); return e; };
  const row = (title: string): HTMLElement => { el('h3', title); const d = el('div'); d.className = 'b'; return d; };
  const button = (to: HTMLElement, text: string, run: (b: HTMLButtonElement) => void): HTMLButtonElement => { const b = el('button', text, to); b.type = 'button'; b.addEventListener('click', () => { run(b); b.blur(); }); return b; };   // blurred, or Space would press it again in the game

  const lock = (): void => {
    box.replaceChildren(); el('h2', 'Developer panel');
    const f = el('form'), i = el('input', '', f), m = el('div'); m.className = 'm'; i.type = 'password'; i.placeholder = 'passcode'; i.autocomplete = 'off'; i.setAttribute('aria-label', 'Passcode');
    f.addEventListener('submit', (e) => { e.preventDefault(); if (i.value === passcode) { sessionStorage.setItem(OPENED, '1'); panel(); } else { i.value = ''; m.textContent = 'Wrong passcode.'; } });
    i.focus();
  };

  const panel = (): void => {
    box.replaceChildren(); el('h2', 'Developer panel'); el('div', 'Ctrl + Shift + D hides it').className = 'm';
    let instant = false;
    const eras = row('Time');
    for (const e of [1, 2, 0, 3] as EraId[]) button(eras, ERA_DATA[e].name.en, () => { if (instant) era.setImmediate(e); else era.travelTo(e, camera.position); });
    button(eras, 'skip animation', (b) => { instant = !instant; b.classList.toggle('on', instant); });
    const places = row('Go to');
    for (const l of world.landmarks) button(places, l.en.replace(/ \(.*| &.*| Gate.*/g, ''), () => controller.place(l.x, l.z, l.yaw));
    if (journey && JOURNEY) {
      const stages = row('Journey stage');
      JOURNEY.stages.forEach((s, i) => button(stages, String(i + 1), () => journey.jump(i)).title = s.title.en);
      button(stages, 'read all clues', () => journey.readAll()); button(stages, 'solve', () => journey.solve());
    }
    const move = row('Moving');
    button(move, 'fly', (b) => { controller.fly = !controller.fly; b.classList.toggle('on', controller.fly); }).classList.toggle('on', controller.fly);
    for (const k of [1, 3, 8, 10]) { const b = button(move, `${k}×`, () => { controller.boost = k; move.querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('on', x === b)); }); b.dataset.k = String(k); b.classList.toggle('on', controller.boost === k); }
    el('div', 'flying: Space up, C down').className = 'm';
    el('h3', 'Weather'); const w = el('select'); w.setAttribute('aria-label', 'Weather');
    for (const id of WEATHER_ORDER) { const o = el('option', WEATHER[id].en, w); o.value = id; }
    w.addEventListener('change', () => { setWeather(w.value as WeatherId); w.blur(); });
    const show = row('Picture');
    button(show, 'hide all text', (b) => { b.classList.toggle('on', document.body.classList.toggle('bare')); }).classList.toggle('on', document.body.classList.contains('bare'));
    button(show, 'remove fog', (b) => { rig.noFog = !rig.noFog; rig.reapply(); b.classList.toggle('on', rig.noFog); }).classList.toggle('on', rig.noFog);
    el('h3', 'Position'); const at = el('div'); at.className = 'm';
    clearInterval(timer); timer = window.setInterval(() => { if (!document.body.classList.contains('dev')) return; const p = controller.pos; at.textContent = `x ${p.x.toFixed(1)}  z ${p.z.toFixed(1)}\nheight ${p.y.toFixed(1)}  turn ${controller.yaw.toFixed(2)}`; }, 250);
  };

  box.addEventListener('keydown', (e) => { if (!(e.ctrlKey && e.shiftKey)) e.stopPropagation(); });      // typing the passcode must not move the player
  addEventListener('keydown', (e) => {
    if (!(e.ctrlKey && e.shiftKey && e.code === 'KeyD') || e.repeat) return;
    e.preventDefault(); e.stopPropagation();
    if (!document.body.classList.toggle('dev')) return;
    document.exitPointerLock?.();
    if (sessionStorage.getItem(OPENED) === '1') panel(); else lock();
  }, true);
}
