import * as THREE from 'three';
import type { Text } from '../packs/schema';
import type { WorldHouse } from './WorldHouse';

/**
 * Things to do in the playable house, with the same E prompt as everything else. Each act has a place, a bilingual label and a result you can see or hear
 * (a sound, a moving part, a changed object). Steam is the costly part: 24 puffs on high, 8 on medium, none on low (the cup still appears).
 * Floor 1: the lamp, tea at the stove, the cupboard, a seat at the table.
 */
const T = (en: string, ja: string): Text => ({ en, ja });
interface Act { at: THREE.Vector3; r: number; label: () => Text; run: () => void }
export interface ActHooks {
  audio?: { home(k: 'click' | 'door' | 'drawer' | 'pour' | 'flush' | 'water' | 'sit' | 'kettle' | 'cloth' | 'cupboard'): void };
  ctl?: { crouch: boolean; hold: boolean; pos: THREE.Vector3; yaw: number; pitch: number };
  go?: (x: number, z: number, yaw: number) => void;
  tier?: 'low' | 'medium' | 'high';
  bi?: () => boolean;
}
const KIT = { x: -1.8, z: -1.3, yaw: -Math.PI / 2 };

export class HomeActs {
  private acts: Act[] = []; private near: Act | null = null; private owned: { dispose(): void }[] = [];
  private kit = new THREE.Group(); private to = new THREE.Vector3();
  private toast: HTMLDivElement; private toastT = 0;
  // the cupboard door, the cup, the steam, the seat
  private leaf = new THREE.Group(); private door = 0; private doorTo = 0;
  private cup = new THREE.Group(); private cupOn = false;
  private puffs: { s: THREE.Sprite; t: number; x: number; z: number }[] = []; private steamT = 0; private steamAt = new THREE.Vector3();
  private seated = false; private seatT = 0; private onKey = (e: KeyboardEvent): void => { if (this.seated && this.seatT > 0.4 && /^Key[WASD]$|^Arrow/.test(e.code)) this.stand(); };

  constructor(private house: WorldHouse, private hk: ActHooks = {}) {
    const k = house.kitchenAt, g = house.group, mat = (c: number, rough = 0.7, metal = 0): THREE.MeshStandardMaterial => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }); this.owned.push(m); return m; };
    this.kit.position.set(k.x + KIT.x, k.y, k.z + KIT.z); this.kit.rotation.y = KIT.yaw; g.add(this.kit); this.kit.updateMatrixWorld(true);
    const K = (lx: number, ly: number, lz: number): THREE.Vector3 => this.kit.localToWorld(new THREE.Vector3(lx, ly, lz));
    const H = (dx: number, dy: number, dz: number): THREE.Vector3 => new THREE.Vector3(k.x + dx, k.y + dy, k.z + dz);
    const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, to: THREE.Object3D = this.kit): THREE.Mesh => { const geo = new THREE.BoxGeometry(w, h, d); this.owned.push(geo); const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); to.add(o); return o; };
    const wood = mat(0x6a4a30), dark = mat(0x1b1714, 0.9), bowl = mat(0x3d5f8a, 0.5), porcelain = mat(0xf2efe6, 0.4), tea = mat(0x7a4a1c, 0.3);
    this.toast = document.createElement('div'); this.toast.id = 'hometoast';
    this.toast.style.cssText = 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);padding:8px 16px;background:rgba(14,10,8,.72);color:#f3e7d3;font:14px/1.5 system-ui,sans-serif;letter-spacing:.04em;border-radius:3px;pointer-events:none;opacity:0;transition:opacity .4s;z-index:30;text-align:center;white-space:pre-line';
    document.body.appendChild(this.toast);
    addEventListener('keydown', this.onKey);

    // ---- the cupboard under the worktop (kit frame: the counter front faces -z at lz 1.3): a little open box with two bowls and a door that swings ----
    box(dark, 0.7, 0.02, 0.07, 0.4, 0.2, 1.265); box(dark, 0.7, 0.02, 0.07, 0.4, 0.74, 1.265); box(dark, 0.02, 0.56, 0.07, 0.05, 0.47, 1.265); box(dark, 0.02, 0.56, 0.07, 0.75, 0.47, 1.265);
    for (const bx of [0.25, 0.5]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.05, 0.07, 14), bowl); this.owned.push(b.geometry); b.position.set(bx, 0.255, 1.265); this.kit.add(b); }
    this.leaf.position.set(0.04, 0.47, 1.235); this.kit.add(this.leaf); box(wood, 0.72, 0.58, 0.025, 0.36, 0, 0, this.leaf); box(dark, 0.03, 0.1, 0.03, 0.66, 0, -0.02, this.leaf);
    // ---- a cup of tea, on the table when it has been made ----
    { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.07, 14), porcelain); const t = new THREE.Mesh(new THREE.CircleGeometry(0.04, 14), tea); t.rotation.x = -Math.PI / 2; t.position.y = 0.033; this.owned.push(c.geometry, t.geometry); this.cup.add(c, t); this.cup.position.set(-1.2, 0.61, 1.1); this.cup.visible = false; this.kit.add(this.cup); }
    // ---- steam: soft puffs that rise and fade (not on the low tier) ----
    const n = hk.tier === 'high' ? 24 : hk.tier === 'medium' ? 8 : 0;
    if (n) {
      const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!, gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
      const tex = new THREE.CanvasTexture(c); this.owned.push(tex);
      for (let i = 0; i < n; i++) { const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }); this.owned.push(m); const s = new THREE.Sprite(m); s.visible = false; g.add(s); this.puffs.push({ s, t: 1, x: 0, z: 0 }); }
    }

    // ---- the acts ----
    const stove = K(-0.1, 1.15, 1.45), cupboard = K(0.4, 0.5, 1.2), table = K(-1.2, 0.8, 1.1);
    this.acts.push(
      { at: H(-2.3, 1.1, 1.9), r: 2.2, label: () => this.on() ? T('switch the lamp off', '明かりを消す') : T('switch the lamp on', '明かりをつける'), run: () => this.lamp() },
      { at: stove, r: 1.9, label: () => this.cupOn ? T('drink the tea', 'お茶を飲む') : T('make tea', 'お茶をいれる'), run: () => this.tea(stove) },
      { at: cupboard, r: 1.8, label: () => this.doorTo ? T('close the cupboard', '戸棚を閉める') : T('open the cupboard', '戸棚を開ける'), run: () => { this.doorTo = this.doorTo ? 0 : 1; hk.audio?.home('cupboard'); } },
      { at: table, r: 1.9, label: () => this.seated ? T('stand up', '立ち上がる') : T('sit at the table', '食卓に座る'), run: () => this.seated ? this.stand() : this.sit() },
    );
  }

  private on(): boolean { return this.house.floors?.lampOn(0) ?? true; }
  private lamp(): void { const f = this.house.floors; if (!f) return; const on = !f.lampOn(0); f.setLamp(0, on); this.hk.audio?.home('click'); this.say(on ? T('The lamp glows again.', '明かりがともった。') : T('The room goes dim.', '部屋が薄暗くなった。')); }
  private tea(from: THREE.Vector3): void {
    if (this.cupOn) { this.cupOn = false; this.cup.visible = false; this.hk.audio?.home('pour'); this.say(T('Warm, and a little sweet.', 'あたたかくて、少し甘い。')); return; }
    this.hk.audio?.home('kettle'); this.steamAt.copy(from); this.steamT = 3.2;
    setTimeout(() => { this.hk.audio?.home('pour'); this.cupOn = true; this.cup.visible = true; this.say(T('A cup of tea is on the table.', '食卓にお茶が一杯。')); }, 1600);
  }
  private sit(): void {
    const c = this.hk.ctl; if (!c) return; const k = this.house.kitchenAt, p = this.kit.localToWorld(new THREE.Vector3(-1.2, 0, 0.4));
    c.pos.x = p.x; c.pos.z = p.z; c.yaw = Math.PI / 2; c.pitch = -0.15; c.crouch = true; c.hold = true; this.seated = true; this.seatT = 0; this.hk.audio?.home('sit'); void k;
    this.say(T('You sit down. The table smells of rice and wood.', '腰を下ろす。食卓は米と木のにおい。'));
  }
  private stand(): void { const c = this.hk.ctl; if (c) { c.crouch = false; c.hold = false; } this.seated = false; this.hk.audio?.home('sit'); }
  private say(t: Text): void { this.toast.textContent = this.hk.bi?.() ? `${t.en}\n${t.ja}` : t.en; this.toast.style.opacity = '1'; this.toastT = 3.2; }

  aim(cam: THREE.Vector3, fwd: THREE.Vector3): Text | null {
    this.near = null; const k = this.house.kitchenAt; if (Math.abs(cam.x - k.x) > 6 || Math.abs(cam.z - k.z) > 5 || cam.y < k.y - 0.5 || cam.y > k.y + 2.6) return null;
    let best = 0.85;
    for (const a of this.acts) { this.to.subVectors(a.at, cam); const d = this.to.length(); if (d > a.r) continue; const dot = this.to.divideScalar(d).dot(fwd); if (dot > best) { best = dot; this.near = a; } }
    return this.near ? this.near.label() : null;
  }
  use(): boolean { if (!this.near) return false; this.near.run(); return true; }

  update(dt: number): void {
    this.door += (this.doorTo - this.door) * (1 - Math.exp(-7 * dt)); this.leaf.rotation.y = -this.door * 1.7;
    if (this.seated) this.seatT += dt;
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.toast.style.opacity = '0';
    if (this.puffs.length) {
      if (this.steamT > 0) { this.steamT -= dt; for (const p of this.puffs) if (p.t >= 1 && Math.random() < dt * 9) { p.t = 0; p.x = (Math.random() - 0.5) * 0.08; p.z = (Math.random() - 0.5) * 0.08; p.s.visible = true; } }
      for (const p of this.puffs) { if (p.t >= 1) continue; p.t += dt / 1.6; if (p.t >= 1) { p.s.visible = false; continue; } p.s.position.set(this.steamAt.x + p.x, this.steamAt.y + p.t * 0.7, this.steamAt.z + p.z); p.s.scale.setScalar(0.06 + p.t * 0.2); (p.s.material as THREE.SpriteMaterial).opacity = 0.5 * Math.sin(Math.PI * p.t); }
    }
  }
  dispose(): void { removeEventListener('keydown', this.onKey); this.toast.remove(); this.kit.removeFromParent(); for (const p of this.puffs) p.s.removeFromParent(); for (const o of this.owned) o.dispose(); }
}
