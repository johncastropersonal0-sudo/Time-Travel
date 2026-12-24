/**
 * Rebindable keys. Every handler of the game listens for the key it was written with (`KeyE` to use, `KeyW` to walk ...). When the player gives an
 * action another key, one listener in front of all the others turns the new key into the old one, so no handler has to know about it and the
 * defaults cost nothing. Text fields are left alone. The choice is kept in this browser.
 */
export interface KeyAction { id: string; code: string; en: string; ja: string; group: 'move' | 'act' | 'view' }
export const KEY_ACTIONS: readonly KeyAction[] = [
  { id: 'forward', code: 'KeyW', en: 'Walk forward', ja: '前へ', group: 'move' },
  { id: 'back', code: 'KeyS', en: 'Walk back', ja: '後ろへ', group: 'move' },
  { id: 'left', code: 'KeyA', en: 'Step left', ja: '左へ', group: 'move' },
  { id: 'right', code: 'KeyD', en: 'Step right', ja: '右へ', group: 'move' },
  { id: 'brisk', code: 'ShiftLeft', en: 'Brisk walk', ja: '早歩き', group: 'move' },
  { id: 'jump', code: 'Space', en: 'Jump', ja: 'ジャンプ', group: 'move' },
  { id: 'crouch', code: 'KeyC', en: 'Crouch', ja: 'しゃがむ', group: 'move' },
  { id: 'interact', code: 'KeyE', en: 'Use / inspect', ja: '使う・調べる', group: 'act' },
  { id: 'hint', code: 'KeyH', en: 'Ask for a hint', ja: 'ヒントを聞く', group: 'act' },
  { id: 'autowalk', code: 'KeyY', en: 'Walk by itself (hold)', ja: '自動歩行（長押し）', group: 'move' },
  { id: 'bow', code: 'KeyU', en: 'Bow', ja: 'お辞儀', group: 'act' },
  { id: 'reset', code: 'KeyR', en: 'Back to the stage start', ja: '段の始めに戻る', group: 'act' },
  { id: 'weather', code: 'KeyV', en: 'Weather and light', ja: '天気と光', group: 'view' },
  { id: 'language', code: 'KeyL', en: 'Japanese labels', ja: '日本語表示', group: 'view' },
  { id: 'mute', code: 'KeyM', en: 'Mute', ja: '消音', group: 'view' },
  { id: 'zoom', code: 'KeyZ', en: 'Look closely (hold)', ja: 'ズーム（長押し）', group: 'view' },
  { id: 'journal', code: 'KeyJ', en: 'Journal', ja: '日記', group: 'view' },
  { id: 'map', code: 'KeyN', en: 'Map', ja: '地図', group: 'view' },
  { id: 'photo', code: 'KeyK', en: 'Photo mode', ja: '写真モード', group: 'view' },
  { id: 'settings', code: 'KeyO', en: 'Settings', ja: '設定', group: 'view' },
];
/** keys the browser, the menus or the era travel need: never given away */
const RESERVED = /^(Escape|Enter|Tab|Arrow.*|Digit\d|Meta.*|Control.*|Alt.*|F\d+|CapsLock|NumLock|KeyP|KeyQ|KeyF|KeyB|KeyG|KeyT|KeyX|KeyI)$/;
const STORE = 'fushimi.keys';

/** short label of a key as it is printed on the keyboard */
export function codeLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3); if (code.startsWith('Digit')) return code.slice(5); if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return ({ Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', Backspace: '⌫' } as Record<string, string>)[code] ?? code;
}

class KeyMap {
  /** action id -> the physical key the player chose; only those that differ from the default */
  private own: Record<string, string> = {};
  /** physical key -> the key the game listens for ('' = nothing any more); empty while everything is at its default */
  private map = new Map<string, string>();
  /** told after every change (labels on the screen) */
  readonly listeners: (() => void)[] = [];

  constructor() {
    try { const s = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, unknown>; for (const a of KEY_ACTIONS) if (typeof s[a.id] === 'string' && s[a.id] !== a.code && !RESERVED.test(s[a.id] as string)) this.own[a.id] = s[a.id] as string; } catch { /* storage may be unavailable */ }
    if (new Set(KEY_ACTIONS.map((a) => this.of(a.id))).size !== KEY_ACTIONS.length) this.own = {};     // a damaged store: two actions on one key
    this.build();
    for (const type of ['keydown', 'keyup'] as const) addEventListener(type, (e) => this.pass(type, e), { capture: true });
  }
  private build(): void {
    this.map.clear(); const chosen = KEY_ACTIONS.filter((a) => this.own[a.id]); for (const a of chosen) this.map.set(a.code, ''); for (const a of chosen) this.map.set(this.own[a.id], a.code);
  }
  private pass(type: 'keydown' | 'keyup', e: KeyboardEvent): void {
    if (!this.map.size || !e.isTrusted) return;
    const to = this.map.get(e.code), t = e.target as HTMLElement | null; if (to === undefined || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.stopImmediatePropagation(); if (!to) return;
    const k = new KeyboardEvent(type, { code: to, key: to.startsWith('Key') ? to.slice(3).toLowerCase() : to === 'Space' ? ' ' : to, repeat: e.repeat, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, bubbles: true, cancelable: true });
    if (!(t ?? window).dispatchEvent(k)) e.preventDefault();
  }
  /** the key an action has now */
  of(id: string): string { return this.own[id] ?? KEY_ACTIONS.find((a) => a.id === id)!.code; }
  label(id: string): string { return codeLabel(this.of(id)); }
  get changed(): boolean { return Object.keys(this.own).length > 0; }
  /** 'reserved': refused; an action: that one had the key and gets the old key of this one instead; null: free */
  set(id: string, code: string): 'reserved' | KeyAction | null {
    if (RESERVED.test(code)) return 'reserved';
    const was = this.of(id), other = code === was ? undefined : KEY_ACTIONS.find((a) => a.id !== id && this.of(a.id) === code);
    const put = (a: string, c: string): void => { if (KEY_ACTIONS.find((x) => x.id === a)!.code === c) delete this.own[a]; else this.own[a] = c; };
    put(id, code); if (other) put(other.id, was);
    this.save(); return other ?? null;
  }
  reset(): void { this.own = {}; this.save(); }
  private save(): void { try { localStorage.setItem(STORE, JSON.stringify(this.own)); } catch { /* storage may be unavailable */ } this.build(); for (const f of this.listeners) f(); }
}
export const keys = new KeyMap();
