import * as THREE from 'three';
import type { Text } from '../packs/schema';
import type { WorldHouse } from './WorldHouse';
import { LEVEL2 } from './HomeFloors';
import { SPOT } from './Bedroom';

/**
 * Things to do in the playable house, with the same E prompt as everything else. Each act has a place, a bilingual label and a result you can see or hear
 * (a sound, a moving part, a changed object). Steam is the costly part: 24 puffs on high, 8 on medium, none on low (the cup still appears).
 * Floor 1: the lamp, tea at the stove, the cupboard, a seat at the table.
 * Floor 3 (her room, the balcony): the paper lamp, sleep (a fade with a heartbeat), the window (a sash slides, petals blow in), the balcony door (slides, and blocks while shut), the bench and the rail (a slow look over the valley).
 * Floor 2: the bedside lamp, the bed, the chest of drawers (a drawer slides out), the photographs (one is lifted), a seat at the tea table, and tidying (yarn, a slipper and a book go back where they belong).
 */
const T = (en: string, ja: string): Text => ({ en, ja });
interface Act { at: THREE.Vector3; r: number; label: () => Text; run: () => void; show?: () => boolean }
export interface ActHooks {
  audio?: { home(k: 'click' | 'door' | 'drawer' | 'pour' | 'flush' | 'water' | 'sit' | 'kettle' | 'cloth' | 'cupboard' | 'slide' | 'wind'): void };
  ctl?: { crouch: boolean; hold: boolean; pos: THREE.Vector3; yaw: number; pitch: number };
  go?: (x: number, z: number, yaw: number) => void;
  tier?: 'low' | 'medium' | 'high';
  bi?: () => boolean;
  read?: (title: Text, sub: string, text: Text) => void;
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
  private drawer = new THREE.Group(); private drawerO = 0; private drawerTo = 0;
  private photo = new THREE.Group(); private photoT = 0;
  private mess: { m: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; yaw0: number; yaw1: number; lift: number }[] = []; private tidyT = -1; private tidied = false;
  private stood: Act = { at: new THREE.Vector3(), r: 9, label: () => T('stand up', '立ち上がる'), run: () => this.stand() };
  private slider = new THREE.Group(); private sash = new THREE.Group(); private sashO = 0; private sashTo = 0; private petals: { s: THREE.Sprite; t: number; x: number; y: number; ph: number }[] = [];
  private leaf3 = new THREE.Group(); private leafO = 1; private leafTo = 1; private gate: { on(v: boolean): void } | null = null;
  private fade: HTMLDivElement; private sleepT = -1; private sleepFlags = 0; private pan = 0; private clock = 0;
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
    this.fade = document.createElement('div'); this.fade.id = 'homefade'; this.fade.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:29;transition:opacity 1.1s ease';
    document.body.appendChild(this.fade);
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


    // ---- floor 2 (offsets from the middle of the house; y from her floor) ----
    const g2 = new THREE.Group(); g.add(g2); const rb = k.y + LEVEL2 + 0.02;
    const at2 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(k.x + x, rb + y, k.z + z);
    const cedar = mat(0x7a4f2e, 0.6), cloths = [mat(0xd8cfc0, 0.9), mat(0x3f6a7a, 0.9), mat(0xb8392b, 0.9)], paper = mat(0xf3ecdc, 0.8), brass = mat(0xb8913a, 0.35, 0.7);
    const put = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, to: THREE.Object3D): THREE.Mesh => box(m, w, h, d, x, y, z, to);
    // the second drawer of the chest of drawers: a front board, a tray, folded cloth, a brass pull; it slides out toward the room (-x)
    this.drawer.position.set(k.x + 3.16, rb + 0.48, k.z + 1.9); g2.add(this.drawer);
    put(cedar, 0.03, 0.22, 1.4, 0, 0, 0, this.drawer); put(brass, 0.04, 0.04, 0.16, -0.02, 0, 0, this.drawer); put(cedar, 0.4, 0.02, 1.34, 0.2, -0.1, 0, this.drawer);
    put(cedar, 0.4, 0.14, 0.02, 0.2, -0.03, -0.66, this.drawer); put(cedar, 0.4, 0.14, 0.02, 0.2, -0.03, 0.66, this.drawer);
    for (let i = 0; i < 3; i++) put(cloths[i]!, 0.3, 0.07 + i * 0.015, 0.34, 0.24, -0.05 + i * 0.015, -0.42 + i * 0.4, this.drawer);
    put(paper, 0.1, 0.03, 0.14, 0.12, -0.02, 0.55, this.drawer);
    // the middle photograph (a frame over the baked one), which is lifted for a look
    this.photo.position.set(k.x - 1.1, rb + 0.69, k.z + 2.95); g2.add(this.photo); put(dark, 0.17, 0.21, 0.03, 0, 0, 0.012, this.photo); put(paper, 0.12, 0.15, 0.01, 0, 0, -0.005, this.photo); put(mat(0x8a7a66, 0.9), 0.07, 0.06, 0.012, 0, -0.02, -0.012, this.photo);
    // things out of place: yarn, a slipper and a book; tidying puts them back
    const yarn = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), cloths[2]); this.owned.push(yarn.geometry); const slip = new THREE.Group(); put(cloths[1]!, 0.12, 0.05, 0.28, 0, 0, 0, slip); const book = new THREE.Group(); put(mat(0x5a2a22, 0.8), 0.15, 0.03, 0.22, 0, 0, 0, book); put(paper, 0.14, 0.024, 0.2, 0.004, 0.0, 0, book);
    const mv = (m: THREE.Object3D, a: THREE.Vector3, ay: number, b: THREE.Vector3, by: number, lift: number): void => { m.position.copy(a); m.rotation.y = ay; g2.add(m); this.mess.push({ m, from: a.clone(), to: b, yaw0: ay, yaw1: by, lift }); };
    mv(yarn, at2(-0.95, 0.08, 2.65), 0, at2(-1.5, 0.28, 2.7), 0, 0.5); mv(slip, at2(0.05, 0.025, 1.25), 0.9, at2(0.6, 0.025, 1.1), 0, 0.25); mv(book, at2(1.55, 0.015, 2.35), 0.6, at2(-0.55, 0.57, 2.98), 0, 0.6);

    // ---- floor 3: her room (offsets from the middle of the room, y from its floor) ----
    const A = house.at, g3 = new THREE.Group(); g.add(g3);
    const at3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(A.x + x, A.y + y, A.z + z);
    const glass = new THREE.MeshStandardMaterial({ color: 0xcfe3ea, roughness: 0.15, transparent: true, opacity: 0.22, depthWrite: false }); this.owned.push(glass);
    const frame = mat(0x3a281a, 0.7);
    // the window: two panes in wooden frames (the north wall, x -0.6 .. 1.0, y 0.8 .. 2.1); the right one slides behind the left
    g3.add(this.sash); this.sash.position.set(A.x, A.y, A.z - 1.8 + 0.05);
    const pane = (cx: number, dz: number): THREE.Group => { const p = new THREE.Group(); p.position.set(cx, 1.45, dz); this.sash.add(p); put(glass, 0.78, 1.26, 0.01, 0, 0, 0, p); for (const [w, h, x, y] of [[0.8, 0.04, 0, 0.64], [0.8, 0.04, 0, -0.64], [0.04, 1.3, -0.39, 0], [0.04, 1.3, 0.39, 0], [0.03, 1.26, 0, 0], [0.78, 0.03, 0, 0.1]] as const) put(frame, w, h, 0.03, x, y, 0, p); return p; };
    pane(-0.2, 0); const slider = pane(0.6, 0.045); this.slider = slider;
    // the balcony door: the nook's south door (x 2.1 .. 3.3). A paper door that slides outside the wall; shut, it blocks the way. It starts open.
    g3.add(this.leaf3); this.leaf3.position.set(A.x + 2.7, A.y, A.z + 2.03);
    put(paper, 1.18, 2.02, 0.02, 0, 1.02, 0, this.leaf3); for (const [w, h, x, y] of [[1.22, 0.06, 0, 2.03], [1.22, 0.06, 0, 0.02], [0.06, 2.06, -0.6, 1.02], [0.06, 2.06, 0.6, 1.02], [0.04, 2.0, 0, 1.02], [1.16, 0.04, 0, 1.0], [1.16, 0.04, 0, 1.5], [1.16, 0.04, 0, 0.5]] as const) put(frame, w, h, 0.04, x, y, 0, this.leaf3);
    this.gate = house.gate(A.x + 2.7, A.z + 1.97, 0.6, 0.06, Infinity, A.y - 0.1); this.gate.on(false); this.leaf3.position.x = A.x + 2.7 + 0.92;
    // petals that blow in through the open window
    const np = hk.tier === 'high' ? 14 : hk.tier === 'medium' ? 6 : 0;
    if (np) {
      const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d')!; x.fillStyle = '#f6b9cb'; x.beginPath(); x.ellipse(8, 8, 6, 3.4, 0.6, 0, 6.3); x.fill();
      const tex = new THREE.CanvasTexture(c); this.owned.push(tex);
      for (let i = 0; i < np; i++) { const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }); this.owned.push(m); const sp = new THREE.Sprite(m); sp.scale.setScalar(0.07); sp.visible = false; g3.add(sp); this.petals.push({ s: sp, t: 1, x: 0, y: 0, ph: Math.random() * 6 }); }
    }

    // ---- the acts ----
    const stove = K(-0.1, 1.15, 1.45), cupboard = K(0.4, 0.5, 1.2), table = K(-1.2, 0.8, 1.1);
    this.acts.push(
      { at: H(-2.3, 1.1, 1.9), r: 2.2, label: () => this.on() ? T('switch the lamp off', '明かりを消す') : T('switch the lamp on', '明かりをつける'), run: () => this.lamp() },
      { at: stove, r: 1.9, label: () => this.cupOn ? T('drink the tea', 'お茶を飲む') : T('make tea', 'お茶をいれる'), run: () => this.tea(stove) },
      { at: cupboard, r: 1.8, label: () => this.doorTo ? T('close the cupboard', '戸棚を閉める') : T('open the cupboard', '戸棚を開ける'), run: () => { this.doorTo = this.doorTo ? 0 : 1; hk.audio?.home('cupboard'); } },
      { at: table, r: 1.9, label: () => T('sit at the table', '食卓に座る'), run: () => this.sit() },
      // floor 2
      { at: at2(-2.2, 0.85, 2.85), r: 2.0, label: () => this.lampOn(1) ? T('switch the lamp off', '明かりを消す') : T('switch the lamp on', '明かりをつける'), run: () => this.lampAt(1) },
      { at: at2(-3.0, 0.3, 1.7), r: 2.7, label: () => T('sit on the bed', '布団に腰かける'), run: () => this.sitAt(-2.1, 1.3, -Math.PI / 2, T('The futon is still warm from the sun.', '布団は、日なたのぬくもりが残っている。')) },
      { at: at2(3.15, 0.55, 1.9), r: 2.0, label: () => this.drawerTo ? T('close the drawer', '引き出しを閉める') : T('open the drawer', '引き出しを開ける'), run: () => { this.drawerTo = this.drawerTo ? 0 : 1; hk.audio?.home('drawer'); if (this.drawerTo) this.say(T('Folded cotton, and the smell of cedar.', '畳んだ木綿と、杉のにおい。')); } },
      { at: at2(-1.1, 0.7, 2.9), r: 1.9, label: () => T('look at the photographs', '写真を見る'), run: () => { if (this.photoT > 0) return; this.photoT = 6; hk.audio?.home('cloth'); hk.read?.(T('The photographs', '写真'), '', T('Three small frames in a row. The shrine gate in the snow. A boy holding a paper fox, squinting at the sun. A woman laughing, a hand over her mouth. Not a speck of dust: someone wipes them every morning.', '小さな額が三つ。雪の鳥居。紙の狐を抱いて、まぶしそうに目を細める男の子。口に手を当てて笑う女の人。埃ひとつない。誰かが毎朝拭いている。')); } },
      { at: at2(0, 0.5, 1.95), r: 1.9, label: () => T('sit at the tea table', '卓袱台に座る'), run: () => this.sitAt(-1.2, 1.95, -Math.PI / 2, T('A round table, low and warm. You could stay a while.', '丸い卓袱台。低くて、あたたかい。少しゆっくりしていこう。')) },
      { at: at2(0.0, 0.2, 1.6), r: 2.6, show: () => !this.tidied && this.tidyT < 0, label: () => T('tidy the room', '部屋を片づける'), run: () => { this.tidyT = 0; hk.audio?.home('cloth'); } },
      // floor 3
      { at: at3(SPOT.lamp[0], 0.55, SPOT.lamp[2]), r: 2.2, label: () => house.roomLamp() ? T('switch the lamp off', '明かりを消す') : T('switch the lamp on', '明かりをつける'), run: () => this.lamp3() },
      { at: at3(-0.95, 0.3, 0.45), r: 2.3, show: () => this.sleepT < 0, label: () => T('go to sleep', '眠る'), run: () => this.sleep() },
      { at: at3(0.2, 1.45, -1.72), r: 2.3, label: () => this.sashTo ? T('close the window', '窓を閉める') : T('open the window', '窓を開ける'), run: () => this.windowToggle() },
      { at: at3(2.7, 1.2, 1.9), r: 2.2, label: () => this.leafTo ? T('close the balcony door', 'ベランダの戸を閉める') : T('open the balcony door', 'ベランダの戸を開ける'), run: () => this.doorToggle() },
      { at: at3(4.3, 0.45, -2.4), r: 2.3, label: () => T('sit on the bench', 'ベンチに座る'), run: () => this.sitAt3(4.3, -1.88, 0, true, T('The valley is quiet. Somewhere below, a bell.', '谷は静か。どこか下のほうで、鐘が鳴っている。')) },
      { at: at3(5.2, 1.1, 0.5), r: 2.4, label: () => T('watch the view', '景色を眺める'), run: () => this.sitAt3(4.75, 0.5, -Math.PI / 2, false, T('Far below, smoke rises slowly from the roofs of the valley.', '遠く谷の屋根から、煙がゆるやかに立ちのぼる。')) },
    );
  }

  private lamp3(): void { const h = this.house, on = !h.roomLamp(); h.setRoomLamp(on); h.floors?.setLamp(2, on); this.hk.audio?.home('click'); this.say(on ? T('The lamp glows again.', '明かりがともった。') : T('The room goes dim.', '部屋が薄暗くなった。')); }
  private windowToggle(): void { this.sashTo = this.sashTo ? 0 : 1; this.hk.audio?.home('slide'); if (this.sashTo) { setTimeout(() => this.hk.audio?.home('wind'), 350); this.say(T('Cool air, and a smell of cherry blossom.', '涼しい風。桜のにおいがする。')); } }
  private doorToggle(): void {
    const A = this.house.at, c = this.hk.ctl;
    if (this.leafTo && c && Math.abs(c.pos.x - (A.x + 2.7)) < 0.9 && Math.abs(c.pos.z - (A.z + 1.97)) < 0.8) { this.say(T('Something is in the doorway.', '戸口に誰か立っている。')); return; }
    this.leafTo = this.leafTo ? 0 : 1; this.hk.audio?.home('slide'); this.gate?.on(!this.leafTo);
  }
  private sitAt3(dx: number, dz: number, yaw: number, crouch: boolean, msg: Text): void {
    const c = this.hk.ctl; if (!c) return; const A = this.house.at;
    c.pos.x = A.x + dx; c.pos.z = A.z + dz; c.yaw = yaw; c.pitch = 0.02; c.crouch = crouch; c.hold = true; this.seated = true; this.seatT = 0; this.pan = 1; this.hk.audio?.home('sit'); this.say(msg);
  }
  private sleep(): void { const c = this.hk.ctl; if (!c || this.sleepT >= 0) return; c.hold = true; this.sleepT = 0; this.sleepFlags = 0; this.fade.style.opacity = '1'; this.hk.audio?.home('cloth'); }

  private on(): boolean { return this.lampOn(0); }
  private lamp(): void { this.lampAt(0); }
  private tea(from: THREE.Vector3): void {
    if (this.cupOn) { this.cupOn = false; this.cup.visible = false; this.hk.audio?.home('pour'); this.say(T('Warm, and a little sweet.', 'あたたかくて、少し甘い。')); return; }
    this.hk.audio?.home('kettle'); this.steamAt.copy(from); this.steamT = 3.2;
    setTimeout(() => { this.hk.audio?.home('pour'); this.cupOn = true; this.cup.visible = true; this.say(T('A cup of tea is on the table.', '食卓にお茶が一杯。')); }, 1600);
  }
  private lampOn(f: number): boolean { return this.house.floors?.lampOn(f) ?? true; }
  private lampAt(f: number): void { const fl = this.house.floors; if (!fl) return; const on = !fl.lampOn(f); fl.setLamp(f, on); this.hk.audio?.home('click'); this.say(on ? T('The lamp glows again.', '明かりがともった。') : T('The room goes dim.', '部屋が薄暗くなった。')); }
  private sitAt(dx: number, dz: number, yaw: number, msg: Text): void {
    const c = this.hk.ctl; if (!c) return; const k = this.house.kitchenAt;
    c.pos.x = k.x + dx; c.pos.z = k.z + dz; c.yaw = yaw; c.pitch = -0.12; c.crouch = true; c.hold = true; this.seated = true; this.seatT = 0; this.hk.audio?.home('sit'); this.say(msg);
  }
  private sit(): void {
    const c = this.hk.ctl; if (!c) return; const k = this.house.kitchenAt, p = this.kit.localToWorld(new THREE.Vector3(-1.2, 0, 0.4));
    c.pos.x = p.x; c.pos.z = p.z; c.yaw = Math.PI / 2; c.pitch = -0.15; c.crouch = true; c.hold = true; this.seated = true; this.seatT = 0; this.hk.audio?.home('sit'); void k;
    this.say(T('You sit down. The table smells of rice and wood.', '腰を下ろす。食卓は米と木のにおい。'));
  }
  private stand(): void { const c = this.hk.ctl; if (c) { c.crouch = false; c.hold = false; } this.seated = false; this.pan = 0; this.hk.audio?.home('sit'); }
  private say(t: Text): void { this.toast.textContent = this.hk.bi?.() ? `${t.en}\n${t.ja}` : t.en; this.toast.style.opacity = '1'; this.toastT = 3.2; }

  aim(cam: THREE.Vector3, fwd: THREE.Vector3): Text | null {
    this.near = null; const k = this.house.kitchenAt; if (Math.abs(cam.x - k.x) > 6 || Math.abs(cam.z - k.z) > 5 || cam.y < k.y - 0.5 || cam.y > k.y + LEVEL2 + 6) return null;
    if (this.sleepT >= 0) return null;
    if (this.seated) { this.near = this.stood; return this.stood.label(); }
    let best = 0.85;
    for (const a of this.acts) { if (a.show && !a.show()) continue; this.to.subVectors(a.at, cam); const d = this.to.length(); if (d > a.r) continue; const dot = this.to.divideScalar(d).dot(fwd); if (dot > best) { best = dot; this.near = a; } }
    return this.near ? this.near.label() : null;
  }
  use(): boolean { if (!this.near) return false; this.near.run(); return true; }

  update(dt: number): void {
    this.door += (this.doorTo - this.door) * (1 - Math.exp(-7 * dt)); this.leaf.rotation.y = -this.door * 1.7;
    this.drawerO += (this.drawerTo - this.drawerO) * (1 - Math.exp(-6 * dt)); this.drawer.position.x = this.house.kitchenAt.x + 3.16 - this.drawerO * 0.38;
    if (this.photoT > 0) { this.photoT -= dt; const u = Math.min(1, Math.min(6 - this.photoT, this.photoT) * 2.2); this.photo.position.set(this.house.kitchenAt.x - 1.1, this.house.kitchenAt.y + LEVEL2 + 0.71 + u * 0.3, this.house.kitchenAt.z + 2.95 - u * 0.55); this.photo.rotation.x = -u * 0.5; }
    if (this.tidyT >= 0 && !this.tidied) { this.tidyT += dt; let all = true; this.mess.forEach((o, i) => { const u = Math.min(1, Math.max(0, (this.tidyT - i * 0.5) / 1.1)), e = u * u * (3 - 2 * u); if (u < 1) all = false; o.m.position.lerpVectors(o.from, o.to, e); o.m.position.y += Math.sin(Math.PI * e) * o.lift; o.m.rotation.y = o.yaw0 + (o.yaw1 - o.yaw0) * e; }); if (all) { this.tidied = true; this.hk.audio?.home('click'); this.say(T('Everything has its place again.', 'すべてが、あるべき場所に戻った。')); } }
    this.clock += dt;
    // floor 3: the sash and the door slide; petals blow in while the window is open; sleep is a fade
    const vis = this.house.roomShown; this.sash.visible = vis;
    this.sashO += (this.sashTo - this.sashO) * (1 - Math.exp(-5 * dt)); this.slider.position.x = 0.6 - this.sashO * 0.8;
    this.leafO += (this.leafTo - this.leafO) * (1 - Math.exp(-5 * dt)); this.leaf3.position.x = this.house.at.x + 2.7 + this.leafO * 0.92;
    if (this.petals.length) for (const p of this.petals) {
      if (p.t >= 1) { if (this.sashTo && vis && Math.random() < dt * 2) { p.t = 0; p.x = -0.4 + Math.random() * 1.2; p.y = 1.0 + Math.random() * 0.9; p.s.visible = true; } continue; }
      p.t += dt / 6; if (p.t >= 1) { p.s.visible = false; continue; }
      const A = this.house.at; p.s.position.set(A.x + p.x + Math.sin(this.clock * 1.3 + p.ph) * 0.25 + p.t * 0.4, A.y + p.y - p.t * 0.7 + Math.sin(this.clock * 2.1 + p.ph) * 0.05, A.z - 2.3 + p.t * 2.7); (p.s.material as THREE.SpriteMaterial).opacity = 0.9 * Math.min(1, p.t * 6) * Math.min(1, (1 - p.t) * 4);
    }
    if (this.pan && this.seated && this.hk.ctl) this.hk.ctl.yaw += 0.12 * Math.cos(this.clock * 0.3) * dt;
    if (this.sleepT >= 0) {
      const c = this.hk.ctl, t = (this.sleepT += dt);
      if (t > 0.5 && !(this.sleepFlags & 1)) { this.sleepFlags |= 1; this.hk.audio?.home('sit'); }
      if (t > 1.3 && !(this.sleepFlags & 2)) { this.sleepFlags |= 2; (this.hk.audio as { heart?(v: number): void } | undefined)?.heart?.(0.8); }
      if (t > 2.4 && !(this.sleepFlags & 4)) { this.sleepFlags |= 4; (this.hk.audio as { heart?(v: number): void } | undefined)?.heart?.(0.55); }
      if (t > 3.4 && !(this.sleepFlags & 8)) { this.sleepFlags |= 8; this.fade.style.opacity = '0'; this.hk.audio?.home('cloth'); if (c) { c.pitch = 0; c.yaw = 0; } }
      if (t > 4.6) { this.sleepT = -1; if (c) c.hold = false; this.say(T('You sleep a little, and wake rested.', 'しばらく眠って、すっきり目が覚めた。')); }
    }
    if (this.seated) this.seatT += dt;
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.toast.style.opacity = '0';
    if (this.puffs.length) {
      if (this.steamT > 0) { this.steamT -= dt; for (const p of this.puffs) if (p.t >= 1 && Math.random() < dt * 9) { p.t = 0; p.x = (Math.random() - 0.5) * 0.08; p.z = (Math.random() - 0.5) * 0.08; p.s.visible = true; } }
      for (const p of this.puffs) { if (p.t >= 1) continue; p.t += dt / 1.6; if (p.t >= 1) { p.s.visible = false; continue; } p.s.position.set(this.steamAt.x + p.x, this.steamAt.y + p.t * 0.7, this.steamAt.z + p.z); p.s.scale.setScalar(0.06 + p.t * 0.2); (p.s.material as THREE.SpriteMaterial).opacity = 0.5 * Math.sin(Math.PI * p.t); }
    }
  }
  dispose(): void { removeEventListener('keydown', this.onKey); this.toast.remove(); this.fade.remove(); this.gate?.on(false); this.kit.removeFromParent(); for (const p of this.puffs) p.s.removeFromParent(); for (const o of this.owned) o.dispose(); }
}
