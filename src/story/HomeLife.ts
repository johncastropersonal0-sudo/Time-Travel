import * as THREE from 'three';
import type { Text } from '../packs/schema';
import type { Aimable } from '../ui/Interact';
import type { WorldHouse } from './WorldHouse';
import { Mother } from './Mother';

/**
 * Life in the playable house: a kitchen counter along the south wall (sink, stove with a pot and a kettle, a rice cooker, bowls on a shelf), the mother
 * standing at it (she turns her head to the player), and a spot on everything in the room that can be looked at and read with E. It is the room of the
 * ending (Bedroom.ts) plus the kitchen corner; the walls, the window view and the door are the house's own.
 */
interface Spot { x: number; y: number; z: number; title: Text; text: Text; r?: number; lift?: 'up' | 'down' }
const T = (en: string, ja: string): Text => ({ en, ja });
const SPOTS: Spot[] = [
  { x: -0.95, y: 0.35, z: 0.45, title: T('The futon', '布団'), text: T('Still warm. You woke up here, and a promise woke up with you.', 'まだあたたかい。きみはここで目覚め、約束も一緒に目覚めた。') },
  { x: 0.2, y: 0.4, z: 0.55, title: T('The low table', 'ちゃぶ台'), text: T('Two cups, one pot of tea. Someone always sets a place for you.', '湯のみが二つと急須がひとつ。いつも、きみの席が用意されている。') },
  { x: -1.57, y: 0.75, z: -1.64, title: T('The photograph', '写真'), text: T('A small hand held by an old, warm hand, and a lantern between them.', '古くてあたたかい手に包まれた小さな手。二人のあいだに、ひとつの灯。') },
  { x: -1.77, y: 0.5, z: -1.64, title: T('The fox figurine', '狐の置物'), text: T('A little white fox. It looks left, with its tail held high.', '小さな白い狐。左を向き、尻尾を高く掲げている。') },
  { x: -1.35, y: 1.05, z: -1.64, title: T('The lantern', '灯籠'), text: T('A small lantern, the twin of the one on the mountain. It has never been lit by anyone but you.', '山の灯籠の双子。点けたのは、いつもきみだけ。') },
  { x: -1.62, y: 0.55, z: -0.72, title: T('The paper lamp', '行灯'), text: T('Its glow is the first thing you saw this morning.', '今朝、最初に見えたのは、この灯りだった。') },
  { x: 0.2, y: 1.45, z: -1.7, title: T('The window', '窓'), text: T('Inari mountain in the morning light, with its red gates climbing the slope. The flame is up there, and it is waiting.', '朝の光の中の稲荷山。赤い鳥居が斜面を登っていく。あの火は、頂で待っている。'), r: 2.6 },
  { x: -1.76, y: 1.5, z: 0.35, title: T('The hanging scroll', '掛け軸'), text: T('Ink bamboo on paper: it bends in the wind, but it does not break.', '紙に描かれた墨の竹。風にしなっても、折れない。') },
  { x: 0.4, y: 0.95, z: 1.5, title: T('The kitchen', '台所'), text: T('Rice, miso, and a kettle that never quite stops singing. Mom cooks here every morning.', 'ごはんと味噌汁、そして歌い続けるやかん。お母さんは毎朝ここで料理をする。') },
  { x: 1.0, y: 1.0, z: 1.5, title: T('The rice cooker', '炊飯器'), text: T('Full of rice, still warm. Enough for two, always.', '炊きたてのごはん。いつも二人分。') },
  { x: -0.1, y: 1.0, z: 1.5, title: T('The stove', 'かまど'), text: T('The pot is simmering. It smells like the winter you were small.', '鍋がことこと煮えている。小さかった冬の匂いがする。') },
  { x: 0.55, y: 1.0, z: 1.05, title: T('Mom', 'お母さん'), text: T('“Welcome home. Have you eaten? Sit, sit. The mountain will still be there after breakfast.”', '「おかえり。ごはんは食べた？ほら、座って。山は朝ごはんのあとでも、ちゃんとそこにあるよ。」'), r: 1.6 },
];

export class HomeLife implements Aimable {
  readonly busy = false;
  private mom = new Mother(); private mats: THREE.Material[] = []; private geos: THREE.BufferGeometry[] = [];
  private pos = new THREE.Vector3(); private to = new THREE.Vector3(); private look = new THREE.Vector3(); private near: Spot | null = null;

  constructor(private house: WorldHouse, private read: (title: Text, sub: string, text: Text) => void, private audio?: { cue(k: 'read'): void }, private go?: (x: number, z: number, yaw: number) => void) {
    const { x, y, z } = house.at, g = house.group;
    const m = (c: number, rough = 0.8, metal = 0): THREE.MeshStandardMaterial => { const k = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }); this.mats.push(k); return k; };
    const wood = m(0x6a4a30), dark = m(0x23201d, 0.5, 0.4), steel = m(0xb9bdc2, 0.35, 0.7), white = m(0xeeeae0, 0.6), bowl = m(0x3d5f8a, 0.5), warm = m(0xe8b25a, 0.5, 0.3);
    const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const put = (mat: THREE.Material, geo: THREE.BufferGeometry, px: number, py: number, pz: number): void => { geo.translate(x + px, y + py, z + pz); this.geos.push(geo); const a = parts.get(mat); if (a) a.push(geo); else parts.set(mat, [geo]); };
    const box = (mat: THREE.Material, px: number, py: number, pz: number, w: number, h: number, d: number): void => put(mat, new THREE.BoxGeometry(w, h, d), px, py, pz);
    const cyl = (mat: THREE.Material, px: number, py: number, pz: number, r: number, h: number): void => put(mat, new THREE.CylinderGeometry(r, r, h, 14), px, py, pz);
    // the counter along the south wall: cupboard, worktop, a sink, the stove with a pot and a kettle, a rice cooker, and a shelf of bowls above
    box(wood, 0.4, 0.42, 1.5, 1.7, 0.84, 0.4); box(dark, 0.4, 0.86, 1.5, 1.74, 0.04, 0.44);
    box(steel, 1.0, 0.85, 1.5, 0.34, 0.05, 0.28); box(dark, -0.1, 0.9, 1.5, 0.4, 0.06, 0.3);
    cyl(steel, -0.1, 0.99, 1.5, 0.12, 0.14); cyl(dark, 0.17, 0.98, 1.5, 0.09, 0.12); cyl(white, 0.75, 1.0, 1.5, 0.11, 0.2); cyl(warm, 0.75, 1.13, 1.5, 0.05, 0.05);
    box(wood, 0.4, 1.5, 1.62, 1.5, 0.04, 0.2); for (const bx of [0.0, 0.3, 0.6, 0.9]) cyl(bowl, bx, 1.55, 1.62, 0.07, 0.07);
    for (const [mat, list] of parts) { const mesh = new THREE.Mesh(list.length > 1 ? mergeAll(list) : list[0], mat); g.add(mesh); }
    house.walls(0.4, 1.5, 0.87, 0.22, 0.9);                                                // the counter blocks the way
    // the mother, at the stove, facing it
    this.mom.root.position.set(x + 0.55, y, z + 1.05); this.mom.root.rotation.y = 0; g.add(this.mom.root);
  }

  /** every frame: her head follows the player, and she moves a little */
  update(dt: number, cam: THREE.Vector3): void { this.look.set(cam.x, cam.y - 0.1, cam.z); this.mom.update(dt, { walk: 0, look: this.look, talk: 0, tray: 0, fold: 1, bend: 0 }); }

  aim(cam: THREE.Vector3, fwd: THREE.Vector3): Text | null {
    this.near = null; const { x, y, z } = this.house.at;
    if (this.house.raised) {                                                              // the stone lift: a pad at the foot of the tower and a lever on the landing
      const f = this.house.outside, l = this.house.landing;
      for (const [p, k] of [[f, 'up'], [l, 'down']] as const) {
        if (Math.hypot(cam.x - p.x, cam.z - p.z) < 2.2 && Math.abs(cam.y - p.y) < 4) { this.near = { x: 0, y: 0, z: 0, lift: k, title: k === 'up' ? T('The stone lift', '石の昇降台') : T('The stone lift', '石の昇降台'), text: T('', '') }; return k === 'up' ? T('ride up to the house', '家へ上がる') : T('ride down to the mountain', '山へ降りる'); }
      }
    }
    if (Math.abs(cam.x - x) > 4 || Math.abs(cam.z - z) > 4 || Math.abs(cam.y - y) > 3) return null;
    let best = 0.9;
    for (const s of SPOTS) {
      this.pos.set(x + s.x, y + s.y, z + s.z); this.to.subVectors(this.pos, cam); const d = this.to.length(); if (d > (s.r ?? 1.9)) continue;
      const dot = this.to.divideScalar(d).dot(fwd); if (dot > best) { best = dot; this.near = s; }
    }
    return this.near ? T('look', '見る') : null;
  }
  use(): void { if (this.near?.lift) { this.audio?.cue('read'); const d = this.near.lift === 'up' ? this.house.landing : this.house.outside; this.go?.(d.x, d.z, Math.PI / 2); return; } if (this.near) { this.audio?.cue('read'); this.read(this.near.title, '', this.near.text); } }
  dispose(): void { this.mom.dispose(); this.mom.root.removeFromParent(); for (const m of this.mats) m.dispose(); for (const g of this.geos) g.dispose(); }
}

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const mergeAll = (l: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(l, false) ?? l[0];
