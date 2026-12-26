/**
 * Touch controls: a stick for walking (left) and one for looking (right), and round buttons for use, jump, crouch, hint and the menu. They appear only once
 * the screen has been touched. The sticks fill the same fields as the gamepad, and the buttons send the same key presses as the keyboard, so nothing else
 * in the game has to know about them.
 */
const CSS = `
#touch{position:fixed;inset:0;z-index:7;pointer-events:none;display:none;touch-action:none;user-select:none;-webkit-user-select:none;font:600 13px system-ui,sans-serif;color:#f4ead8}
#touch.on{display:block}body.menu #touch,body.opening #touch{display:none}
#touch .st{position:absolute;bottom:calc(26px + env(safe-area-inset-bottom));width:124px;height:124px;border-radius:50%;border:2px solid rgba(244,234,216,.38);background:rgba(20,16,12,.24);pointer-events:auto;touch-action:none}
#touch .st i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px;border-radius:50%;background:rgba(244,234,216,.45);box-shadow:0 1px 6px rgba(0,0,0,.4)}
#touch .l{left:calc(22px + env(safe-area-inset-left))}#touch .r{right:calc(22px + env(safe-area-inset-right))}
#touch button{position:absolute;min-width:54px;height:54px;border-radius:27px;border:2px solid rgba(244,234,216,.45);background:rgba(20,16,12,.45);color:inherit;font:inherit;pointer-events:auto;touch-action:manipulation;padding:0 10px}
#touch button:active{background:rgba(244,234,216,.4)}
.hi-contrast #touch button,.hi-contrast #touch .st{background:#000;border-color:#fff;color:#fff}
@media (max-height:420px){#touch .st{width:104px;height:104px}}
`;
export class TouchControls {
  mx = 0; my = 0; lx = 0; ly = 0; active = false;
  private root = document.createElement('div');
  /** `enter`: start playing without a captured mouse; `leave`: open the menu */
  constructor(private enter: () => void, private leave: () => void) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); this.root.id = 'touch'; this.root.setAttribute('role', 'group'); this.root.setAttribute('aria-label', 'Touch controls · タッチ操作');
    this.stick('l', 'Walk · 歩く', (x, y) => { this.mx = x; this.my = -y; }); this.stick('r', 'Look around · 見回す', (x, y) => { this.lx = Math.sign(x) * x * x; this.ly = Math.sign(y) * y * y; });
    const key = (label: string, aria: string, code: string, css: string): void => { const b = document.createElement('button'); b.textContent = label; b.setAttribute('aria-label', aria); b.style.cssText = css; b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.press('keydown', code); }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => this.press('keyup', code)); this.root.append(b); };
    const R = 'right:calc(', B = 'px + env(safe-area-inset-right));bottom:calc(', E = 'px + env(safe-area-inset-bottom))';
    key('Use 使う', 'Use · 使う', 'KeyE', `${R}158${B}30${E}`); key('Jump 跳', 'Jump · ジャンプ', 'Space', `${R}158${B}94${E}`); key('Low 屈', 'Crouch · しゃがむ', 'KeyC', `${R}22${B}164${E}`); key('Hint', 'Ask for a hint · ヒント', 'KeyH', `${R}96${B}164${E}`);
    const m = document.createElement('button'); m.textContent = '☰'; m.setAttribute('aria-label', 'Menu · メニュー'); m.style.cssText = 'left:calc(12px + env(safe-area-inset-left));top:calc(12px + env(safe-area-inset-top))'; m.addEventListener('click', () => this.leave());
    const o = document.createElement('button'); o.textContent = '⚙'; o.setAttribute('aria-label', 'Settings · 設定'); o.style.cssText = 'left:calc(76px + env(safe-area-inset-left));top:calc(12px + env(safe-area-inset-top))'; o.addEventListener('click', () => { this.press('keydown', 'KeyO'); this.press('keyup', 'KeyO'); });
    this.root.append(m, o); document.body.append(this.root);
    addEventListener('touchstart', () => this.show(), { passive: true, once: true }); document.getElementById('info')?.addEventListener('touchend', (e) => { e.preventDefault(); this.show(); this.enter(); });
    addEventListener('blur', () => { this.mx = this.my = this.lx = this.ly = 0; });
  }
  private show(): void { this.active = true; this.root.classList.add('on'); }
  private press(type: 'keydown' | 'keyup', code: string): void { dispatchEvent(new KeyboardEvent(type, { code, key: code })); }
  private stick(side: 'l' | 'r', aria: string, set: (x: number, y: number) => void): void {
    const s = document.createElement('div'), k = document.createElement('i'); s.className = `st ${side}`; s.setAttribute('aria-label', aria); s.append(k); this.root.append(s); let id = -1;
    const move = (e: PointerEvent): void => { const b = s.getBoundingClientRect(), R = b.width / 2; let x = (e.clientX - b.left - R) / R, y = (e.clientY - b.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } k.style.transform = `translate(${x * R * 0.62}px,${y * R * 0.62}px)`; const m = Math.hypot(x, y); if (m < 0.14) { x = y = 0; } set(x, y); };
    s.addEventListener('pointerdown', (e) => { id = e.pointerId; try { s.setPointerCapture(id); } catch { /* a synthetic event has no pointer to capture */ } move(e); }); s.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    for (const ev of ['pointerup', 'pointercancel'] as const) s.addEventListener(ev, (e) => { if (e.pointerId !== id) return; id = -1; k.style.transform = ''; set(0, 0); });
  }
}

/** short vibrations of a gamepad or a phone, for steps and bells; nothing where the device has none */
export class Haptics {
  on = true; touch = false;
  pulse(strength: number, ms: number): void {
    if (!this.on) return;
    const pad = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].find((g) => g?.connected) : undefined;
    const act = (pad as unknown as { vibrationActuator?: { playEffect?: (k: string, o: object) => Promise<unknown> } } | undefined)?.vibrationActuator;
    act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => { /* not supported by this pad */ });
    if (this.touch && typeof navigator.vibrate === 'function') navigator.vibrate(Math.round(ms * (0.3 + 0.7 * strength)));
  }
}
