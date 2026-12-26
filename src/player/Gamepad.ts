/**
 * Gamepad support: left stick walks, right stick looks, A jumps, B crouches (toggle), X uses (E), LB/RB or the triggers walk briskly, Y opens the settings.
 * The sticks are analog values read by the controller; the buttons are turned into the same key presses the keyboard makes, so every key handler of the game works unchanged.
 * Polled once per frame, and nothing at all happens until a pad is connected and moved.
 */
const DEAD = 0.18;
const BUTTONS: [number, string][] = [[0, 'Space'], [1, 'KeyC'], [2, 'KeyE'], [3, 'KeyO'], [4, 'ShiftLeft'], [5, 'ShiftLeft'], [6, 'ShiftLeft'], [7, 'ShiftLeft']];
export class GamepadInput {
  /** analog walk (x right, y forward) and look (x right, y down), each -1..1, 0 when no pad is used */
  mx = 0; my = 0; lx = 0; ly = 0; active = false;
  /** something on the pad is being held or pushed right now */ get busy(): boolean { return this.active && (this.down.size > 0 || !!(this.mx || this.my || this.lx || this.ly)); }
  private down = new Set<string>();
  private dz = (v: number): number => Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD);
  poll(): void {
    const pad = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].find((g) => g?.connected) : undefined;
    if (!pad) { if (this.active) { this.release(); this.mx = this.my = this.lx = this.ly = 0; this.active = false; } return; }
    this.mx = this.dz(pad.axes[0] ?? 0); this.my = -this.dz(pad.axes[1] ?? 0); this.lx = this.dz(pad.axes[2] ?? 0); this.ly = this.dz(pad.axes[3] ?? 0);
    const now = new Set<string>(); for (const [i, code] of BUTTONS) if (pad.buttons[i]?.pressed) now.add(code);
    if (now.size || this.mx || this.my || this.lx || this.ly) this.active = true;
    for (const c of now) if (!this.down.has(c)) this.key('keydown', c);
    for (const c of this.down) if (!now.has(c)) this.key('keyup', c);
    this.down = now;
  }
  private key(type: 'keydown' | 'keyup', code: string): void { dispatchEvent(new KeyboardEvent(type, { code, key: code })); }
  private release(): void { for (const c of this.down) this.key('keyup', c); this.down.clear(); }
}
