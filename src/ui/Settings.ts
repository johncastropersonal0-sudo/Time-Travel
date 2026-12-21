import { WEATHER, WEATHER_ORDER, type WeatherId } from '../world/Weather';
import type { TierName } from '../core/Quality';

/**
 * Settings panel (key O). Quality tier, dynamic resolution, water reflection mode, weather, volume / mute and reduced
 * motion. Everything is stored as JSON in localStorage ("fushimi.settings") and the defaults respect the browser's
 * prefers-reduced-motion. The panel is a real dialog: labelled controls, keyboard operable, Esc closes it, and its key
 * presses never reach the game's movement handlers.
 */
export interface SettingsState {
  quality: TierName | 'auto'; dynRes: boolean; reflection: 'planar' | 'ssr' | 'env'; volume: number; muted: boolean; reducedMotion: boolean;
  /** the most the render scale may be (0.5 to 1): the dynamic resolution only ever goes below it */ renderScale: number; ambience: number; effects: number; fpsCap: 'off' | '60' | '30'; mouseSens: number; invertY: boolean; highContrast: boolean; largeText: boolean; captions: boolean; batterySaver: boolean;
}
export interface SettingsHooks {
  onChange: (s: SettingsState, key: keyof SettingsState) => void;
  onWeather: (id: WeatherId) => void;
  /** start the journey over (the saved progress is replaced) */
  onRestart: () => void;
}
const KEY = 'fushimi.settings';

const CSS = `
#settings{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(5,6,8,.55);font-family:ui-monospace,Menlo,monospace;color:#eee}
#settings.open{display:flex}
#settings .card{width:min(440px,92vw);max-height:92vh;overflow:auto;background:rgba(14,15,18,.94);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:18px 22px 16px;box-shadow:0 14px 50px rgba(0,0,0,.6)}
#settings h2{margin:0 0 12px;font-size:16px;font-weight:600;letter-spacing:.03em}
#settings .row{display:grid;grid-template-columns:1fr 190px;align-items:center;gap:10px;margin:9px 0;font-size:12.5px}
#settings select,#settings input[type=range]{width:100%;font:inherit;background:#1d1f24;color:#eee;border:1px solid rgba(255,255,255,.25);border-radius:6px;padding:4px 6px}
#settings input[type=checkbox]{width:18px;height:18px;justify-self:start}
#settings .hint{opacity:.62;font-size:11px;line-height:1.5;margin-top:2px}
#settings button{font:inherit;margin-top:12px;padding:6px 14px;border-radius:7px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.1);color:#eee;cursor:pointer}
#settings button:hover,#settings button:focus-visible{background:rgba(255,255,255,.2);outline:2px solid rgba(255,214,150,.8)}
#settings select:focus-visible,#settings input:focus-visible{outline:2px solid rgba(255,214,150,.8)}
.reduce-motion #clock .ring,.reduce-motion #clock .scan,.reduce-motion #cnum{animation:none!important}
.hi-contrast{filter:contrast(1.18) saturate(1.1)}.hi-contrast #hud,.hi-contrast #info,.hi-contrast #settings .card{background:#000!important;color:#fff!important}.large-text #hud,.large-text #info,.large-text #settings .card,.large-text .speech{font-size:120%!important}
.reduce-motion *{transition-duration:.01ms!important}
@media (prefers-reduced-motion: reduce){#clock .ring,#clock .scan,#cnum{animation:none!important}*{transition-duration:.01ms!important}}
`;

export class SettingsPanel {
  state: SettingsState;
  private root: HTMLDivElement;
  private weatherSel!: HTMLSelectElement;
  private lastFocus: Element | null = null;
  get isOpen(): boolean { return this.root.classList.contains('open'); }

  constructor(private hooks: SettingsHooks) {
    const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const def: SettingsState = { quality: 'auto', dynRes: true, reflection: 'planar', volume: 0.8, muted: false, reducedMotion: prefersReduced, renderScale: 1, ambience: 1, effects: 1, fpsCap: 'off', mouseSens: 1, invertY: false, highContrast: false, largeText: false, captions: false, batterySaver: false };
    let saved: Partial<SettingsState> = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SettingsState>; } catch { /* ignore a corrupt value */ }
    this.state = { ...def, ...saved };
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.root = document.createElement('div'); this.root.id = 'settings'; this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-modal', 'true'); this.root.setAttribute('aria-label', 'Settings');
    const sel = (id: string, label: string, opts: [string, string][], val: string, hint = ''): string =>
      `<label class="row" for="${id}"><span>${label}${hint ? `<div class="hint">${hint}</div>` : ''}</span><select id="${id}">${opts.map(([v, t]) => `<option value="${v}"${v === val ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    const chk = (id: string, label: string, on: boolean, hint = ''): string => `<label class="row" for="${id}"><span>${label}${hint ? `<div class="hint">${hint}</div>` : ''}</span><input type="checkbox" id="${id}"${on ? ' checked' : ''}></label>`;
    this.root.innerHTML = `<div class="card"><h2>Settings · 設定</h2>
${sel('s-quality', 'Graphics quality', [['auto', 'Auto (from this device)'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], this.state.quality, 'Auto steps down by itself if the frame rate stays low.')}
${chk('s-bat', 'Battery saver · 省電力', this.state.batterySaver, 'Low graphics, 30 fps, a smaller picture and fewer particles. Cooler and lighter on the battery; no guarantee of any temperature.')}
${chk('s-dyn', 'Dynamic resolution', this.state.dynRes, 'Lowers the render scale when frames run long, raises it again when there is headroom.')}
${sel('s-refl', 'Water reflections (F)', [['planar', 'Planar (real-time mirror)'], ['ssr', 'Screen-space (SSR, needs AO)'], ['env', 'Environment map (cheaper)']], this.state.reflection)}
${sel('s-weather', 'Weather and light (V)', WEATHER_ORDER.map((w) => [w, `${WEATHER[w].en} · ${WEATHER[w].ja}`] as [string, string]), 'golden')}
<label class="row" for="s-vol"><span>Volume</span><input type="range" id="s-vol" min="0" max="1" step="0.05" value="${this.state.volume}"></label>
<label class="row" for="s-amb"><span>Ambience volume · 環境音</span><input type="range" id="s-amb" min="0" max="1.5" step="0.05" value="${this.state.ambience}"></label>
<label class="row" for="s-fx"><span>Effects volume · 効果音</span><input type="range" id="s-fx" min="0" max="1.5" step="0.05" value="${this.state.effects}"></label>
${chk('s-mute', 'Mute audio (M)', this.state.muted)}
${chk('s-motion', 'Reduce motion', this.state.reducedMotion, 'Fewer falling leaves and particles and no flashing time-travel effects.')}
<label class="row" for="s-scale"><span>Render scale (most) · 解像度<div class="hint">Lower is lighter on weak devices. Dynamic resolution stays at or under this.</div></span><input type="range" id="s-scale" min="0.5" max="1" step="0.05" value="${this.state.renderScale}"></label>
${sel('s-fps', 'Frame limit · フレーム上限', [['off', 'None (display speed)'], ['60', '60 fps'], ['30', '30 fps (battery saver)']], this.state.fpsCap)}
<label class="row" for="s-sens"><span>Mouse sensitivity · 感度</span><input type="range" id="s-sens" min="0.4" max="2.5" step="0.1" value="${this.state.mouseSens}"></label>
${chk('s-inv', 'Invert vertical look', this.state.invertY)}
${chk('s-contrast', 'High contrast · ハイコントラスト', this.state.highContrast)}
${chk('s-large', 'Large text · 大きな文字', this.state.largeText)}
${chk('s-cap', 'Sound captions · 音の字幕', this.state.captions, 'Shows a short caption for bells, clicks and other sound cues.')}
<button id="s-restart" type="button">Restart the journey · 旅をはじめから</button> <button id="s-close" type="button">Close (Esc)</button></div>`;
    document.body.appendChild(this.root);
    this.weatherSel = this.root.querySelector('#s-weather') as HTMLSelectElement;
    const q = <T extends HTMLElement>(id: string): T => this.root.querySelector(id) as T;
    const bind = (id: string, key: keyof SettingsState, read: (el: HTMLInputElement & HTMLSelectElement) => SettingsState[keyof SettingsState]): void => {
      q<HTMLInputElement & HTMLSelectElement>(id).addEventListener('change', (e) => { (this.state as unknown as Record<string, unknown>)[key] = read(e.target as HTMLInputElement & HTMLSelectElement); this.save(); this.hooks.onChange(this.state, key); });
    };
    bind('#s-quality', 'quality', (e) => e.value as SettingsState['quality']);
    bind('#s-bat', 'batterySaver', (e) => e.checked);
    bind('#s-dyn', 'dynRes', (e) => e.checked);
    bind('#s-refl', 'reflection', (e) => e.value as SettingsState['reflection']);
    bind('#s-vol', 'volume', (e) => Number(e.value));
    q<HTMLInputElement>('#s-vol').addEventListener('input', (e) => { this.state.volume = Number((e.target as HTMLInputElement).value); this.hooks.onChange(this.state, 'volume'); });
    bind('#s-mute', 'muted', (e) => e.checked);
    bind('#s-motion', 'reducedMotion', (e) => e.checked);
    bind('#s-amb', 'ambience', (e) => Number(e.value)); bind('#s-fx', 'effects', (e) => Number(e.value));
    bind('#s-scale', 'renderScale', (e) => Number(e.value)); bind('#s-fps', 'fpsCap', (e) => e.value as SettingsState['fpsCap']); bind('#s-sens', 'mouseSens', (e) => Number(e.value));
    bind('#s-cap', 'captions', (e) => e.checked); bind('#s-inv', 'invertY', (e) => e.checked); bind('#s-contrast', 'highContrast', (e) => e.checked); bind('#s-large', 'largeText', (e) => e.checked);
    this.weatherSel.addEventListener('change', () => this.hooks.onWeather(this.weatherSel.value as WeatherId));
    q('#s-restart').addEventListener('click', () => { this.hooks.onRestart(); this.close(); });
    q('#s-close').addEventListener('click', () => this.close());
    this.root.addEventListener('mousedown', (e) => { if (e.target === this.root) this.close(); });
    // keep the game's key handlers (WASD, E, M ...) from firing while a control has focus; Escape / O close the panel
    this.root.addEventListener('keydown', (e) => { if (e.code === 'Escape' || e.code === 'KeyO') { this.close(); } e.stopPropagation(); });
    this.classes();
  }
  private classes(): void { const c = document.documentElement.classList; c.toggle('reduce-motion', this.state.reducedMotion); c.toggle('hi-contrast', this.state.highContrast); c.toggle('large-text', this.state.largeText); }

  private save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch { /* storage may be unavailable */ } this.classes(); }
  /** push a change made elsewhere (M key, F key) into the controls and storage */
  sync(patch: Partial<SettingsState>): void {
    Object.assign(this.state, patch); this.save();
    (this.root.querySelector('#s-mute') as HTMLInputElement).checked = this.state.muted;
    (this.root.querySelector('#s-refl') as HTMLSelectElement).value = this.state.reflection;
    (this.root.querySelector('#s-quality') as HTMLSelectElement).value = this.state.quality;
    for (const [id, v] of [['#s-scale', this.state.renderScale], ['#s-fps', this.state.fpsCap], ['#s-bat', this.state.batterySaver]] as const) { const el = this.root.querySelector(id) as HTMLInputElement | null; if (el) { if (typeof v === 'boolean') el.checked = v; else el.value = String(v); } }
  }
  setWeather(id: WeatherId): void { this.weatherSel.value = id; }
  open(): void { this.lastFocus = document.activeElement; document.exitPointerLock?.(); this.root.classList.add('open'); (this.root.querySelector('#s-quality') as HTMLElement).focus(); }
  close(): void { this.root.classList.remove('open'); (this.lastFocus as HTMLElement | null)?.blur?.(); }
  toggle(): void { if (this.isOpen) this.close(); else this.open(); }
}
