import { comfort, slowOpen } from '../core/Comfort';
import * as THREE from 'three';
import type { AudioEngine } from '../audio/Audio';
import type { EndingPack } from '../packs/schema';
import type { Controller } from '../player/Controller';
import type { Speech } from '../ui/Speech';
import type { World } from '../world/World';
import { Bedroom, Mist, SPOT } from './Bedroom';
import { EndScreen } from './EndScreen';
import type { Guardian } from './Guardian';
import { Mother } from './Mother';
import type { Opening } from './Opening';

/**
 * The ending, after the fifth memory: a portal opens, the screen goes white and then black, the player wakes in a warm bedroom (the old life that
 * was waiting), is fed by their mother, and the fire guardian says goodbye through the misted window and turns into a star that becomes a steady
 * light on the summit. Then the last screen. From the portal to that screen nothing can be skipped or paused: the timings are fixed and every key and
 * click is held back. The only way out is the developer panel's switch (`skippable`). While it runs, the saved game says "pending", so a page closed in
 * between plays it again from the portal; once the last screen shows it says "done".
 */
export const END_KEY = 'fushimi.ending';
type Part = 'off' | 'portal' | 'enter' | 'wake' | 'walk' | 'view' | 'door' | 'talk' | 'back' | 'peek' | 'breathe' | 'write' | 'wave' | 'star' | 'fly' | 'rest' | 'final';
type Key = readonly number[];

/** seconds in the room: how far the eyes are open, blur; the eyes are shut behind the black and open slowly, blink by blink */
const EYES: readonly Key[] = [[0, 0, 18], [1.2, 0, 18], [2.2, 0.25, 16], [3.2, 0, 14], [4.4, 0.5, 10], [5.4, 0, 9], [6.6, 0.85, 5], [7.2, 0.8, 4], [7.6, 0, 4], [8.6, 1, 2], [10.5, 1, 0.6], [13, 1, 0]];
/** seconds in the room: x, y, z (metres in the room), turn, pitch, roll: lying on the side, sitting up, standing, walking to the window, looking out and up */
const BODY: readonly Key[] = [
  [0, -0.95, 0.36, -0.5, -1.25, 0.05, -1.15], [8.5, -0.95, 0.36, -0.5, -1.25, 0.05, -1.15], [10, -0.95, 0.5, -0.5, -1.1, -0.1, -0.7], [12, -0.95, 0.95, -0.35, -0.7, -0.2, -0.1],
  [13.5, -0.95, 1.05, -0.3, -0.5, -0.1, 0], [15.5, -0.85, 1.55, -0.4, -0.25, 0, 0], [19.5, 0.2, 1.55, -0.95, 0, 0, 0], [20, 0.2, 1.55, -0.95, 0, 0, 0], [25.5, 0.2, 1.55, -0.95, -0.05, 0.24, 0],
];
const WAKE_END = 13.5, WALK_END = 20, VIEW_END = 25.5;
const DUR: Partial<Record<Part, number>> = { back: 3.2, peek: 2.6, breathe: 3.8, wave: 3.2, star: 1.4, fly: 9.5, rest: 6 };
const WINDOW_EYE = new THREE.Vector3(0.2, 1.55, -0.95);
/** keys that keep working during the ending: labels, sound, settings, performance stats */
const FREE = new Set(['KeyL', 'KeyM', 'KeyO', 'KeyP', 'Tab']);
const PORTAL_OPEN = 3, ENTER_WHITE = 2, ENTER_BLACK = 4;

const CSS = `
#endfade{position:fixed;inset:0;z-index:29;background:#fff;opacity:0;pointer-events:none;display:none}
body.ending #endfade{display:block}body.ending #lids{display:block}body.ending #info{display:none!important}
body.ending #stage,body.ending #year,body.ending #loc,body.ending #cross,body.ending #prompt,body.ending #card,body.ending #say .key{visibility:hidden}
body.ending.menu #say.on{opacity:1}
`;
const at = (keys: readonly Key[], t: number, i: number): number => {
  let k = 1; while (k < keys.length - 1 && keys[k][0] < t) k++;
  const a = keys[k - 1], b = keys[k], u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
  return a[i] + (b[i] - a[i]) * u * u * (3 - 2 * u);
};
const ease = (u: number): number => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** a soft round glow, and a four-pointed star, painted once */
export function glowTexture(star: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.12, 'rgba(255,236,190,0.85)'); r.addColorStop(0.45, 'rgba(255,170,80,0.22)'); r.addColorStop(1, 'rgba(255,140,60,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  if (star) { g.globalCompositeOperation = 'lighter'; for (const [w, h] of [[2.4, 62], [62, 2.4]]) { const l = g.createLinearGradient(64 - w, 64 - h, 64 + w, 64 + h); l.addColorStop(0, 'rgba(255,230,170,0)'); l.addColorStop(0.5, 'rgba(255,250,235,0.95)'); l.addColorStop(1, 'rgba(255,230,170,0)'); g.fillStyle = l; g.fillRect(64 - w, 64 - h, w * 2, h * 2); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Ending {
  active = false;
  /** developer panel only: Enter goes straight to the last screen */
  skippable = false;
  /** fog clearing for the morning view, 0..1 */
  onClear: ((k: number) => void) | null = null;
  /** a button of the last screen was pressed */
  onChoose: ((what: 'walk' | 'again') => void) | null = null;
  /** the last screen asks for the credits roll */
  set onCredits(f: () => void) { this.screen.onCredits = f; }
  /** the fire guardian is wanted on the screen */
  guardianOn = false;
  private part: Part = 'off'; private pt = 0; private r = -1; private clear = 0;
  /** the tree house of the world, if it can be had: the ending's room is its top floor */
  house: (() => { at: THREE.Vector3; hideRoom(on: boolean): void }) | null = null;
  private room: Bedroom | null = null; private mom: Mother | null = null; private mist: Mist | null = null;
  private screen: EndScreen; private fadeEl = document.createElement('div'); private cam: THREE.PerspectiveCamera | null = null;
  // the camera, set by update() and copied to the camera in frame()
  private p = new THREE.Vector3(); private yaw = 0; private pitch = 0; private roll = 0; private look = new THREE.Vector3(); private from = new THREE.Vector3();
  private origin = new THREE.Vector3(); private summit = new THREE.Vector3(); private beat = 0; private said = false; private spoke = false; private shade = -1; private override: number[] | null = null;
  private portal: THREE.Group; private portalMat: THREE.ShaderMaterial; private motes: THREE.Points; private moteA = new Float32Array(48 * 4);
  private glow: THREE.Sprite; private star: THREE.Sprite; private trail: THREE.Points; private trailA = new Float32Array(36 * 3); private trailC = new Float32Array(36 * 3); private trailAt = 0; private trailN = 0;
  private beacon = 0; private beaconTo = 0; private ctl = new THREE.Vector3(); private pin = new THREE.Vector3(); private tmp = new THREE.Vector3(); private tex: THREE.Texture[] = [];

  constructor(private pack: EndingPack, private world: World, private player: Controller, private speech: Speech, private guardian: Guardian, private audio: AudioEngine, private opening: Opening, private group: THREE.Group) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    this.fadeEl.id = 'endfade'; document.body.append(this.fadeEl);
    this.screen = new EndScreen(pack); this.screen.onChoose = (w) => this.choose(w);
    addEventListener('keydown', this.onKey, true); for (const t of ['mousedown', 'mouseup', 'click']) addEventListener(t, this.onMouse, true);
    // the portal: a glowing oval, a ring of drifting sparks
    this.portalMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { uT: { value: 0 }, uK: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uT, uK; void main(){ vec2 p=(vUv-0.5)*2.0; float r=length(p), a=atan(p.y,p.x), R=0.9*uK;
        float ring=smoothstep(0.1,0.0,abs(r-R)), swirl=0.5+0.5*sin(a*3.0+r*9.0-uT*2.2), body=smoothstep(R,0.0,r)*(0.3+0.7*swirl), halo=exp(-pow(max(r-R,0.0)*4.5,2.0))*0.55;
        vec3 col=mix(vec3(1.0,0.78,0.42),vec3(1.0,0.96,0.88),smoothstep(0.8,0.0,r)); float al=(ring*1.5+body*0.85+halo)*uK; gl_FragColor=vec4(col*al*1.7,al); }`,
    });
    this.portal = new THREE.Group(); this.portal.add(new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.7), this.portalMat)); this.portal.visible = false;
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48 * 3), 3));
    this.motes = new THREE.Points(mg, new THREE.PointsMaterial({ size: 0.07, color: 0xffd9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); this.motes.frustumCulled = false; this.portal.add(this.motes);
    for (let i = 0; i < 48; i++) { this.moteA[i * 4] = Math.random() * 6.28; this.moteA[i * 4 + 1] = 0.82 + Math.random() * 0.28; this.moteA[i * 4 + 2] = (Math.random() - 0.5) * 0.9; this.moteA[i * 4 + 3] = 0.3 + Math.random() * 0.7; }
    // the star and the steady light: additive sprites, bright enough to glow
    const g = glowTexture(false), s = glowTexture(true); this.tex.push(g, s);
    const sp = (map: THREE.Texture): THREE.Sprite => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: new THREE.Color(2.2, 1.6, 0.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); o.visible = false; o.frustumCulled = false; return o; };
    this.glow = sp(g); this.star = sp(s);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(this.trailA, 3)); tg.setAttribute('color', new THREE.BufferAttribute(this.trailC, 3));
    this.trail = new THREE.Points(tg, new THREE.PointsMaterial({ size: 1, vertexColors: true, map: g, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); this.trail.visible = false; this.trail.frustumCulled = false;
    this.group.add(this.portal, this.glow, this.star, this.trail);
    const lm = world.landmarks.find((l) => l.id === 'summit')!; this.summit.set(lm.x, world.groundAt(lm.x, lm.z) + 16, lm.z);
  }

  /** the saved state of the ending in this browser */
  static state(): 'pending' | 'done' | null { try { const v = localStorage.getItem(END_KEY); return v === 'pending' || v === 'done' ? v : null; } catch { return null; } }
  static mark(v: 'pending' | 'done' | null): void { try { if (v) localStorage.setItem(END_KEY, v); else localStorage.removeItem(END_KEY); } catch { /* storage may be unavailable */ } }
  static forget(): void { Ending.mark(null); }

  get playing(): boolean { return this.active && this.part !== 'final'; }
  get where(): string { return this.part; }
  /** developer tests only: where the portal stands */
  get portalAt(): number[] { return this.portal.position.toArray(); }
  /** the steady light on the summit shines, or not */
  light(on: boolean): void { this.beaconTo = on ? 1 : 0; if (on) this.beacon = Math.max(this.beacon, 1); this.glow.visible = on; }

  // ---------------------------------------------------------------- starting and ending
  /** the fifth memory is over: the portal opens in front of the player */
  begin(): void {
    if (this.active) return;
    this.active = true; this.part = 'portal'; this.pt = 0; this.r = -1; Ending.mark('pending'); document.body.classList.add('ending'); this.speech.stop(); this.guardianOn = false;
    const p = this.player, y = p.yaw; let d = 3.2;
    for (const t of [3.2, 2.6, 3.8, 2.1]) { if (!this.world.colliders.hit(p.pos.x - Math.sin(y) * t, p.pos.z - Math.cos(y) * t, 0.7, p.pos.y)) { d = t; break; } }
    const x = p.pos.x - Math.sin(y) * d, z = p.pos.z - Math.cos(y) * d;
    this.portal.position.set(x, this.world.walkAt(x, z) + 1.4, z); this.portal.rotation.y = y; this.portal.visible = true; this.portalMat.uniforms.uK.value = 0; this.audio.bell();
  }
  /** over, however it came to that: everything of the ending is taken away and the controls are free */
  abort(): void {
    this.dismantle(); this.screen.hide(); this.portal.visible = false; this.star.visible = this.trail.visible = false; this.light(false); this.beacon = 0;
    if (this.active) { document.body.classList.remove('ending'); this.setFade(0, 0); this.opening.look(1, 0); this.player.scene = null; this.setClear(0); }
    this.active = false; this.part = 'off'; this.guardianOn = false; this.guardian.pin(null); this.guardian.wave(false); this.speech.stop();
  }
  private choose(what: 'walk' | 'again'): void {
    this.screen.hide(); this.dismantle(); this.star.visible = this.trail.visible = false; document.body.classList.remove('ending'); this.setFade(0, 0); this.opening.look(1, 0);
    this.player.scene = null; this.setClear(0); this.active = false; this.part = 'off'; this.guardianOn = false; this.onChoose?.(what);
  }
  /** the bedroom, the mother and the glass are taken out of the world for good */
  private dismantle(): void { this.house?.()?.hideRoom(false); this.room?.dispose(); this.mom?.dispose(); this.room = null; this.mom = null; this.mist = null; }

  // ---------------------------------------------------------------- input
  private onKey = (e: KeyboardEvent): void => {
    if (!this.active || this.part === 'final' || e.ctrlKey || e.metaKey || /^F\d/.test(e.code) || FREE.has(e.code)) return;
    if (this.part === 'portal' && !/^(Enter|NumpadEnter|KeyE|KeyH|Escape)$/.test(e.code)) return;      // walking up to the portal is free
    e.stopImmediatePropagation(); e.preventDefault();
    if (this.skippable && !e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter') && this.part !== 'portal') this.toFinal();
  };
  private onMouse = (e: Event): void => { if (this.active && this.part !== 'final' && this.part !== 'portal') e.stopImmediatePropagation(); };

  /** developer tests only: straight to a part of the ending, with what it needs around it */
  jump(part: string): void {
    const P = part as Part, order: Part[] = ['wake', 'walk', 'view', 'door', 'talk', 'back', 'peek', 'breathe', 'write', 'wave', 'star', 'fly', 'rest', 'final'];
    if (!order.includes(P)) return;
    if (!this.active) this.begin();
    if (!this.room) { this.player.scene = this.frame; this.build(); this.portal.visible = false; this.setFade(0, 0); }
    this.speech.stop(); if (P !== 'wake') this.opening.look(1, 0);
    if (P === 'final') { this.part = 'rest'; this.toFinal(); return; }
    this.part = P; this.pt = 0; this.said = P !== 'wake'; this.beat = 4; this.spoke = false; this.r = P === 'wake' ? 0 : P === 'walk' ? WAKE_END : P === 'view' ? WALK_END : VIEW_END;
    if (this.r >= VIEW_END) this.bodyPose(VIEW_END); this.guardianOn = ['peek', 'breathe', 'write', 'wave', 'star'].includes(P);
    if (this.guardianOn) { this.pen(0.33, 1.58, -2.55); this.guardian.put(this.pin.x, this.pin.y, this.pin.z); }
    if (P === 'star' || P === 'fly') { this.pen(0.55, 1.45, -2.7); this.starAt(this.pin); }
    if (P === 'fly') { this.trailN = 0; this.trail.visible = true; this.ctlFor(); }
  }

  // ---------------------------------------------------------------- every frame
  /** the camera while the ending holds it */
  private frame = (_: number, cam: THREE.PerspectiveCamera): void => {
    this.cam = cam; const o = this.override;
    if (o) { cam.position.set(o[0], o[1], o[2]); cam.rotation.set(o[4], o[3], o[5] ?? 0); return; }
    cam.position.copy(this.p); cam.rotation.set(this.pitch, this.yaw, this.roll);
  };
  /** developer tests only: put the camera exactly here (room metres: x, y, z, turn, pitch, roll), or give it back with null */
  shot(v: number[] | null): void { this.override = v && v.length >= 5 ? [this.origin.x + v[0], this.origin.y + v[1], this.origin.z + v[2], v[3], v[4], v[5] ?? 0] : null; }

  update(dt: number, bilingual: boolean, talk: number, cam: THREE.Vector3): void {
    if (!this.active) { this.lights(dt, cam); return; }
    this.pt += dt;
    switch (this.part) {
      case 'portal': this.portalStep(cam); break;
      case 'enter': this.enterStep(); break;
      case 'final': this.finalStep(dt, bilingual); break;
      default: this.roomStep(dt, bilingual, talk);
    }
    if (this.part !== 'final') { this.portalMat.uniforms.uT.value += dt; this.motesStep(); }
    this.lights(dt, cam);
  }

  private portalStep(cam: THREE.Vector3): void {
    const k = ease(this.pt / PORTAL_OPEN); this.portalMat.uniforms.uK.value = k * (1 + 0.03 * Math.sin(this.pt * 3));
    const p = this.player.pos, q = this.portal.position;
    if (k > 0.9 && Math.hypot(p.x - q.x, p.z - q.z) < 0.9 && Math.abs(p.y + 1.4 - q.y) < 2.2) {
      this.part = 'enter'; this.pt = 0; this.from.copy(cam); this.yaw = this.player.yaw; this.pitch = this.player.pitch; this.roll = 0; this.p.copy(cam); this.speech.stop(); this.player.crouch = false; this.player.scene = this.frame;
    }
  }
  /** walking into the light: white, then black; the room is built while nobody can see */
  private enterStep(): void {
    const t = this.pt, full = comfort.soft || comfort.still ? 110 : 255;              // a dim light instead of a white one for those who asked for no flashes
    const u = ease(t / 2.2); this.p.lerpVectors(this.from, this.portal.position, u); this.pitch += (0 - this.pitch) * 0.03;
    if (t < ENTER_WHITE + 0.6) this.setFade(ease(t / ENTER_WHITE), full);
    if (!this.room && t >= ENTER_WHITE) this.build();
    if (t >= ENTER_WHITE + 0.6) this.setFade(1, Math.round(full * (1 - ease((t - ENTER_WHITE - 0.6) / 1.3))));
    if (this.room) { this.clearTo(ease((t - ENTER_WHITE) / 3)); this.bodyPose(0); }
    if (t >= ENTER_BLACK) { this.part = 'wake'; this.pt = this.r = 0; this.beat = 0; this.said = false; this.portal.visible = false; this.setFade(0, 0); }
  }
  /** the bedroom is built in the sky over a valley with a clear view of the summit, and the player's place is moved below it */
  private build(): void {
    const W = this.world, h = this.house?.() ?? null, x = h ? h.at.x : 20, z = h ? h.at.z : 60, y = h ? h.at.y : W.groundAt(x, z) + 38;   // the user's room on the top floor of the tree house, its window over the balcony
    h?.hideRoom(true); this.player.place(x, z, 0); this.origin.set(x, y, z);
    this.room = new Bedroom(); this.mom = new Mother(); this.mist = this.room.mist; this.room.place(x, y, z); this.group.add(this.room.group, this.mom.root);
    this.mom.root.position.set(x + 2.9, y, z + 1.05); this.mom.root.rotation.y = -Math.PI / 2; this.mom.table.set(x + SPOT.table[0], y + SPOT.table[1], z + SPOT.table[2]);
    this.look.set(x, y + 1.4, z); this.opening.look(0, 18); this.audio.heart(1);
  }
  private bodyPose(r: number): void {
    const o = this.origin; this.p.set(o.x + at(BODY, r, 1), o.y + at(BODY, r, 2), o.z + at(BODY, r, 3)); this.yaw = at(BODY, r, 4); this.pitch = at(BODY, r, 5); this.roll = at(BODY, r, 6) * (comfort.still ? 0.25 : 1);
  }

  private roomStep(dt: number, bi: boolean, talk: number): void {
    const room = this.room!, mom = this.mom!, o = this.origin, pt = this.pt, summitYaw = at(BODY, VIEW_END, 4), summitPitch = at(BODY, VIEW_END, 5);
    this.r += dt; room.update(this.r); this.clearTo(1);
    // the eyes, the heartbeats, the first thought
    if (this.part === 'wake') {
      if (comfort.still || comfort.soft) { const o = slowOpen(this.r, 9.5); this.opening.look(o, 18 * (1 - o)); } else this.opening.look(at(EYES, this.r, 1), at(EYES, this.r, 2));
      if (this.beat < 4 && this.r > [0.6, 1.8, 3.2, 5][this.beat]) this.audio.heart(1 - 0.22 * this.beat++);
      if (!this.said && this.r > 10.2) { this.said = true; this.speech.say(this.pack.wake); }
    }
    if (this.part === 'wake' || this.part === 'walk' || this.part === 'view') {
      this.bodyPose(Math.min(this.r, VIEW_END));
      if (this.part === 'wake' && this.r >= WAKE_END && !this.speech.busy) { this.part = 'walk'; }
      else if (this.part === 'walk' && this.r >= WALK_END) this.part = 'view';
      else if (this.part === 'view' && this.r >= VIEW_END) { this.part = 'door'; this.pt = 0; }
      if (this.part === 'walk' || this.part === 'wake') { const w = this.part === 'walk' && this.r < 19.5 ? 1 : 0; if (w && ((this.r * 1.9) | 0) !== (((this.r - dt) * 1.9) | 0)) this.audio.step('earth', 0, 0.6); }
      mom.update(dt, { walk: 0, look: this.look, talk: 0, tray: 0, fold: 0, bend: 0 }); return;
    }
    // from here the camera stays at the window and only turns
    this.p.set(o.x + WINDOW_EYE.x, o.y + WINDOW_EYE.y + 0.01 * Math.sin(this.pt * 1.6), o.z + WINDOW_EYE.z); this.roll = 0;
    let towardMom = false, walk = 0, tray = 0, fold = 0, bend = 0;
    const turn = (yaw: number, pitch: number, rate: number): void => { const k = 1 - Math.exp(-rate * dt); this.yaw += wrap(yaw - this.yaw) * k; this.pitch += (pitch - this.pitch) * k; };
    if (this.part === 'door') {                                            // the door slides open and she comes in with a tray
      room.setDoor(ease(pt / 1.6)); const u = Math.min(1, Math.max(0, (pt - 1.0) / 3.6)); walk = u > 0 && u < 1 ? 1 : 0; this.place(u); tray = 0; towardMom = true;
      if (pt > 5.0) { this.part = 'talk'; this.pt = 0; this.spoke = false; }
    } else if (this.part === 'talk') {                                     // she puts it down, folds her hands and speaks
      this.place(1); towardMom = true; tray = ease(pt / 1.2); fold = ease((pt - 1.1) / 1);
      if (!this.spoke && pt > 1.4) { this.spoke = true; this.speech.say(this.pack.mom); }
      if (this.spoke && !this.speech.busy && pt > 2) { this.part = 'back'; this.pt = 0; }
    } else {
      this.place(1); tray = 1; fold = 1; if (this.part !== 'fly' && this.part !== 'rest') turn(summitYaw, summitPitch, 2.6);
      if (this.part === 'back') { if (pt >= DUR.back!) { this.part = 'peek'; this.pt = 0; this.guardianOn = true; this.guardian.feel('happy', 40); this.pen(0.78, 0.3, -3.2); this.guardian.put(this.pin.x, this.pin.y, this.pin.z); this.guardian.pin(this.pin); } }
      else this.windowShow(dt, bi);
    }
    if (towardMom) { this.tmp.set(mom.root.position.x, o.y + 1.4, mom.root.position.z); turn(Math.atan2(o.x + WINDOW_EYE.x - this.tmp.x, o.z + WINDOW_EYE.z - this.tmp.z), Math.atan2(this.tmp.y - this.p.y, Math.hypot(this.tmp.x - this.p.x, this.tmp.z - this.p.z)) - 0.04, 2.2); }
    this.look.copy(this.p); mom.update(dt, { walk, look: this.look, talk: this.part === 'talk' ? talk : 0, tray, fold, bend });
  }
  /** her place on the way in: from outside the door to the table */
  private place(u: number): void {
    const o = this.origin, m = this.mom!.root, a = u < 0.5 ? u * 2 : 1, b = u < 0.5 ? 0 : (u - 0.5) * 2;
    m.position.set(o.x + 2.9 - 1.0 * ease(a) - 0.8 * ease(b), o.y, o.z + 1.05 - 0.5 * ease(b)); m.rotation.y = -Math.PI / 2 - 0.3 * ease(b);
  }
  /** a point on the other side of the glass, in room metres, set into `pin` in the world */
  private pen(x: number, y: number, z: number): void { this.pin.set(this.origin.x + x, this.origin.y + y, this.origin.z + z); }

  /** peeking, breathing, writing, waving, the star */
  private windowShow(dt: number, bi: boolean): void {
    const pt = this.pt, mist = this.mist!, text = this.pack.write, g = this.guardian;
    const cx = 0.78, cy = 1.5;                                             // where it hangs outside the window
    if (this.part === 'peek') { this.pen(cx - 0.45 * ease(pt / 2) , cy + 0.1 + 0.06 * Math.sin(pt * 3), -3.0 + 0.45 * ease(pt / 2)); if (pt >= DUR.peek!) { this.part = 'breathe'; this.pt = 0; g.feel('calm', 40); } }
    else if (this.part === 'breathe') {                                    // it breathes on the glass and the glass mists over
      this.pen(0.33, 1.58, -2.55); const [u, v] = Mist.uv(0.33, 1.58); mist.set(ease(pt / DUR.breathe!), 0, 0, bi, text, u, v);
      if (pt >= DUR.breathe!) { this.part = 'write'; this.pt = 0; g.feel('happy', 40); }
    } else if (this.part === 'write') {                                    // and writes: the English line, then the Japanese one
      const p1 = Math.min(1, pt / 3.6), p2 = bi ? Math.min(1, Math.max(0, (pt - 3.8) / 3.4)) : 0, second = pt > 3.8 && bi, p = second ? p2 : p1;
      this.pen(0.2 + (p - 0.5) * 1.25, second ? 1.35 : 1.58, -2.5); mist.set(1, p1, p2, bi, text, ...Mist.uv(0.33, 1.58));
      if (pt >= (bi ? 7.6 : 4.4)) { this.part = 'wave'; this.pt = 0; this.pen(0.55, 1.45, -2.7); g.wave(true); g.feel('happy', 40); }
    } else if (this.part === 'wave') {
      this.pen(0.55 + 0.04 * Math.sin(pt * 2), 1.45 + 0.03 * Math.sin(pt * 3), -2.7); if (pt >= DUR.wave!) { this.part = 'star'; this.pt = 0; g.wave(false); this.audio.bell(); this.starAt(this.pin); }
    } else if (this.part === 'star') {                                     // it shrinks into a point of light
      const u = ease(pt / DUR.star!); this.star.position.copy(this.pin); this.star.scale.setScalar(0.1 + 0.6 * u); this.guardianOn = pt < 0.35;
      if (pt >= DUR.star!) { this.part = 'fly'; this.pt = 0; this.guardianOn = false; this.trailN = 0; this.trailAt = 0; this.trail.visible = true; this.ctlFor(); }
    }
    if (this.part === 'fly') this.flyStep(dt);
    g.pin(this.part === 'peek' || this.part === 'breathe' || this.part === 'write' || this.part === 'wave' || this.part === 'star' ? this.pin : null);
  }
  private starAt(p: THREE.Vector3): void { this.star.position.copy(p); this.star.visible = true; this.star.scale.setScalar(0.1); (this.star.material as THREE.SpriteMaterial).opacity = 1; }

  /** the star flies to the top of the mountain, the camera after it, then rests on the light */
  private flyStep(dt: number): void {
    const t = this.pt, u = ease(t / DUR.fly!), a = this.pin, c = this.ctl, b = this.summit, m = 1 - u, s = this.star.position;
    s.set(m * m * a.x + 2 * m * u * c.x + u * u * b.x, m * m * a.y + 2 * m * u * c.y + u * u * b.y, m * m * a.z + 2 * m * u * c.z + u * u * b.z);
    const dist = s.distanceTo(this.p); this.star.scale.setScalar(Math.min(26, Math.max(0.8, dist * 0.02))); (this.star.material as THREE.SpriteMaterial).opacity = 1 - ease((u - 0.93) / 0.07);
    this.mist?.fade(Math.max(0, 1 - t / 1.2));
    this.beacon = Math.max(this.beacon, 0.6 * ease((u - 0.82) / 0.18)); this.glow.visible = u > 0.82;
    this.trailAt += dt; if (this.trailAt > 0.05) { this.trailAt = 0; this.trailN = Math.min(36, this.trailN + 1); for (let i = this.trailN - 1; i > 0; i--) { const j = i * 3, k = j - 3; this.trailA[j] = this.trailA[k]; this.trailA[j + 1] = this.trailA[k + 1]; this.trailA[j + 2] = this.trailA[k + 2]; } this.trailA[0] = s.x; this.trailA[1] = s.y; this.trailA[2] = s.z; }
    for (let i = 0; i < 36; i++) { const f = i < this.trailN ? Math.pow(1 - i / 36, 2) * 0.7 : 0; this.trailC[i * 3] = 2 * f; this.trailC[i * 3 + 1] = 1.4 * f; this.trailC[i * 3 + 2] = 0.6 * f; }
    this.trail.geometry.attributes.position.needsUpdate = this.trail.geometry.attributes.color.needsUpdate = true; (this.trail.material as THREE.PointsMaterial).size = Math.min(14, Math.max(0.7, dist * 0.016));
    this.follow(s, 2.4, dt);
    if (t >= DUR.fly!) { this.part = 'rest'; this.pt = 0; this.star.visible = false; this.trail.visible = false; this.beaconTo = 1; this.glow.visible = true; }
  }
  /** the bend of the star's path: a gentle arc, so that it stays in the window on the way up */
  private ctlFor(): void { this.ctl.lerpVectors(this.pin, this.summit, 0.5); this.ctl.y += 14; }
  private follow(target: THREE.Vector3, rate: number, dt: number): void {
    const dx = target.x - this.p.x, dy = target.y - this.p.y, dz = target.z - this.p.z, k = 1 - Math.exp(-rate * dt);
    this.yaw += wrap(Math.atan2(-dx, -dz) - this.yaw) * k; this.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - this.pitch) * k; this.pitch = Math.min(0.42, Math.max(-0.1, this.pitch));
  }

  // the rest of the room scenes are in roomStep; the 'rest' part belongs to it too
  private finalStep(dt: number, bi: boolean): void { this.screen.update(dt, bi); this.pitch += 0.0006 * Math.sin(this.pt * 0.4) * dt * 60; }
  private toFinal(): void {
    if (this.part === 'final') return;
    this.part = 'final'; this.pt = 0; this.speech.stop(); this.guardian.pin(null); this.guardian.wave(false); this.guardianOn = false; this.star.visible = this.trail.visible = false; this.portal.visible = false;
    this.opening.look(1, 0); this.setFade(0, 0); this.beaconTo = 1; this.beacon = 1; this.glow.visible = true; Ending.mark('done');
    // the camera rests on the lit summit
    this.p.copy(this.room ? this.tmp.set(this.origin.x + WINDOW_EYE.x, this.origin.y + WINDOW_EYE.y, this.origin.z + WINDOW_EYE.z) : this.p); this.override = null;
    this.follow(this.summit, 100, 1);
    this.dismantle(); this.clearTo(1); if (document.pointerLockElement) document.exitPointerLock();
    const v = this.tmp.copy(this.summit); const c = this.cam; if (c) { c.position.copy(this.p); c.rotation.set(this.pitch, this.yaw, 0); c.updateMatrixWorld(true); v.project(c); }
    this.screen.show(Math.min(0.9, Math.max(0.1, v.x / 2 + 0.5)), Math.min(0.9, Math.max(0.1, 0.5 - v.y / 2)));
  }

  // ---------------------------------------------------------------- the light on the summit, the portal sparks, the fog
  private lights(dt: number, cam: THREE.Vector3): void {
    if (this.part === 'rest' && this.pt > DUR.rest!) this.toFinal();
    if (this.part === 'rest') { this.follow(this.summit, 1.2, dt); this.beaconTo = 1; }
    this.beacon += (this.beaconTo - this.beacon) * (1 - Math.exp(-dt * 0.9)); if (this.beaconTo > 0.5 && this.beacon > 0.995) this.beacon = 1;
    if (this.glow.visible || this.beacon > 0.01) {
      const d = cam.distanceTo(this.summit), pulse = 1 + 0.06 * Math.sin(this.pt * 1.7 + performance.now() * 0.0013), s = Math.min(90, Math.max(5, d * 0.1)) * pulse * (0.4 + 0.6 * this.beacon);
      this.glow.position.copy(this.summit); this.glow.scale.setScalar(s); (this.glow.material as THREE.SpriteMaterial).opacity = Math.min(1, this.beacon * 1.1); this.glow.visible = this.beacon > 0.01;
    }
  }
  private motesStep(): void {
    if (!this.portal.visible) return;
    const a = this.moteA, pos = this.motes.geometry.attributes.position as THREE.BufferAttribute, k = this.portalMat.uniforms.uK.value as number, t = this.portalMat.uniforms.uT.value as number;
    for (let i = 0; i < 48; i++) { const an = a[i * 4] + t * 0.5 * a[i * 4 + 3], r = a[i * 4 + 1] * 0.9 * k + 0.06 * Math.sin(t * 2 + i); pos.setXYZ(i, Math.cos(an) * r * 0.95, Math.sin(an) * r * 1.35 + a[i * 4 + 2] * 0.1 * Math.sin(t + i), 0.02); }
    pos.needsUpdate = true;
  }
  private clearTo(k: number): void { if (Math.abs(k - this.clear) > 0.01) this.setClear(k); }
  private setClear(k: number): void { this.clear = k; this.onClear?.(k); }
  private setFade(opacity: number, c: number): void {
    const key = opacity * 1000 + c; if (key === this.shade) return; this.shade = key; this.fadeEl.style.opacity = String(opacity); this.fadeEl.style.background = `rgb(${c},${c},${c})`;
  }

  dispose(): void {
    this.abort(); removeEventListener('keydown', this.onKey, true); for (const t of ['mousedown', 'mouseup', 'click']) removeEventListener(t, this.onMouse, true);
    this.screen.dispose(); this.fadeEl.remove(); this.portalMat.dispose(); this.portal.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); (this.motes.material as THREE.Material).dispose();
    for (const s of [this.glow, this.star]) s.material.dispose(); this.trail.geometry.dispose(); (this.trail.material as THREE.Material).dispose(); for (const t of this.tex) t.dispose(); this.group.remove(this.portal, this.glow, this.star, this.trail);
  }
}
