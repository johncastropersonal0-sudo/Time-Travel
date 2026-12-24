import * as THREE from 'three';
import type { Controller } from '../player/Controller';
import type { FinishPass } from '../post/FinishPass';
import type { Gallery } from './Gallery';

/**
 * Photo mode (K): the interface disappears, the camera floats free (the walking keys, Space and C for up and down, Shift faster) within a few dozen metres of
 * where one stood, the background can blur, and three looks tint the picture. Enter saves a PNG postcard with the era and the date on a thin band and
 * keeps a smaller copy in the gallery of this browser. K or Esc puts the walker back exactly where they were. Costs nothing while off.
 */
const CSS = `body.photo>*:not(canvas):not(#photobar):not(#gallery):not(#toast):not(#captions){visibility:hidden!important}
#photobar{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99;display:none;flex-wrap:wrap;gap:6px;justify-content:center;max-width:96vw;transition:opacity .6s}
body.photo #photobar{display:flex}body.photo #photobar.rest{opacity:0}#photobar:hover,#photobar:focus-within{opacity:1!important}
#photobar button{font:600 13px system-ui,sans-serif;padding:7px 13px;border-radius:999px;border:1px solid rgba(244,234,216,.35);background:rgba(20,16,12,.72);color:#f4ead8;cursor:pointer}#photobar button:focus-visible{outline:2px solid #ffd696}
#photobar b{opacity:.65;margin-right:.45em;font-weight:600}.hi-contrast #photobar button{background:#000;border:2px solid #fff;color:#fff}.large-text #photobar button{font-size:17px}`;
interface Look { id: string; name: [string, string]; lo?: [number, number, number]; hi?: [number, number, number]; sat?: number; grain?: number }
const LOOKS: Look[] = [
  { id: 'none', name: ['As it is', 'そのまま'] },
  { id: 'sepia', name: ['Edo sepia', '江戸のセピア'], lo: [1.12, 0.94, 0.7], hi: [1.12, 1.0, 0.8], sat: 0.06, grain: 0.35 },
  { id: 'film', name: ['Meiji film', '明治の写真'], lo: [0.92, 1.0, 1.04], hi: [1.08, 1.02, 0.9], sat: 0.32, grain: 1 },
  { id: 'ink', name: ['Ink', '墨'], lo: [0.92, 0.95, 1.0], hi: [1.03, 1.01, 0.97], sat: 0, grain: 0.2 },
];
const RANGE = 32;
export class PhotoMode {
  on = false; blur = false; look = 0; private want: 'save' | 'share' | null = null; private bar = document.createElement('div'); private b: Record<string, HTMLButtonElement> = {}; private idle = 0;
  private back = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, eye: 0, crouch: false, fly: false, boost: 1 }; private lo = new THREE.Vector3(); private hi = new THREE.Vector3();
  onToggle: ((on: boolean) => void) | null = null;
  constructor(private canvas: HTMLCanvasElement, private ctl: Controller, private caption: () => string, private era: () => string, private toast: (s: string) => void, private gallery: Gallery, private allowed: () => boolean) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); const bar = this.bar; bar.id = 'photobar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Photo mode · 写真モード');
    const add = (id: string, key: string, label: string, run: () => void): void => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<b>${key}</b><span>${label}</span>`; b.addEventListener('click', (e) => { e.stopPropagation(); run(); this.stir(); }); b.addEventListener('mousedown', (e) => e.stopPropagation()); this.b[id] = b; bar.append(b); };
    add('save', 'Enter', 'Save · 保存', () => { this.want = 'save'; }); add('share', 'T', 'Share · 共有', () => { this.want = 'share'; }); add('look', 'F', '', () => this.next()); add('blur', 'B', '', () => this.setBlur(!this.blur)); add('gallery', 'G', 'Gallery · アルバム', () => gallery.show()); add('full', 'X', 'Full screen · 全画面', () => fullscreen()); add('exit', 'K', 'Back · 戻る', () => this.set(false)); document.body.append(bar); this.labels();
    // in photo mode these keys belong to the camera: they are taken before the rest of the game sees them
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return; const typing = /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement as HTMLElement | null)?.tagName ?? '');
      if (e.code === 'KeyK' && !e.repeat && !typing && !gallery.open) { this.set(!this.on); return; } if (!this.on || gallery.open) return;
      const act: Record<string, () => void> = { Escape: () => this.set(false), Enter: () => { this.want = 'save'; }, KeyT: () => { this.want = 'share'; }, KeyF: () => this.next(), KeyB: () => this.setBlur(!this.blur), KeyG: () => gallery.show(), KeyX: () => fullscreen() }, f = act[e.code];
      if (f) { if (e.code === 'Enter' && (document.activeElement as HTMLElement | null)?.closest('#photobar')) return; e.stopImmediatePropagation(); e.preventDefault(); if (!e.repeat) f(); this.stir(); } else if (!/^(Key[WASDC]|Arrow|Shift|Space|Tab)/.test(e.code)) e.stopImmediatePropagation();
    }, true);
  }
  private labels(): void { const L = LOOKS[this.look].name; this.b.look.lastElementChild!.textContent = `Look: ${L[0]} · ${L[1]}`; this.b.blur.lastElementChild!.textContent = this.blur ? 'Blur: on · ぼかし：オン' : 'Blur: off · ぼかし：オフ'; this.b.blur.setAttribute('aria-pressed', String(this.blur)); }
  private next(): void { this.look = (this.look + 1) % LOOKS.length; this.labels(); }
  private setBlur(on: boolean): void { this.blur = on; this.labels(); }
  private stir(): void { this.idle = 0; this.bar.classList.remove('rest'); }
  set(on: boolean): void {
    if (on === this.on || (on && !this.allowed())) return; this.on = on; const c = this.ctl, b = this.back; document.body.classList.toggle('photo', on); this.stir();
    if (on) { b.pos.copy(c.pos); b.yaw = c.yaw; b.pitch = c.pitch; b.eye = c.eyeY; b.crouch = c.crouch; b.fly = c.fly; b.boost = c.boost; c.setAuto(false); if (c.crouch) { c.pos.y = c.eyeY - 1.7; c.crouch = false; } c.fly = true; c.boost = Math.min(c.boost, 1) * 0.8; }
    else { c.fly = b.fly; c.boost = b.boost; c.pos.copy(b.pos); c.yaw = b.yaw; c.pitch = b.pitch; c.eyeY = b.eye; c.crouch = b.crouch; c.vy = 0; c.grounded = true; (document.activeElement as HTMLElement | null)?.blur(); }
    this.onToggle?.(on);
  }
  /** every frame in photo mode: the camera stays near the walker; the bar fades when it is not needed */
  update(dt: number): void {
    if (!this.on) return; const p = this.ctl.pos, o = this.back.pos, dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z, d = Math.hypot(dx, dy, dz); if (d > RANGE) p.set(o.x + dx * RANGE / d, o.y + dy * RANGE / d, o.z + dz * RANGE / d);
    if ((this.idle += dt) > 5) this.bar.classList.add('rest');
  }
  /** the chosen look, over the grade of the era */
  tint(f: FinishPass): void { if (!this.on) return; const L = LOOKS[this.look]; if (!L.lo || !L.hi) return; f.tone.lo.copy(this.lo.fromArray(L.lo)); f.tone.hi.copy(this.hi.fromArray(L.hi)); f.tone.sat = L.sat ?? 1; f.grain = Math.max(f.grain, L.grain ?? 0); }
  /** call right after the frame is drawn: copies it (same task, so the buffer is still there) when a shot was asked for */
  afterRender(): void {
    if (!this.want) return;
    const how = this.want; this.want = null; const c = this.canvas, o = document.createElement('canvas'), band = Math.round(c.height * 0.055); o.width = c.width; o.height = c.height + band;
    const g = o.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0); g.fillStyle = '#14100c'; g.fillRect(0, c.height, o.width, band);
    g.fillStyle = '#f4ead8'; g.font = `600 ${Math.round(band * 0.42)}px ui-serif,Georgia,serif`; g.textBaseline = 'middle'; g.fillText(this.caption(), band * 0.6, c.height + band / 2); g.textAlign = 'right'; g.fillStyle = '#d94423'; g.fillText('伏見稲荷大社', o.width - band * 0.6, c.height + band / 2);
    const s = Math.min(1, 1280 / o.width), t = document.createElement('canvas'); t.width = Math.round(o.width * s); t.height = Math.round(o.height * s); t.getContext('2d')!.drawImage(o, 0, 0, t.width, t.height); const era = this.era(); t.toBlob((j) => { if (j) void this.gallery.keep(j, era); }, 'image/jpeg', 0.86);
    o.toBlob((b) => {
      if (!b) return; const f = new File([b], `fushimi-inari-${era.toLowerCase()}.png`, { type: 'image/png' });
      if (how === 'share') { if (navigator.canShare?.({ files: [f] })) { navigator.share({ files: [f], title: 'Fushimi Inari · 伏見稲荷' }).catch(() => undefined); return; } this.toast('This browser cannot share pictures, so it was saved instead · 共有できないため保存しました'); }
      download(b, f.name); if (how === 'save') this.toast('Postcard saved · 絵はがきを保存しました');
    }, 'image/png');
  }
}
export function download(b: Blob, name: string): void { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
/** the whole screen, or back; needs a click or key press, which it always has here */
export function fullscreen(): void { if (document.fullscreenElement) void document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => undefined); }
/** share the address of the game, or copy it where there is no share sheet */
export function shareGame(toast: (s: string) => void): void {
  const url = location.origin + location.pathname; if (navigator.share) { navigator.share({ title: 'Fushimi Inari Taisha: Time Travel · 伏見稲荷大社', url }).catch(() => undefined); return; }
  navigator.clipboard?.writeText(url).then(() => toast('Link copied · リンクをコピーしました'), () => toast(url));
}
