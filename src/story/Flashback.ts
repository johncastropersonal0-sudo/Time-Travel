import * as THREE from 'three';
import type { AudioEngine } from '../audio/Audio';
import type { Controller } from '../player/Controller';
import type { World } from '../world/World';
import { glowTexture } from './Ending';
import type { Opening } from './Opening';

/**
 * A memory the fire guardian tells, played out on the mountain around the player: the camera is taken over, the picture goes soft and golden, and a pale
 * figure acts the memory out while the guardian speaks. The sentences of the memory steer it (`heard()`): the first sets the scene, the second sends
 * the figure up the path with a flame, the third lets the wind come and the flame go out, and time breaks (cracks, a flash, the colour drains), the
 * fourth lets it heal. Movement and every key are held back; Enter or Space skips it, but only a flashback that has been seen once before.
 */
export type FlashKind = 'flame-out';
const SEEN = 'fushimi.seen';
const FREE = new Set(['KeyL', 'KeyM', 'KeyO', 'KeyP', 'Escape', 'Tab']);
const CSS = `
#flash{position:fixed;inset:0;z-index:21;pointer-events:none;display:none}
body.flash #flash{display:block}
body.flash #stage,body.flash #year,body.flash #loc,body.flash #cross,body.flash #prompt,body.flash #card{visibility:hidden}
#flash .tone{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 46%,rgba(255,214,140,.10),rgba(70,40,10,.18) 58%,rgba(20,10,2,.62));opacity:0}
#flash .grey{position:absolute;inset:0;backdrop-filter:grayscale(0) contrast(1);-webkit-backdrop-filter:grayscale(0) contrast(1)}
#flash canvas{position:absolute;inset:0;width:100%;height:100%;opacity:0}
#flash .white{position:absolute;inset:0;background:#fff;opacity:0}
`;
const ease = (u: number): number => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const SPAN = 17;                                    // metres of path the figure climbs, either side of where the player stands
const CLIMB = 24;                                   // seconds the climb would take if nothing happened

export class Flashback {
  active = false;
  private tone = document.createElement('div'); private grey = document.createElement('div'); private cracks = document.createElement('canvas'); private white = document.createElement('div'); private root = document.createElement('div');
  private g = this.cracks.getContext('2d')!; private lines: number[][] = []; private drawn = -1;
  private figure = new THREE.Group(); private body: THREE.Mesh; private flame: THREE.Sprite; private tex: THREE.Texture; private mats: THREE.Material[] = []; private geos: THREE.BufferGeometry[] = [];
  private t = 0; private beat = 0; private beatAt = 0; private can = false; private shake = 0;
  private s0 = 0; private dir = 1; private u = 0; private out = 0; private broke = 0; private blur = -1;
  private cam = new THREE.Vector3(); private target = new THREE.Vector3(); private yaw = 0; private pitch = 0; private fig = new THREE.Vector3(); private seen = new Set<string>();
  private lastGrey = -1; private lastTone = -1; private lastWhite = -1;

  constructor(private world: World, private player: Controller, private audio: AudioEngine, private opening: Opening, group: THREE.Group) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    this.root.id = 'flash'; this.cracks.width = 640; this.cracks.height = 360; this.root.append(this.tone, this.grey, this.cracks, this.white); this.tone.className = 'tone'; this.grey.className = 'grey'; this.white.className = 'white'; document.body.append(this.root);
    try { for (const k of JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]) this.seen.add(k); } catch { /* storage may be unavailable */ }
    // the cracks of broken time: jagged lines out of one point, each with a few branches, made once
    let a = 11; const rnd = (): number => (a = (a * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 16; i++) {
      let x = 0.5 + (rnd() - 0.5) * 0.06, y = 0.46, ang = (i / 16) * 6.283 + rnd() * 0.3; const L = [x, y];
      for (let k = 0; k < 14; k++) { ang += (rnd() - 0.5) * 0.9; const d = 0.03 + rnd() * 0.05; x += Math.cos(ang) * d * 0.9; y += Math.sin(ang) * d; L.push(x, y); }
      this.lines.push(L);
    }
    // the figure: a robe, a head, two arms that hold a small flame; pale like something remembered
    const mat = new THREE.MeshBasicMaterial({ color: 0xf3dcaa, transparent: true, opacity: 0.8, depthWrite: false, fog: false }); this.mats.push(mat);
    const part = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.Mesh => { this.geos.push(g); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); this.figure.add(m); return m; };
    this.body = part(new THREE.ConeGeometry(0.3, 1.3, 12), 0, 0.68, 0); part(new THREE.SphereGeometry(0.14, 14, 10), 0, 1.48, 0.02);
    for (const s of [-1, 1]) { const arm = part(new THREE.CylinderGeometry(0.045, 0.04, 0.5, 6), s * 0.13, 1.12, 0.2); arm.rotation.x = Math.PI / 2 + 0.25; arm.rotation.z = s * 0.2; }
    this.tex = glowTexture(false);
    this.flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: new THREE.Color(2.6, 1.7, 0.7), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.mats.push(this.flame.material);
    this.flame.position.set(0, 1.08, 0.42); this.figure.add(this.flame); this.figure.visible = false; group.add(this.figure);
    addEventListener('keydown', this.onKey, true);
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.active || e.ctrlKey || e.metaKey || /^F\d/.test(e.code) || FREE.has(e.code)) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (this.can && !e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')) this.end();
  };

  /** the memory begins: call before its first sentence is said */
  start(kind: FlashKind): void {
    if (this.active) return;
    this.active = true; this.t = this.beat = this.beatAt = this.out = this.broke = this.shake = 0; this.u = 0; this.drawn = -1; this.can = this.seen.has(kind);
    this.seen.add(kind); try { localStorage.setItem(SEEN, JSON.stringify([...this.seen])); } catch { /* storage may be unavailable */ }
    const p = this.player, n = this.world.path.nearest(p.pos.x, p.pos.z); this.s0 = n.s;
    const up = this.world.frame(n.s + 8, 0), down = this.world.frame(n.s - 8, 0); this.dir = this.world.walkAt(up.x, up.z) >= this.world.walkAt(down.x, down.z) ? 1 : -1;
    this.cam.set(p.pos.x, p.pos.y + 1.7, p.pos.z); this.yaw = p.yaw; this.pitch = p.pitch; this.target.copy(this.cam);
    this.figure.visible = true; this.flame.visible = true; this.place(0); this.player.crouch = false; this.player.scene = this.frame;
    document.body.classList.add('flash'); this.paint(0, 0, 0, 0);
  }
  /** the next sentence of the memory is being said */
  heard(): void { if (this.active) { this.beat++; this.beatAt = this.t; } }
  /** over, however it came to that */
  end(): void {
    if (!this.active) return;
    this.active = false; this.figure.visible = false; this.player.scene = null; document.body.classList.remove('flash'); this.paint(0, 0, 0, 0); this.cracks.style.opacity = '0'; this.setBlur(0);
  }
  abort(): void { this.end(); }

  /** the figure at `u` (0..1) along its climb */
  private place(u: number): void {
    const s = this.s0 + this.dir * (-SPAN + 2 * SPAN * u), f = this.world.frame(s, 0), ahead = this.world.frame(s + this.dir * 1.5, 0);
    this.fig.set(f.x, this.world.walkAt(f.x, f.z), f.z); this.figure.position.copy(this.fig); this.figure.rotation.y = Math.atan2(ahead.x - f.x, ahead.z - f.z);
  }
  private setBlur(b: number): void { if (Math.abs(b - this.blur) > 0.05) { this.blur = b; this.opening.look(1, b); } }

  /** every frame: the camera and the figure (the screen effects are painted only when they change) */
  private frame = (_: number, cam: THREE.PerspectiveCamera): void => {
    const sh = this.shake * 0.05;
    cam.position.set(this.cam.x + sh * Math.sin(this.t * 63), this.cam.y + sh * Math.sin(this.t * 71), this.cam.z + sh * Math.cos(this.t * 57)); cam.rotation.set(this.pitch, this.yaw, 0);
  };

  update(dt: number, waiting: boolean): void {
    if (!this.active) return;
    const t = (this.t += dt), c = this.beat, since = t - this.beatAt;
    // the climb: starts with the second sentence, stops when the wind has taken the flame
    const climbing = c >= 2 && this.out < 1; if (climbing) this.u = Math.min(1, this.u + dt / CLIMB);
    this.place(this.u); const walk = climbing ? 1 : 0, bob = Math.abs(Math.sin(t * 5.4)) * 0.05 * walk;
    this.figure.position.y += bob; this.body.rotation.z = Math.sin(t * 2.7) * 0.05 * walk; this.figure.rotation.x = 0.1 * walk + (this.out >= 1 ? 0.22 : 0);
    // the flame: steady, then it gutters in the wind (third sentence) and goes out
    if (c >= 3) this.out = Math.min(1, since / 3.2);
    const gust = c >= 3 ? 0.6 + 0.4 * Math.sin(t * 31) * (1 - this.out) : 1, size = this.out >= 1 ? 0 : (0.62 + 0.04 * Math.sin(t * 9)) * gust * (1 - ease(this.out) * 0.8);
    this.flame.scale.setScalar(Math.max(0.001, size)); this.flame.visible = size > 0.01;
    // time breaks a moment after the flame is gone: cracks, a flash, the colour drains, a shake that dies away
    if (c >= 3) { const b = (since - 3.4) / 1.2; if (b > 0 && this.broke === 0) { this.audio.cue('ring'); this.shake = 1; } this.broke = Math.min(1, Math.max(0, b)); }
    this.shake = Math.max(0, this.shake - dt * 0.7);
    const heal = c >= 4 ? ease((t - this.beatAt) / 5) : 0, flash = this.broke > 0 && this.broke < 1 ? Math.max(0, 1 - this.broke * 7) : c >= 4 ? Math.max(0, 0.6 - (t - this.beatAt) * 0.8) : 0;
    this.paint(ease(Math.min(1, t / 2.5)) * (1 - heal * 0.6), this.broke * (1 - heal), flash * 0.9, (1 - heal) * ease(this.broke * 2));
    this.setBlur(2.6 * ease(Math.min(1, t / 2.5)) * (1 - ease(this.broke * 3) * 0.7) * (1 - heal));
    this.figure.visible = this.broke < 0.55 || c < 3;
    // the camera: beside the path, a little below the figure, turning to follow it up the slope
    const side = this.world.frame(this.s0 - this.dir * 9, 4.2), eye = this.world.walkAt(side.x, side.z) + 1.7;
    this.cam.lerp(this.target.set(side.x, eye + 0.12 * Math.sin(t * 0.4), side.z), 1 - Math.exp(-dt * 1.6));
    const dx = this.fig.x - this.cam.x, dy = this.fig.y + 1.3 - this.cam.y, dz = this.fig.z - this.cam.z, k = 1 - Math.exp(-dt * 2.2);
    this.yaw += wrap(Math.atan2(-dx, -dz) - this.yaw) * k; this.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - this.pitch) * k;
    if (c >= 4 && !waiting && this.broke >= 1 && t - this.beatAt > 5) this.end();
  }

  /** the golden tone, the cracks (drawn out to `crack`, 0..1), a white flash, and how grey the picture is; each touches the page only when it changed */
  private paint(tone: number, crack: number, white: number, grey: number): void {
    const tq = Math.round(tone * 100), wq = Math.round(white * 100), gq = Math.round(grey * 100);
    if (tq !== this.lastTone) { this.lastTone = tq; this.tone.style.opacity = String(tq / 100); }
    if (wq !== this.lastWhite) { this.lastWhite = wq; this.white.style.opacity = String(wq / 100); }
    if (gq !== this.lastGrey) { this.lastGrey = gq; const f = `grayscale(${gq / 100}) contrast(${1 + gq / 400}) brightness(${1 - gq / 500})`; this.grey.style.backdropFilter = f; this.grey.style.setProperty('-webkit-backdrop-filter', f); }
    const q = Math.round(crack * 30); if (q === this.drawn) return; this.drawn = q;
    const g = this.g, W = this.cracks.width, H = this.cracks.height; g.clearRect(0, 0, W, H); this.cracks.style.opacity = q > 0 ? '1' : '0'; if (q === 0) return;
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? 'rgba(255,248,230,0.95)' : 'rgba(20,10,0,0.75)'; g.lineWidth = pass ? 1.6 : 4;
      for (const L of this.lines) { const n = Math.min(L.length / 2, 1 + Math.floor((crack * L.length) / 2)); g.beginPath(); g.moveTo(L[0] * W, L[1] * H); for (let i = 1; i < n; i++) g.lineTo(L[i * 2] * W, L[i * 2 + 1] * H); g.stroke(); }
    }
  }

  dispose(): void {
    this.end(); removeEventListener('keydown', this.onKey, true); this.root.remove(); this.figure.removeFromParent();
    for (const m of this.mats) m.dispose(); for (const g of this.geos) g.dispose(); this.tex.dispose();
  }
}
