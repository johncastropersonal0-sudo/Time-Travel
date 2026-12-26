import { comfort, veil } from '../core/Comfort';
import * as THREE from 'three';
import type { AudioEngine } from '../audio/Audio';
import type { Controller } from '../player/Controller';
import type { World } from '../world/World';
import { glowTexture } from './Ending';
import type { Opening } from './Opening';

/**
 * A memory the fire guardian tells, played out on the mountain around the player: the camera is taken over, the picture goes soft and golden, and a pale
 * figure acts the memory out while the guardian speaks. The sentences of the memory steer it (`heard()`): the first sets the scene, the second sends
 * the figure up the path with a flame, the third lets the wind come and the flame go out, and time breaks (sparks fly from the dead flame, a ring of light runs out, the picture stutters, a flash, the colour drains), the
 * fourth lets it heal. Movement and every key are held back; Enter or Space skips it, but only a flashback that has been seen once before.
 */
export type FlashKind = 'flame-out' | 'hands' | 'bearers' | 'wire' | 'child';
const SPARKS = 80;
const SEEN = 'fushimi.seen';
const FREE = new Set(['KeyL', 'KeyM', 'KeyO', 'KeyP', 'Escape', 'Tab']);
const CSS = `
#flash{position:fixed;inset:0;z-index:21;pointer-events:none;display:none}
body.flash #flash{display:block}
body.flash #stage,body.flash #year,body.flash #loc,body.flash #cross,body.flash #prompt,body.flash #card{visibility:hidden}
#flash .tone{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 46%,rgba(255,214,140,.10),rgba(70,40,10,.18) 58%,rgba(20,10,2,.62));opacity:0}
#flash .grey{position:absolute;inset:0;backdrop-filter:grayscale(0) contrast(1);-webkit-backdrop-filter:grayscale(0) contrast(1)}
#flash .white{position:absolute;inset:0;background:#fff;opacity:0}
`;
const ease = (u: number): number => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const SPAN = 17;                                    // metres of path the figure climbs, either side of where the player stands
const CLIMB = 24;                                   // seconds the climb would take if nothing happened

export class Flashback {
  active = false;
  /** set by the game: the memory is played in the modern day at night, at the great gate; `on` false puts the era, the light and the player back */
  onStage: ((on: boolean) => void) | null = null;
  private tone = document.createElement('div'); private grey = document.createElement('div'); private white = document.createElement('div'); private root = document.createElement('div');
  private figure = new THREE.Group(); private body: THREE.Mesh; private flame: THREE.Sprite; private tex: THREE.Texture; private mats: THREE.Material[] = []; private geos: THREE.BufferGeometry[] = [];
  private kind: FlashKind = 'flame-out'; private pair = new THREE.Group(); private kid = new THREE.Group(); private elder = new THREE.Group(); private lamp: THREE.Sprite; private rx = 0; private rz = 0; private tx = 0; private tz = 0; private t = 0; private beat = 0; private beatAt = 0; private can = false; private shake = 0;
  private s0 = 0; private dir = 1; private u = 0; private out = 0; private broke = 0; private blur = -1;
  private cam = new THREE.Vector3(); private target = new THREE.Vector3(); private yaw = 0; private pitch = 0; private fig = new THREE.Vector3(); private seen = new Set<string>();
  private sparks: THREE.Points; private spark = new Float32Array(SPARKS * 3); private sv = new Float32Array(SPARKS * 3); private sparkT = -1; private ring: THREE.Mesh; private home = new THREE.Vector3(); private homeYaw = 0; private canvas: HTMLElement | null = null; private stut = -1; private wp = new THREE.Vector3();
  private lampBox: THREE.Mesh | null = null; private pulses: THREE.Sprite[] = []; private wire = new THREE.Group(); private click = -1;
  private line: THREE.Group[] = []; private poles: THREE.Object3D[] = [];
  private lastGrey = -1; private lastTone = -1; private lastWhite = -1;

  constructor(private world: World, private player: Controller, private audio: AudioEngine, private opening: Opening, group: THREE.Group) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    this.root.id = 'flash'; this.root.append(this.tone, this.grey, this.white); this.tone.className = 'tone'; this.grey.className = 'grey'; this.white.className = 'white'; document.body.append(this.root);
    try { for (const k of JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]) this.seen.add(k); } catch { /* storage may be unavailable */ }
    // the figure: a robe, a head, two arms that hold a small flame; pale like something remembered
    const mat = new THREE.MeshBasicMaterial({ color: 0xf3dcaa, transparent: true, opacity: 0.8, depthWrite: false, fog: false }); this.mats.push(mat);
    const part = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.Mesh => { this.geos.push(g); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); this.figure.add(m); return m; };
    this.body = part(new THREE.ConeGeometry(0.3, 1.3, 12), 0, 0.68, 0); part(new THREE.SphereGeometry(0.14, 14, 10), 0, 1.48, 0.02);
    for (const s of [-1, 1]) { const arm = part(new THREE.CylinderGeometry(0.045, 0.04, 0.5, 6), s * 0.13, 1.12, 0.2); arm.rotation.x = Math.PI / 2 + 0.25; arm.rotation.z = s * 0.2; }
    this.tex = glowTexture(false);
    this.flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: new THREE.Color(2.6, 1.7, 0.7), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.mats.push(this.flame.material);
    this.flame.position.set(0, 1.08, 0.42); this.figure.add(this.flame); this.figure.visible = false; group.add(this.figure);
    // the second scene: an old person and a small child walk hand in hand, a lantern in the joined hands
    const person = (to: THREE.Group, h: number, r: number, lean: number): void => {
      const add = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.Mesh => { this.geos.push(g); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); to.add(m); return m; };
      add(new THREE.ConeGeometry(r, h * 0.9, 12), 0, h * 0.45, 0).rotation.x = lean; add(new THREE.SphereGeometry(r * 0.46, 14, 10), 0, h * 0.97, 0.03 + lean * 0.5);
    };
    person(this.elder, 1.5, 0.3, 0.16); person(this.kid, 0.82, 0.17, 0.04);
    const warm = new THREE.MeshBasicMaterial({ color: 0xffcf7a, fog: false }); this.mats.push(warm);
    const lamp = new THREE.Mesh(this.own(new THREE.BoxGeometry(0.1, 0.14, 0.1)), warm); lamp.position.set(0, 0.5, 0.05); this.pair.add(lamp); this.lampBox = lamp;
    this.lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: new THREE.Color(2.4, 1.6, 0.7), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.mats.push(this.lamp.material);
    this.lamp.position.set(0, 0.52, 0.05); this.pair.add(this.lamp, this.elder, this.kid); this.pair.visible = false; group.add(this.pair);
    for (const [x, a] of [[-0.18, 0.55], [0.18, -0.55]] as const) { const arm = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.035, 0.03, 0.62, 6)), mat); arm.position.set(x, 0.78, 0.04); arm.rotation.z = a; this.pair.add(arm); }
    // the third scene: a line of people carry water up the mountain, a yoke over each one's shoulders and a bucket at each end
    const bucket = new THREE.MeshBasicMaterial({ color: 0xd9b57a, fog: false }); this.mats.push(bucket);
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group(); person(g, 1.38 + (i % 2) * 0.12, 0.26, 0.08);
      const pole = new THREE.Group(); pole.position.set(0, 1.18, 0.02); g.add(pole); this.poles.push(pole);
      pole.add(new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.02, 0.02, 1.15, 5)), mat)); (pole.children[0] as THREE.Mesh).rotation.z = Math.PI / 2;
      for (const x of [-0.55, 0.55]) { const b = new THREE.Mesh(this.own(new THREE.BoxGeometry(0.17, 0.19, 0.17)), bucket); b.position.set(x, -0.28, 0); pole.add(b); }
      g.visible = false; group.add(g); this.line.push(g);
    }
    // the fourth scene: a telegraph wire between two poles above the pair; pulses of light run down it, then the flame is passed from the old hand to the small one
    const dark = new THREE.MeshBasicMaterial({ color: 0x1a1410, fog: false }); this.mats.push(dark);
    for (const z of [-9, 9]) { const pole = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.07, 0.09, 3.2, 6)), dark); pole.position.set(1.1, 1.6, z); this.wire.add(pole); }
    const cord = new THREE.Mesh(this.own(new THREE.BoxGeometry(0.02, 0.02, 18)), dark); cord.position.set(1.1, 3.0, 0); this.wire.add(cord);
    const pm = new THREE.SpriteMaterial({ map: this.tex, color: new THREE.Color(1.6, 1.9, 2.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }); this.mats.push(pm);
    for (let i = 0; i < 6; i++) { const sp = new THREE.Sprite(pm); sp.scale.setScalar(0.5); sp.visible = false; this.wire.add(sp); this.pulses.push(sp); }
    this.wire.visible = false; this.pair.add(this.wire);
    // time breaking: sparks out of the dead flame and one ring of light that runs out from it
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(this.spark, 3)); this.geos.push(sg);
    const sm = new THREE.PointsMaterial({ map: this.tex, color: new THREE.Color(2.2, 1.5, 0.8), size: 0.34, sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }); this.mats.push(sm);
    this.sparks = new THREE.Points(sg, sm); this.sparks.frustumCulled = false; this.sparks.visible = false; group.add(this.sparks);
    const rm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.5, 1.1), blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }); this.mats.push(rm);
    this.ring = new THREE.Mesh(this.own(new THREE.RingGeometry(0.94, 1, 64)), rm); this.ring.visible = false; group.add(this.ring);
    addEventListener('keydown', this.onKey, true);
  }
  private own<G extends THREE.BufferGeometry>(g: G): G { this.geos.push(g); return g; }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.active || e.ctrlKey || e.metaKey || /^F\d/.test(e.code) || FREE.has(e.code)) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (this.can && !e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')) this.end();
  };

  /** the memory begins: call before its first sentence is said */
  start(kind: FlashKind): void {
    if (this.active) return; veil();
    this.kind = kind; this.active = true; this.t = this.beat = this.beatAt = this.out = this.broke = this.shake = 0; this.u = 0; this.stut = -1; this.sparkT = -1; this.click = -1; this.can = this.seen.has(kind);
    this.seen.add(kind); try { localStorage.setItem(SEEN, JSON.stringify([...this.seen])); } catch { /* storage may be unavailable */ }
    const p = this.player; this.home.copy(p.pos); this.homeYaw = p.yaw; this.onStage?.(true);
    const gate = this.world.landmarks.find((l) => l.id === 'entrance'); if (gate) p.place(gate.x, gate.z, gate.yaw);
    const n = this.world.path.nearest(p.pos.x, p.pos.z); this.s0 = n.s + SPAN * 0.5;
    const up = this.world.frame(n.s + 8, 0), down = this.world.frame(n.s - 8, 0); this.dir = this.world.walkAt(up.x, up.z) >= this.world.walkAt(down.x, down.z) ? 1 : -1;
    this.cam.set(p.pos.x, p.pos.y + 1.7, p.pos.z); this.yaw = p.yaw; this.pitch = p.pitch; this.target.copy(this.cam);
    const hands = kind === 'hands' || kind === 'wire', bear = kind === 'bearers'; this.wire.visible = kind === 'wire'; this.figure.visible = kind === 'flame-out' || kind === 'child'; this.pair.visible = hands; this.flame.visible = this.figure.visible; this.figure.scale.setScalar(kind === 'child' ? 0.62 : 1); this.flame.position.set(0, 1.08, 0.42); (this.flame.material as THREE.SpriteMaterial).color.setRGB(2.6, 1.7, 0.7); for (const g of this.line) g.visible = bear; this.place(0); this.player.crouch = false; this.player.scene = this.frame;
    document.body.classList.add('flash'); this.paint(0, 0, 0);
  }
  /** the next sentence of the memory is being said */
  heard(): void { if (this.active) { this.beat++; this.beatAt = this.t; } }
  /** over, however it came to that */
  end(): void {
    if (!this.active) return; veil();
    this.active = false; this.figure.visible = false; this.pair.visible = false; this.wire.visible = false; for (const g of this.line) g.visible = false; this.player.scene = null; document.body.classList.remove('flash'); this.paint(0, 0, 0); this.setBlur(0);
    this.sparks.visible = false; this.ring.visible = false; if (this.canvas) this.canvas.style.transform = '';
    this.player.place(this.home.x, this.home.z, this.homeYaw); this.onStage?.(false);
  }
  abort(): void { this.end(); }

  /** the figure at `u` (0..1) along its climb */
  private place(u: number): void {
    const near = this.kind === 'hands' || this.kind === 'wire', span = near ? 11 : SPAN, s = this.s0 + this.dir * (-span + 2 * span * u), f = this.world.frame(s, 0), ahead = this.world.frame(s + this.dir * 1.5, 0);
    this.rx = f.rx; this.rz = f.rz; this.tx = ahead.x - f.x; this.tz = ahead.z - f.z;
    this.fig.set(f.x, this.world.walkAt(f.x, f.z), f.z); const o = near ? this.pair : this.figure; o.position.copy(this.fig); o.rotation.y = Math.atan2(this.tx, this.tz);
  }
  private setBlur(b: number): void { if (Math.abs(b - this.blur) > 0.05) { this.blur = b; this.opening.look(1, b); } }

  /** every frame: the camera and the figure (the screen effects are painted only when they change) */
  private frame = (_: number, cam: THREE.PerspectiveCamera): void => {
    const sh = comfort.still ? 0 : this.shake * 0.05;
    cam.position.set(this.cam.x + sh * Math.sin(this.t * 63), this.cam.y + sh * Math.sin(this.t * 71), this.cam.z + sh * Math.cos(this.t * 57)); cam.rotation.set(this.pitch, this.yaw, 0); if (this.ring.visible) this.ring.quaternion.copy(cam.quaternion);
  };

  update(dt: number, waiting: boolean): void {
    if (!this.active) return;
    if (this.kind === 'hands') { this.hands(dt, waiting); return; }
    if (this.kind === 'bearers') { this.bearers(dt, waiting); return; }
    if (this.kind === 'wire') { this.passing(dt, waiting); return; }
    if (this.kind === 'child') { this.carry(dt, waiting); return; }
    const t = (this.t += dt), c = this.beat, since = t - this.beatAt;
    // the climb: starts with the second sentence, stops when the wind has taken the flame
    const climbing = c >= 2 && this.out < 1; if (climbing) this.u = Math.min(1, this.u + dt / CLIMB);
    this.place(this.u); const walk = climbing ? 1 : 0, bob = Math.abs(Math.sin(t * 5.4)) * 0.05 * walk;
    this.figure.position.y += bob; this.body.rotation.z = Math.sin(t * 2.7) * 0.05 * walk; this.figure.rotation.x = 0.1 * walk + (this.out >= 1 ? 0.22 : 0);
    // the flame: steady, then it gutters in the wind (third sentence) and goes out
    if (c >= 3) this.out = Math.min(1, since / 3.2);
    const gust = comfort.soft ? 1 : c >= 3 ? 0.6 + 0.4 * Math.sin(t * 31) * (1 - this.out) : 1, size = this.out >= 1 ? 0 : (0.62 + 0.04 * Math.sin(t * 9)) * gust * (1 - ease(this.out) * 0.8);
    this.flame.scale.setScalar(Math.max(0.001, size)); this.flame.visible = size > 0.01;
    // time breaks a moment after the flame is gone: sparks, a ring of light, a stutter, a flash, the colour drains, a shake that dies away
    if (c >= 3) { const b = (since - 3.4) / 1.2; if (b > 0 && this.broke === 0) { this.audio.cue('ring'); this.shake = 1; this.burst(); } this.broke = Math.min(1, Math.max(0, b)); }
    this.shake = Math.max(0, this.shake - dt * 0.7); this.breaking(dt);
    const heal = c >= 4 ? ease((t - this.beatAt) / 5) : 0, flash = comfort.still || comfort.soft ? 0 : this.broke > 0 && this.broke < 1 ? Math.max(0, 1 - this.broke * 7) : c >= 4 ? Math.max(0, 0.6 - (t - this.beatAt) * 0.8) : 0;
    this.paint(ease(Math.min(1, t / 2.5)) * (1 - heal * 0.6), flash * 0.9, (1 - heal) * ease(this.broke * 2));
    this.setBlur(2.6 * ease(Math.min(1, t / 2.5)) * (1 - ease(this.broke * 3) * 0.7) * (1 - heal));
    this.figure.visible = this.broke < 0.55 || c < 3;
    // the camera: beside the path, a little below the figure, turning to follow it up the slope
    const side = this.world.frame(this.s0 - this.dir * 9, 4.2), eye = this.world.walkAt(side.x, side.z) + 1.7;
    this.cam.lerp(this.target.set(side.x, eye + 0.12 * Math.sin(t * 0.4), side.z), 1 - Math.exp(-dt * 1.6));
    const dx = this.fig.x - this.cam.x, dy = this.fig.y + 1.3 - this.cam.y, dz = this.fig.z - this.cam.z, k = 1 - Math.exp(-dt * 2.2);
    this.yaw += wrap(Math.atan2(-dx, -dz) - this.yaw) * k; this.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - this.pitch) * k;
    if (c >= 4 && !waiting && this.broke >= 1 && t - this.beatAt > 5) this.end();
  }

  /** the first memory: a small hand in an old hand, a lantern between them; at the last sentence they stop and the light grows warm and bright */
  private hands(dt: number, waiting: boolean): void {
    const t = (this.t += dt), c = this.beat, since = t - this.beatAt, stop = c >= 3 ? ease(since / 1.6) : 0;
    if (c >= 2) this.u = Math.min(1, this.u + dt * (1 - stop) / 30);
    this.place(this.u); const walk = c >= 2 ? 1 - stop : 0, ph = t * 4.2, p = this.pair;
    p.position.y += Math.abs(Math.sin(ph)) * 0.025 * walk; this.elder.position.set(0.32, 0, 0); this.kid.position.set(-0.32, Math.abs(Math.sin(ph * 1.6)) * 0.03 * walk, 0);
    this.kid.rotation.z = Math.sin(ph * 0.8) * 0.06 * walk; this.elder.rotation.z = Math.sin(ph * 0.5) * 0.03 * walk;
    const bloom = c >= 3 ? Math.sin(Math.min(1, since / 3) * Math.PI) : 0, size = 0.42 + 0.03 * Math.sin(t * 7) + 1.5 * ease(since / 2.5) * (c >= 3 ? 1 : 0) - 0.4 * (c >= 3 ? ease((since - 3) / 3) : 0);
    this.lamp.scale.setScalar(Math.max(0.1, size));
    const ap = c >= 3 ? ease((since - 3.5) / 3) : 0;
    this.paint(ease(Math.min(1, t / 2.5)) * (1 - ap * 0.7), bloom * 0.28, 0); this.setBlur(2.2 * ease(Math.min(1, t / 2.5)) * (1 - ap));
    // the camera: low and a little behind, at the height of the hands, following them up the slope
    const tl = Math.hypot(this.tx, this.tz) || 1, bx = this.fig.x - (this.tx / tl) * 3.4 + this.rx * 1.7, bz = this.fig.z - (this.tz / tl) * 3.4 + this.rz * 1.7, by = this.world.walkAt(bx, bz) + 1.05 + 0.05 * Math.sin(t * 0.5);
    if (t < 0.05) this.cam.set(bx, by, bz); this.cam.lerp(this.target.set(bx, by, bz), 1 - Math.exp(-dt * 1.8));
    const dx = this.fig.x - this.cam.x, dy = this.fig.y + 0.7 - this.cam.y, dz = this.fig.z - this.cam.z, k = 1 - Math.exp(-dt * 2.4);
    this.yaw += wrap(Math.atan2(-dx, -dz) - this.yaw) * k; this.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - this.pitch) * k;
    if (c >= 3 && !waiting && since > 7) this.end();
  }

  /** the second memory: the family carries water up the mountain, one bucket at a time; they start walking with the second sentence */
  private bearers(dt: number, waiting: boolean): void {
    const t = (this.t += dt), c = this.beat, since = t - this.beatAt;
    if (c >= 2) this.u = Math.min(1, this.u + dt / 24);
    let cx = 0, cz = 0, cy = 0;
    for (let i = 0; i < 4; i++) {
      const g = this.line[i], u = Math.min(1, Math.max(0, this.u - i * 0.085 + 0.05)), span = SPAN, s = this.s0 + this.dir * (-span + 2 * span * u), f = this.world.frame(s, (i % 2 ? 0.7 : -0.7)), a = this.world.frame(s + this.dir * 1.5, (i % 2 ? 0.7 : -0.7));
      const walk = c >= 2 && this.u < 1 ? 1 : 0, ph = t * 3.6 + i * 1.3;
      g.position.set(f.x, this.world.walkAt(f.x, f.z) + Math.abs(Math.sin(ph)) * 0.04 * walk, f.z); g.rotation.y = Math.atan2(a.x - f.x, a.z - f.z); g.rotation.z = Math.sin(ph) * 0.03 * walk;
      this.poles[i].rotation.z = Math.sin(ph * 2) * 0.05 * walk; cx += f.x; cy += g.position.y; cz += f.z;
    }
    this.fig.set(cx / 4, cy / 4, cz / 4);
    this.paint(ease(Math.min(1, t / 2.5)) * (1 - ease((since - 4) / 3) * (c >= 3 ? 0.7 : 0)), 0, 0); this.setBlur(2.2 * ease(Math.min(1, t / 2.5)) * (c >= 3 ? 1 - ease((since - 4) / 3) : 1));
    const side = this.world.frame(this.s0 - this.dir * 6, 4.4), eye = this.world.walkAt(side.x, side.z) + 1.5;
    if (t < 0.05) this.cam.set(side.x, eye, side.z); this.cam.lerp(this.target.set(side.x, eye, side.z), 1 - Math.exp(-dt * 1.6));
    const dx = this.fig.x - this.cam.x, dy = this.fig.y + 1.2 - this.cam.y, dz = this.fig.z - this.cam.z, k = 1 - Math.exp(-dt * 2);
    this.yaw += wrap(Math.atan2(-dx, -dz) - this.yaw) * k; this.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - this.pitch) * k;
    if (c >= 3 && !waiting && since > 7) this.end();
  }

  /** the third memory: a message runs down the wire (clicks, pulses of light), and the flame is passed from the old hand to the small one */
  private passing(dt: number, waiting: boolean): void {
    const t = (this.t += dt), c = this.beat, since = t - this.beatAt;
    this.place(0.5); this.elder.position.set(0.5, 0, 0); this.kid.position.set(-0.5, 0, 0);
    const give = c >= 3 ? ease(since / 2.6) : 0, lamp = this.lampBox!;
    lamp.position.set(0.18 - 0.36 * give, 0.9 - 0.3 * give, 0.05); this.lamp.position.set(lamp.position.x, lamp.position.y + 0.02, 0.05);
    this.lamp.scale.setScalar(0.45 + 0.03 * Math.sin(t * 7) + 1.3 * Math.sin(Math.min(1, since / 4) * Math.PI) * (c >= 3 ? 1 : 0));
    const on = c >= 2 && c < 4;
    for (let i = 0; i < 6; i++) { const sp = this.pulses[i], p = (t * 3 + i * 3) % 18; sp.visible = on; sp.position.set(1.1, 3.04, 9 - p); }
    if (on && c < 3) { const k = Math.floor(t * 3); if (k !== this.click) { this.click = k; this.audio.cue('turn'); } }
    this.paint(ease(Math.min(1, t / 2.5)) * (1 - (c >= 3 ? ease((since - 4) / 3) * 0.7 : 0)), c >= 3 ? Math.sin(Math.min(1, since / 3) * Math.PI) * 0.2 : 0, 0);
    this.setBlur(2.2 * ease(Math.min(1, t / 2.5)) * (c >= 3 ? 1 - ease((since - 4) / 3) : 1));
    const tl = Math.hypot(this.tx, this.tz) || 1, bx = this.fig.x - (this.tx / tl) * 1.6 + this.rx * 3.4, bz = this.fig.z - (this.tz / tl) * 1.6 + this.rz * 3.4, by = this.world.walkAt(bx, bz) + 1.3;
    if (t < 0.05) this.cam.set(bx, by, bz); this.cam.lerp(this.target.set(bx, by, bz), 1 - Math.exp(-dt * 1.8));
    const dx = this.fig.x - this.cam.x, dy = this.fig.y + 1.1 - this.cam.y, dz = this.fig.z - this.cam.z, k = 1 - Math.exp(-dt * 2.4);
    this.yaw += wrap(Math.atan2(-dx, -dz) - this.yaw) * k; this.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - this.pitch) * k;
    if (c >= 4 && !waiting && since > 5) this.end();
  }

  /** the fifth memory: a small child climbs the path in the dark with a little flame, and the flame turns blue and rises (it is the guardian) */
  private carry(dt: number, waiting: boolean): void {
    const t = (this.t += dt), c = this.beat, since = t - this.beatAt;
    if (c >= 1 && c < 3) this.u = Math.min(1, this.u + dt / CLIMB); else if (c >= 3) this.u = Math.min(1, this.u + dt / (CLIMB * 2));
    this.place(this.u); const bob = Math.abs(Math.sin(t * 6)) * 0.04, f = this.figure; f.position.y += bob; f.rotation.x = 0.08;
    const blue = c >= 2 ? ease(since / 2.5) : 0;
    (this.flame.material as THREE.SpriteMaterial).color.setRGB(2.6 - 1.9 * blue, 1.7 - 0.1 * blue, 0.7 + 2.0 * blue);
    this.flame.position.set(0, 1.08 + 0.5 * blue + 0.05 * Math.sin(t * 3) * blue, 0.42 - 0.2 * blue); this.flame.scale.setScalar((0.62 + 0.04 * Math.sin(t * 9)) * (1 + 0.8 * blue));
    this.paint(ease(Math.min(1, t / 2.5)) * (1 - (c >= 3 ? ease(since / 5) * 0.6 : 0)), c >= 2 ? Math.sin(Math.min(1, since / 2.5) * Math.PI) * 0.25 : 0, 0);
    this.setBlur(2.4 * ease(Math.min(1, t / 2.5)) * (c >= 3 ? 1 - ease(since / 5) : 1));
    const side = this.world.frame(this.s0 + this.dir * (-SPAN + 2 * SPAN * this.u - 6), 2.6), eye = this.world.walkAt(side.x, side.z) + 1.2;
    if (t < 0.05) this.cam.set(side.x, eye, side.z); this.cam.lerp(this.target.set(side.x, eye, side.z), 1 - Math.exp(-dt * 2.2));
    const dx = this.fig.x - this.cam.x, dy = this.fig.y + 0.9 - this.cam.y, dz = this.fig.z - this.cam.z, k = 1 - Math.exp(-dt * 2.2);
    this.yaw += wrap(Math.atan2(-dx, -dz) - this.yaw) * k; this.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - this.pitch) * k;
    if (c >= 3 && !waiting && since > 5) this.end();
  }

  /** the golden tone, a white flash, and how grey the picture is; each touches the page only when it changed */
  private paint(tone: number, white: number, grey: number): void {
    if (comfort.soft) white *= 0.35;
    const tq = Math.round(tone * 100), wq = Math.round(white * 100), gq = Math.round(grey * 100);
    if (tq !== this.lastTone) { this.lastTone = tq; this.tone.style.opacity = String(tq / 100); }
    if (wq !== this.lastWhite) { this.lastWhite = wq; this.white.style.opacity = String(wq / 100); }
    if (gq !== this.lastGrey) { this.lastGrey = gq; const f = `grayscale(${gq / 100}) contrast(${1 + gq / 400}) brightness(${1 - gq / 500})`; this.grey.style.backdropFilter = f; this.grey.style.setProperty('-webkit-backdrop-filter', f); }
  }

  /** time breaks: sparks out of the place the flame was, and a ring of light that runs out from it */
  private burst(): void {
    this.flame.getWorldPosition(this.wp); let a = 7; const rnd = (): number => (a = (a * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < SPARKS; i++) {
      const th = rnd() * 6.283, up = 0.3 + rnd() * 0.9, sp = 0.6 + rnd() * 2.4;
      this.spark[i * 3] = this.wp.x; this.spark[i * 3 + 1] = this.wp.y; this.spark[i * 3 + 2] = this.wp.z;
      this.sv[i * 3] = Math.cos(th) * sp; this.sv[i * 3 + 1] = up * sp; this.sv[i * 3 + 2] = Math.sin(th) * sp;
    }
    this.sparkT = 0; this.sparks.visible = true; this.ring.visible = !comfort.still && !comfort.soft; this.ring.position.copy(this.wp); this.canvas = document.querySelector('canvas');
  }
  /** every frame while it breaks: the sparks drift up and fade, the ring grows, and the picture stutters (jumps a little, in steps) for a moment */
  private breaking(dt: number): void {
    if (this.sparkT < 0) return;
    const T = (this.sparkT += dt), pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < SPARKS; i++) {
      const k = i * 3; this.sv[k + 1] += dt * 0.5; this.sv[k] *= 1 - dt * 0.6; this.sv[k + 2] *= 1 - dt * 0.6;
      this.spark[k] += this.sv[k] * dt; this.spark[k + 1] += this.sv[k + 1] * dt; this.spark[k + 2] += this.sv[k + 2] * dt;
    }
    pos.needsUpdate = true; (this.sparks.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - T / 3.2);
    const r = 0.3 + T * 9; this.ring.scale.setScalar(r); (this.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - T / 1.4) * 0.9;
    const step = T < 0.9 && !comfort.still && !comfort.soft ? Math.floor(T * 14) : -1;
    if (step !== this.stut && this.canvas) {
      this.stut = step;
      this.canvas.style.transform = step < 0 ? '' : `translate(${((step * 37) % 11 - 5) * 0.9}px,${((step * 53) % 9 - 4) * 0.7}px) scale(${1 + (step % 3) * 0.012})`;
    }
    if (T > 3.4) { this.sparkT = -1; this.sparks.visible = false; this.ring.visible = false; }
  }

  dispose(): void {
    this.end(); removeEventListener('keydown', this.onKey, true); this.root.remove(); this.figure.removeFromParent(); this.pair.removeFromParent();
    for (const m of this.mats) m.dispose(); for (const g of this.geos) g.dispose(); this.tex.dispose();
  }
}
