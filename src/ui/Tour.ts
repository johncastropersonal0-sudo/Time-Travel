import { keys } from '../core/Keys';

/** what the tour watches: whether the player has done it, and the line that asks for it (built when shown, so it names the keys the player chose) */
export interface TourNow { x: number; z: number; yaw: number; ready: boolean; bilingual: boolean; touch: boolean; story: boolean }
interface Tip { say: (t: TourNow) => [string, string]; done: (t: TourNow, start: TourNow, pressed: Set<string>) => boolean }
const k = (id: string): string => keys.label(id);
const TIPS: Tip[] = [
  { say: (t) => t.touch ? ['Look around with the right stick.', '右のスティックで見回します。'] : ['Look around with the mouse.', 'マウスで見回します。'], done: (t, s) => Math.abs(t.yaw - s.yaw) > 0.5 },
  { say: (t) => t.touch ? ['Walk with the left stick.', '左のスティックで歩きます。'] : [`Walk with ${k('forward')} ${k('left')} ${k('back')} ${k('right')}. Hold ${k('brisk')} to walk faster.`, `${k('forward')} ${k('left')} ${k('back')} ${k('right')} で歩き、${k('brisk')} で早歩き。`], done: (t, s) => Math.hypot(t.x - s.x, t.z - s.z) > 4 },
  { say: (t) => t.story ? [`${k('interact')} uses what is in front of you. ${k('hint')} asks the guardian for a hint.`, `${k('interact')} で目の前のものを使い、${k('hint')} で守り火にヒントを聞けます。`] : [`${k('interact')} uses what is in front of you.`, `${k('interact')} で目の前のものを使います。`], done: (_t, _s, p) => p.has('KeyE') || p.has('KeyH') },
  { say: () => [`Hold ${k('zoom')} to look closely. Hold ${k('autowalk')} to walk by itself. ${k('bow')} is a bow.`, `${k('zoom')} 長押しでズーム、${k('autowalk')} 長押しで自動歩行、${k('bow')} でお辞儀。`], done: (_t, _s, p) => p.has('KeyZ') || p.has('KeyY') || p.has('KeyU') },
  { say: () => [`${k('settings')} opens the settings: sound, text size, keys, comfort. ${k('map')} is the map.`, `${k('settings')} で設定（音・文字・キー・見やすさ）、${k('map')} で地図。`], done: (_t, _s, p) => p.has('KeyO') || p.has('KeyN') },
];
const STORE = 'fushimi.tour', LONGEST = 13;

/** The first minute: one short line at a time, which goes away as soon as it has been followed or after a few seconds. It never stops the player, and it is shown once. */
export class Tour {
  private el = document.createElement('div'); private i = -1; private t = 0; private gap = 3; private start: TourNow | null = null; private pressed = new Set<string>(); over: boolean;
  constructor(enabled: boolean) {
    let done = false; try { done = localStorage.getItem(STORE) === 'done'; } catch { /* storage may be unavailable */ } this.over = done || !enabled;
    const e = this.el; e.id = 'tour'; e.setAttribute('role', 'status'); e.setAttribute('aria-live', 'polite');
    e.style.cssText = 'position:fixed;left:50%;top:84px;transform:translateX(-50%);max-width:min(560px,82vw);text-align:center;font:500 14px/1.5 system-ui,sans-serif;color:#f7ead0;background:rgba(12,10,8,.55);border-radius:12px;padding:8px 18px;opacity:0;transition:opacity .6s;pointer-events:none;z-index:22'; document.body.append(e);
    addEventListener('keydown', (ev) => { if (!this.over) this.pressed.add(ev.code); });
  }
  /** the tour once more (settings) */
  again(): void { this.over = false; this.i = -1; this.gap = 0.5; this.el.style.opacity = '0'; }
  update(dt: number, now: () => TourNow): void {
    if (this.over) return; const n = now(); if (!n.ready) { this.el.style.opacity = '0'; return; }
    if (this.gap > 0) { if ((this.gap -= dt) > 0) return; this.i++; if (this.i >= TIPS.length) { this.finish(); return; } this.start = { ...n }; this.pressed.clear(); this.t = 0; const [en, ja] = TIPS[this.i].say(n); this.el.textContent = en; if (n.bilingual) { const j = document.createElement('div'); j.className = 'ja'; j.style.cssText = 'opacity:.8;font-size:13px'; j.textContent = ja; this.el.append(j); } this.el.style.opacity = '1'; return; }
    this.t += dt; if ((this.t > 1.6 && TIPS[this.i].done(n, this.start!, this.pressed)) || this.t > LONGEST) { this.el.style.opacity = '0'; this.gap = 1.3; }
  }
  private finish(): void { this.over = true; try { localStorage.setItem(STORE, 'done'); } catch { /* storage may be unavailable */ } }
}
