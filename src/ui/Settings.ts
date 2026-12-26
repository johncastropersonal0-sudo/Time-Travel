import { comfort } from '../core/Comfort';
import { WEATHER, WEATHER_ORDER, type WeatherId } from '../world/Weather';
import type { TierName } from '../core/Quality';
import { KEY_ACTIONS, codeLabel, keys, type KeyAction } from '../core/Keys';

/**
 * Settings panel (key O): graphics, sound, comfort, controls and keys in one place. Every choice is stored as JSON in localStorage
 * ("fushimi.settings"; the keys in "fushimi.keys") and the defaults respect the browser's prefers-reduced-motion. The panel is a real dialog:
 * labelled controls in English and Japanese, keyboard operable, the focus stays inside while it is open, Esc closes it, and its key presses never
 * reach the game's movement handlers. The rows are data (SECTIONS below): a new setting is one line there and one default.
 */
export interface SettingsState {
  quality: TierName | 'auto'; dynRes: boolean; reflection: 'planar' | 'ssr' | 'env'; volume: number; /** the generated music, 0..1 */ music: number; muted: boolean; reducedMotion: boolean;
  /** the most the render scale may be (0.5 to 1): the dynamic resolution only ever goes below it */ renderScale: number;
  ambience: number; effects: number; fpsCap: 'off' | '60' | '30'; mouseSens: number; invertY: boolean; highContrast: boolean; largeText: boolean; /** markers that do not rely on colour */ safeMarks: boolean; captions: boolean;
  /** low graphics and a smaller picture, drawn at most 60 or 30 times a second */ batterySaver: 'off' | '60' | '30';
  /** 'both': Japanese beside the English (key L) */ language: 'both' | 'en';
  /** slow sway of the view while standing and walking */ cameraSway: boolean;
  /** no flashes, no pulsing, no quick flicker */ flashLimit: boolean;
  /** the head moves with the footfalls */ headBob: boolean; /** no puzzles, slow sky */ calm: boolean; tips: boolean; haptics: boolean;
  /** each era brings its own weather */ eraWeather: boolean; /** cherry blossom and red leaves by today's date, or always */ season: 'auto' | 'off' | 'sakura' | 'autumn'; lensFlare: boolean; filmGrain: boolean;
}
export type SettingKey = keyof SettingsState;
export interface SettingsHooks {
  onChange: (s: SettingsState, key: SettingKey) => void;
  onWeather: (id: WeatherId) => void;
  /** start the journey over (the saved progress is replaced) */
  onRestart: () => void;
}
const KEY = 'fushimi.settings';

type Pair = [en: string, ja: string];
interface Row { key: SettingKey; label: Pair; hint?: Pair; check?: true; range?: [min: number, max: number, step: number]; options?: [value: string, ...Pair][]; /** act while the slider is dragged, not only when it is let go */ live?: true }
interface Section { id: string; title: Pair; rows: Row[] }
const SECTIONS: Section[] = [
  { id: 'picture', title: ['Picture', '画面'], rows: [
    { key: 'quality', label: ['Graphics quality', '画質'], hint: ['Auto measures this device while loading and keeps adapting.', '自動：読み込み中に性能を測り、遊んでいる間も調整します。'], options: [['auto', 'Auto', '自動'], ['high', 'High', '高'], ['medium', 'Medium', '中'], ['low', 'Low', '低']] },
    { key: 'renderScale', label: ['Render scale', '解像度'], hint: ['Lower is lighter on weak devices.', '下げるほど軽くなります。'], range: [0.5, 1, 0.05] },
    { key: 'dynRes', label: ['Adapt while playing', '自動調整'], hint: ['Lowers the resolution when frames run long, raises it again when there is room.', '重いときに解像度を下げ、余裕があれば戻します。'], check: true },
    { key: 'batterySaver', label: ['Battery saver', '省電力'], hint: ['Low graphics, a smaller picture and fewer frames.', '低画質・低解像度・少ないフレーム数。'], options: [['off', 'Off', 'オフ'], ['60', '60 fps', '60 fps'], ['30', '30 fps', '30 fps']] },
    { key: 'fpsCap', label: ['Frame limit', 'フレーム上限'], options: [['off', 'None (display speed)', 'なし'], ['60', '60 fps', '60 fps'], ['30', '30 fps', '30 fps']] },
    { key: 'eraWeather', label: ['Weather follows the era', '時代ごとの天気'], hint: ['Thin mist in Edo, showers in Meiji, clear today, drifting spores in 2126.', '江戸は薄い霧、明治はにわか雨、現代は晴れ、2126年は漂う胞子。'], check: true },
    { key: 'season', label: ['Season', '季節'], hint: ['By date: cherry blossom from 20 March to 15 April, red leaves from 10 November to 12 December.', '日付に合わせて：3月20日〜4月15日は桜、11月10日〜12月12日は紅葉。'], options: [['auto', 'By today\'s date', '日付に合わせる'], ['sakura', 'Cherry blossom', '桜'], ['autumn', 'Red leaves', '紅葉'], ['off', 'None', 'なし']] },
    { key: 'lensFlare', label: ['Lens flare', 'レンズフレア'], check: true },
    { key: 'filmGrain', label: ['Film grain', 'フィルムの粒子'], check: true },
    { key: 'reflection', label: ['Water reflections (F)', '水面の反射'], options: [['planar', 'Real-time mirror', '鏡面'], ['ssr', 'Screen-space (needs AO)', '画面空間'], ['env', 'Environment map (cheaper)', '環境マップ']] },
  ] },
  { id: 'sound', title: ['Sound', '音'], rows: [
    { key: 'volume', label: ['Master volume', '全体の音量'], range: [0, 1, 0.05], live: true },
    { key: 'ambience', label: ['Ambience', '環境音'], range: [0, 1.5, 0.05], live: true },
    { key: 'effects', label: ['Effects', '効果音'], range: [0, 1.5, 0.05], live: true },
    { key: 'music', label: ['Music', '音楽'], hint: ['Very quiet, made up note by note while you play.', 'ごく静かに、その場で生まれる音楽。'], range: [0, 1, 0.05], live: true },
    { key: 'muted', label: ['Mute', '消音'], check: true },
    { key: 'captions', label: ['Subtitles for sounds', '音の字幕'], hint: ['A short caption for bells, steps on water, voices and other sounds.', '鐘や声などの音を短い文字で表示します。'], check: true },
  ] },
  { id: 'comfort', title: ['Comfort and reading', '見やすさ'], rows: [
    { key: 'language', label: ['Language (L)', '言語'], options: [['both', 'English + Japanese', '英語＋日本語'], ['en', 'English only', '英語のみ']] },
    { key: 'reducedMotion', label: ['Reduce motion', '動きを減らす'], hint: ['No sway, fewer leaves and specks, calm time travel.', '揺れをなくし、葉や粒子を減らし、時間旅行も静かに。'], check: true },
    { key: 'cameraSway', label: ['Camera sway', '視点の揺れ'], check: true },
    { key: 'headBob', label: ['Head moves with the steps', '歩みに合わせた揺れ'], check: true },
    { key: 'calm', label: ['Calm mode', 'おだやかモード'], hint: ['The mountain without puzzles: the story waits, the sky moves slowly, and keys 1 to 4 travel through time.', '謎解きのない山歩き。物語は待ち、空はゆっくり移り、1〜4キーで時代を旅します。'], check: true },
    { key: 'tips', label: ['Tips for the first minute', '最初の案内'], hint: ['Switch on to see them again.', 'もう一度見るにはオンにします。'], check: true },
    { key: 'flashLimit', label: ['Limit flashes', '光の点滅を抑える'], hint: ['For photosensitivity: no pulses, no quick flicker, soft fades.', '光に敏感な方へ：点滅やちらつきを抑えます。'], check: true },
    { key: 'highContrast', label: ['High contrast', 'ハイコントラスト'], hint: ['Black panels with white edges, larger markers.', '黒い枠に白い縁、大きな印。'], check: true },
    { key: 'safeMarks', label: ['Colour-blind-safe markers', '色覚に配慮した印'], hint: ['Blue, yellow and white on the map, and a ring where a flame has been dealt with.', '地図は青・黄・白に。調べ終えた火は輪で示します。'], check: true },
    { key: 'largeText', label: ['Large text', '大きな文字'], check: true },
  ] },
  { id: 'controls', title: ['Mouse and stick', '操作'], rows: [
    { key: 'mouseSens', label: ['Look sensitivity', '視点の感度'], range: [0.4, 2.5, 0.1], live: true },
    { key: 'invertY', label: ['Invert vertical look', '上下反転'], check: true },
    { key: 'haptics', label: ['Vibration', '振動'], hint: ['Gamepads and phones that can: steps and bells.', '対応するゲームパッドとスマートフォン：足音と鐘。'], check: true },
  ] },
];

const CSS = `
#settings{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(5,6,8,.55);font-family:ui-monospace,Menlo,monospace;color:#eee}
#settings.open{display:flex}
#settings .card{width:min(520px,94vw);max-height:92vh;overflow:auto;box-sizing:border-box;background:rgba(14,15,18,.96);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:16px 20px 0;box-shadow:0 14px 50px rgba(0,0,0,.6);font-size:12.5px}
#settings h2{margin:0 0 4px;font-size:1.3em;font-weight:600;letter-spacing:.03em}
#settings .live{font-size:.92em;color:#ffd696;min-height:1.4em;margin-bottom:6px;font-variant-numeric:tabular-nums}
#settings details{border-top:1px solid rgba(255,255,255,.14);padding:4px 0}
#settings summary{cursor:pointer;padding:7px 2px;font-weight:600;font-size:1.06em;border-radius:6px}
#settings .row{display:grid;grid-template-columns:1fr minmax(120px,190px);align-items:center;gap:10px;margin:9px 0}
#settings .ja{opacity:.62;margin-left:.6em;font-size:.92em}
#settings select,#settings input[type=range]{width:100%;box-sizing:border-box;font:inherit;background:#1d1f24;color:#eee;border:1px solid rgba(255,255,255,.3);border-radius:6px;padding:4px 6px;accent-color:#ff9d4a}
#settings input[type=checkbox]{width:20px;height:20px;justify-self:start;accent-color:#ff9d4a}
#settings .hint{opacity:.66;font-size:.88em;line-height:1.5;margin-top:2px}
#settings button{font:inherit;padding:6px 14px;border-radius:7px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.1);color:#eee;cursor:pointer}
#settings button:hover{background:rgba(255,255,255,.2)}
#settings :focus-visible{outline:2px solid rgba(255,214,150,.95);outline-offset:1px}
#settings .keys{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px 14px}
#settings .keys .k{display:flex;justify-content:space-between;align-items:center;gap:8px}
#settings .keys button{min-width:64px;padding:4px 8px}
#settings .keys button.wait{background:#ff9d4a;color:#161310}
#settings .msg{min-height:1.5em;color:#ffd696;margin:7px 0;line-height:1.5}
#settings .foot{position:sticky;bottom:0;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;background:rgb(14,15,18);padding:12px 0 14px;border-top:1px solid rgba(255,255,255,.14)}
.reduce-motion #clock .ring,.reduce-motion #clock .scan,.reduce-motion #cnum,.no-flash #clock .ring,.no-flash #clock .scan,.no-flash #cnum{animation:none!important}
.no-flash #fade{background:#4a4336;transition-duration:1.8s}
.hi-contrast #hud,.hi-contrast #info,.hi-contrast #settings .card,.hi-contrast #stage,.hi-contrast #note,.hi-contrast #prompt,.hi-contrast #say,.hi-contrast #toast,.hi-contrast #journal .card{background:#000!important;color:#fff!important;border:2px solid #fff!important}
.hi-contrast #settings .foot{background:#000}.hi-contrast .ja,.hi-contrast .hint,.hi-contrast .sj,.hi-contrast .nj,.hi-contrast .sn,.hi-contrast li,.hi-contrast #loc{opacity:1!important}.hi-contrast #loc{text-shadow:0 0 4px #000,0 0 2px #000}.hi-contrast #cross{width:8px;height:8px;margin:-5px;background:#fff;border:2px solid #000}
.large-text #hud,.large-text #loc{font-size:16px!important}.large-text #info,.large-text #info .keys,.large-text #settings .card,.large-text #stage,.large-text #note,.large-text #prompt,.large-text #toast,.large-text #journal p{font-size:17px!important}.large-text #say p,.large-text #card p{font-size:21px!important}.large-text #say .who,.large-text #stage .ks,.large-text #stage .sn,.large-text #note .ns{font-size:14px!important}
.reduce-motion *{transition-duration:.01ms!important}
.hi-contrast #captions,.large-text #captions{bottom:44px!important}body.world #captions{left:auto!important;right:14px;bottom:130px!important;transform:none!important;max-width:26vw!important}
.reduce-motion #fade{transition-duration:.8s!important}#veil{position:fixed;inset:0;z-index:27;background:#0b0a09;opacity:0;pointer-events:none}#veil.on{opacity:1}.reduce-motion #veil{transition:opacity .9s ease-out!important}.reduce-motion #veil.on{transition:none!important}
.hi-contrast #ask form,.hi-contrast #listbox .card,.hi-contrast #captions,.hi-contrast #tour,.hi-contrast #hometoast,.hi-contrast #card,.hi-contrast #namebox .card{background:#000!important;color:#fff!important;border:2px solid #fff!important}.hi-contrast #listbox button,.hi-contrast #ask button,.hi-contrast #ask input,.hi-contrast #journal button,.hi-contrast #worldbar button,.hi-contrast #skyclock button,.hi-contrast #skyclock select,.hi-contrast #endscr button,.hi-contrast #namebox button,.hi-contrast #namebox input{background:#000!important;color:#fff!important;border:2px solid #fff!important}.hi-contrast #gateno{background:#000;padding:3px 12px;border:2px solid #fff}.hi-contrast #roll{background:#000}.hi-contrast #roll span,.hi-contrast #roll h3,.hi-contrast #endscr .credits,.hi-contrast #endscr .lan figcaption{opacity:1!important}.hi-contrast button:focus-visible,.hi-contrast [tabindex]:focus-visible{outline:3px solid #ff0!important;outline-offset:2px}
.large-text #ask form,.large-text #listbox .card,.large-text #listbox button,.large-text #ask input,.large-text #journal li,.large-text #journal button,.large-text #tour,.large-text #hometoast,.large-text #gateno,.large-text #worldbar button,.large-text #skyclock,.large-text #skyclock *{font-size:18px!important}.large-text #captions{font-size:19px!important}.large-text #roll p{font-size:clamp(21px,2.6vw,32px)}.large-text #roll h3,.large-text #endscr .credits,.large-text #endscr figcaption{font-size:18px!important}
@media (prefers-reduced-motion: reduce){#clock .ring,#clock .scan,#cnum{animation:none!important}*{transition-duration:.01ms!important}}
`;

const DEFAULTS: SettingsState = {
  quality: 'auto', dynRes: true, reflection: 'planar', volume: 0.8, music: 0.5, muted: false, reducedMotion: false, renderScale: 1, ambience: 1, effects: 1, fpsCap: 'off', mouseSens: 1, invertY: false,
  highContrast: false, safeMarks: false, largeText: false, captions: false, batterySaver: 'off', language: 'both', cameraSway: true, flashLimit: false, headBob: true, calm: false, tips: true, haptics: true, season: 'auto', eraWeather: true, lensFlare: true, filmGrain: false,
};

export class SettingsPanel {
  state: SettingsState;
  private root: HTMLDivElement;
  private weatherSel!: HTMLSelectElement;
  private lastFocus: Element | null = null;
  private inputs = new Map<SettingKey, HTMLInputElement | HTMLSelectElement>();
  private liveEl!: HTMLElement; private msg!: HTMLElement; private waiting: { a: KeyAction; b: HTMLButtonElement } | null = null;
  get isOpen(): boolean { return this.root.classList.contains('open'); }

  constructor(private hooks: SettingsHooks) {
    const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let saved: Record<string, unknown> = {};
    try { saved = (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Record<string, unknown>; } catch { /* ignore a corrupt value */ }
    if (typeof saved.batterySaver === 'boolean') saved.batterySaver = saved.batterySaver ? '30' : 'off';          // it was a tick box before
    this.state = { ...DEFAULTS, reducedMotion: prefersReduced };
    // only values of the right kind are taken over, so an old or damaged store cannot break the game
    for (const s of SECTIONS) for (const r of s.rows) {
      const v = saved[r.key]; if (typeof v !== typeof this.state[r.key]) continue;
      if (r.options && !r.options.some((o) => o[0] === v)) continue; if (r.range && !(Number(v) >= r.range[0] && Number(v) <= r.range[1])) continue;
      (this.state as unknown as Record<string, unknown>)[r.key] = v;
    }
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.root = document.createElement('div'); this.root.id = 'settings'; this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-modal', 'true'); this.root.setAttribute('aria-label', 'Settings · 設定');
    const card = this.el('div', 'card', this.root); this.el('h2', '', card, 'Settings · 設定'); this.liveEl = this.el('div', 'live', card);
    SECTIONS.forEach((s, i) => {
      const d = this.section(card, s.title, i === 0); for (const r of s.rows) this.row(d, r);
      if (s.id === 'picture') this.weatherSel = this.select(d, 's-weather', ['Weather and light (V)', '天気と光'], WEATHER_ORDER.map((w) => [w, WEATHER[w].en, WEATHER[w].ja] as [string, string, string]), 'golden');
    });
    this.keySection(card);
    const foot = this.el('div', 'foot', card), restart = this.el('button', '', foot, 'Restart the journey · 旅をはじめから') as HTMLButtonElement, close = this.el('button', '', foot, 'Close (Esc) · 閉じる') as HTMLButtonElement;
    restart.id = 's-restart'; close.id = 's-close'; restart.type = close.type = 'button';
    document.body.appendChild(this.root);
    this.weatherSel.addEventListener('change', () => this.hooks.onWeather(this.weatherSel.value as WeatherId));
    restart.addEventListener('click', () => { this.hooks.onRestart(); this.close(); }); close.addEventListener('click', () => this.close());
    this.root.addEventListener('mousedown', (e) => { if (e.target === this.root) this.close(); });
    // keep the game's key handlers (WASD, E, M ...) from firing while a control has focus; Escape / O close the panel, Tab stays inside it
    this.root.addEventListener('keydown', (e) => {
      if (this.waiting) this.assign(e);
      else if (e.code === 'Escape' || e.code === 'KeyO') this.close();
      else if (e.code === 'Tab') {
        const all = [...this.root.querySelectorAll<HTMLElement>('summary,select,input,button')].filter((x) => x.offsetParent), first = all[0], last = all[all.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      e.stopPropagation();
    });
    this.classes();
  }

  // ---------------------------------------------------------------- building
  private el(tag: string, cls: string, to: HTMLElement, text = ''): HTMLElement { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; to.append(e); return e; }
  private section(card: HTMLElement, t: Pair, open: boolean): HTMLElement { const d = this.el('details', '', card) as HTMLDetailsElement; d.open = open; const s = this.el('summary', '', d, t[0]); this.el('span', 'ja', s, t[1]).lang = 'ja'; return d; }
  private label(to: HTMLElement, id: string, t: Pair, hint?: Pair): HTMLElement {
    const l = this.el('label', 'row', to) as HTMLLabelElement; l.htmlFor = id; const s = this.el('span', '', l); s.append(t[0]); this.el('span', 'ja', s, t[1]).lang = 'ja';
    if (hint) { const h = this.el('div', 'hint', s, hint[0]); this.el('div', '', h, hint[1]).lang = 'ja'; } return l;
  }
  private select(to: HTMLElement, id: string, t: Pair, options: [string, ...Pair][], value: string, hint?: Pair): HTMLSelectElement {
    const s = this.el('select', '', this.label(to, id, t, hint)) as HTMLSelectElement; s.id = id;
    for (const [v, en, ja] of options) { const o = this.el('option', '', s, en === ja ? en : `${en} · ${ja}`) as HTMLOptionElement; o.value = v; } s.value = value; return s;
  }
  private row(to: HTMLElement, r: Row): void {
    const id = `s-${r.key}`, v = this.state[r.key]; let c: HTMLInputElement | HTMLSelectElement;
    if (r.options) c = this.select(to, id, r.label, r.options, String(v), r.hint);
    else {
      const i = (c = this.el('input', '', this.label(to, id, r.label, r.hint)) as HTMLInputElement); i.id = id;
      if (r.range) { i.type = 'range'; i.min = String(r.range[0]); i.max = String(r.range[1]); i.step = String(r.range[2]); i.value = String(v); const say = (): void => { i.setAttribute('aria-valuetext', `${Math.round(Number(i.value) * 100)} %`); i.title = `${Math.round(Number(i.value) * 100)} %`; }; say(); i.addEventListener('input', say); }
      else { i.type = 'checkbox'; i.checked = Boolean(v); }
    }
    const read = (): SettingsState[SettingKey] => (r.check ? (c as HTMLInputElement).checked : r.range ? Number(c.value) : c.value) as SettingsState[SettingKey];
    const take = (): void => { (this.state as unknown as Record<string, unknown>)[r.key] = read(); this.save(); this.hooks.onChange(this.state, r.key); };
    c.addEventListener('change', take); if (r.live) c.addEventListener('input', take);
    this.inputs.set(r.key, c);
  }
  private keySection(card: HTMLElement): void {
    const d = this.section(card, ['Keys', 'キー設定'], false), grid = this.el('div', 'keys', d), btn = new Map<string, HTMLButtonElement>();
    for (const a of KEY_ACTIONS) { const k = this.el('div', 'k', grid), n = this.el('span', '', k, a.en); this.el('span', 'ja', n, a.ja).lang = 'ja'; const b = this.el('button', '', k) as HTMLButtonElement; b.type = 'button'; b.dataset.key = a.id; btn.set(a.id, b); b.addEventListener('click', () => { this.stopWait(); this.waiting = { a, b }; b.classList.add('wait'); b.textContent = '…'; this.msg.textContent = `Press a key for “${a.en}”. Esc keeps the old one. · 「${a.ja}」のキーを押してください。`; }); }
    this.msg = this.el('div', 'msg', d); this.msg.setAttribute('role', 'status'); this.msg.setAttribute('aria-live', 'polite');
    const r = this.el('button', '', d, 'Reset to defaults · 初期設定に戻す') as HTMLButtonElement; r.id = 's-keys-reset'; r.type = 'button'; r.addEventListener('click', () => { this.stopWait(); keys.reset(); this.msg.textContent = 'All keys are back to their defaults. · 初期設定に戻しました。'; });
    this.drawKeys = () => { for (const a of KEY_ACTIONS) { const b = btn.get(a.id)!; b.textContent = keys.label(a.id); b.setAttribute('aria-label', `${a.en}: ${keys.label(a.id)}`); } }; this.drawKeys(); keys.listeners.push(this.drawKeys);
  }
  private drawKeys: () => void = () => undefined;
  private stopWait(): void { if (this.waiting) { this.waiting.b.classList.remove('wait'); this.waiting = null; this.drawKeys(); this.msg.textContent = ''; } }
  private assign(e: KeyboardEvent): void {
    e.preventDefault(); const { a } = this.waiting!; this.stopWait(); if (e.code === 'Escape') return;
    const r = keys.set(a.id, e.code), k = codeLabel(e.code);
    this.msg.textContent = r === 'reserved' ? `⚠ ${k} is needed elsewhere and cannot be used. · ${k} は使えません。` : r ? `⚠ ${k} was “${r.en}”. The two have changed places: “${r.en}” is now ${keys.label(r.id)}. · ${k} は「${r.ja}」でした。入れ替えて「${r.ja}」は ${keys.label(r.id)} になりました。` : `${a.en}: ${k} · ${a.ja}：${k}`;
  }

  // ---------------------------------------------------------------- state
  private classes(): void { const c = document.documentElement.classList; c.toggle('reduce-motion', this.state.reducedMotion); c.toggle('hi-contrast', this.state.highContrast); c.toggle('large-text', this.state.largeText); c.toggle('no-flash', this.state.flashLimit); comfort.still = this.state.reducedMotion; comfort.soft = this.state.flashLimit; }
  private save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch { /* storage may be unavailable */ } this.classes(); }
  /** push a change made elsewhere (M key, F key) into the controls and storage */
  sync(patch: Partial<SettingsState>): void {
    Object.assign(this.state, patch); this.save();
    for (const k of Object.keys(patch) as SettingKey[]) { const c = this.inputs.get(k), v = this.state[k]; if (!c) continue; if (typeof v === 'boolean') (c as HTMLInputElement).checked = v; else c.value = String(v); }
  }
  /** four times a second while the panel is open: what the picture costs right now */
  live(text: () => string): void { if (this.isOpen) { const t = text(); if (this.liveEl.textContent !== t) this.liveEl.textContent = t; } }
  setWeather(id: WeatherId): void { this.weatherSel.value = id; }
  open(): void { this.lastFocus = document.activeElement; document.exitPointerLock?.(); this.root.classList.add('open'); (this.inputs.get('quality') as HTMLElement).focus(); }
  close(): void { this.stopWait(); this.root.classList.remove('open'); const a = document.activeElement as HTMLElement | null; if (a && this.root.contains(a)) a.blur(); /* a hidden control would swallow the next key */ (this.lastFocus as HTMLElement | null)?.blur?.(); }
  toggle(): void { if (this.isOpen) this.close(); else this.open(); }
}
