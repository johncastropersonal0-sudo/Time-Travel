import * as THREE from 'three';
import type { HomePack, Text } from '../packs/schema';
import type { Aimable } from '../ui/Interact';
import type { WorldHouse } from './WorldHouse';
import { Mother } from './Mother';
import { HomeActs, type ActHooks } from './HomeActs';

/**
 * Life in the playable house: a kitchen counter along the south wall (sink, stove with a pot and a kettle, a rice cooker, bowls on a shelf), the mother
 * standing at it (she turns her head to the player), and a spot on everything in the room that can be looked at and read with E. It is the room of the
 * ending (Bedroom.ts) plus the kitchen corner; the walls, the window view and the door are the house's own.
 */
interface Spot { x: number; y: number; z: number; title: Text; text: Text; r?: number; lift?: 'up' | 'down' }
const T = (en: string, ja: string): Text => ({ en, ja });
/** where each thing of the pack's `home.spots` is (offsets from the middle of the room) and how near one must stand; the words come from the pack */
const PLACE: Record<string, [number, number, number, number | undefined]> = {
  'futon': [-0.95, 0.35, 0.45, undefined],
  'table': [0.2, 0.4, 0.55, undefined],
  'photo': [-1.57, 0.75, -1.64, undefined],
  'fox': [-1.77, 0.5, -1.64, undefined],
  'lantern': [-1.35, 1.05, -1.64, undefined],
  'lamp': [-1.62, 0.55, -0.72, undefined],
  'window': [0.2, 1.45, -1.7, 2.6],
  'scroll': [-1.76, 1.5, 0.35, undefined],
  'kitchen': [0.4, 0.95, 1.5, undefined],
  'cooker': [1.0, 1.0, 1.5, undefined],
  'stove': [-0.1, 1.0, 1.5, undefined],
  'mom': [0.95, 1.0, 1.05, 1.6],
  'sink': [1.0, 0.95, 1.5, undefined],
  'shelf': [0.4, 1.55, 1.62, undefined],
  'dining': [-1.2, 0.75, 1.25, undefined],
};

/** the kitchen corner is built in its own frame (counter along the +z wall, facing -z) and then stood against the west wall of floor 1, turned to face east */
const KITCHEN = new Set(['kitchen', 'cooker', 'stove', 'mom', 'sink', 'shelf', 'dining']), KIT = { x: -1.8, z: -1.3, yaw: -Math.PI / 2 };

export class HomeLife implements Aimable {
  readonly busy = false;
  private mom = new Mother(); private mats: THREE.Material[] = []; private geos: THREE.BufferGeometry[] = [];
  private pos = new THREE.Vector3(); private to = new THREE.Vector3(); private look = new THREE.Vector3(); private near: Spot | null = null; private list: Spot[] = []; private acts: HomeActs | null; private onAct = false;

  constructor(private house: WorldHouse, private read: (title: Text, sub: string, text: Text) => void, spots: HomePack['spots'], private fill: <T extends Text>(l: T) => T, private audio?: { cue(k: 'read'): void }, private go?: (x: number, z: number, yaw: number) => void, hooks?: ActHooks) {
    this.acts = house.raised ? new HomeActs(house, { ...hooks, go, read }) : null;
    const k = house.kitchenAt, at = house.at;
    // a spot's offset from the middle of the user's room: for the kitchen, the turned frame of the kitchen mapped into the world
    this.list = spots.filter((o) => PLACE[o.id]).map((o) => {
      const [px, py, pz, r] = PLACE[o.id]!; if (!house.raised || !KITCHEN.has(o.id)) return { x: px, y: py, z: pz, r, title: o.title, text: o.text };
      return { x: k.x + KIT.x - pz - at.x, y: k.y + py - at.y, z: k.z + KIT.z + px - at.z, r, title: o.title, text: o.text };
    });
    const g = house.group, x = 0, y = 0, z = 0, kit = new THREE.Group();
    if (house.raised) { kit.position.set(k.x + KIT.x, k.y, k.z + KIT.z); kit.rotation.y = KIT.yaw; g.add(kit); }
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
    box(wood, -1.2, 0.55, 1.25, 0.7, 0.06, 0.7); for (const [sx, sz] of [[-1.45, 1.0], [-0.95, 1.0], [-1.45, 1.5], [-0.95, 1.5]]) cyl(wood, sx, 0.22, sz, 0.12, 0.44);   // the kitchen table and four stools
    box(wood, -1.2, 1.5, 1.7, 0.7, 0.04, 0.18); for (const bx of [-1.4, -1.2, -1.0]) cyl(bowl, bx, 1.55, 1.7, 0.06, 0.07);   // a second shelf
    for (const [mat, list] of parts) { const mesh = new THREE.Mesh(list.length > 1 ? mergeAll(list) : list[0], mat); if (house.raised) kit.add(mesh); else { mesh.position.set(house.at.x, house.at.y, house.at.z); g.add(mesh); } }
    if (house.raised) { house.kitchenWall(k.x + KIT.x - 1.5, k.z + KIT.z + 0.4, 0.22, 0.87, 0.9); house.kitchenWall(k.x + KIT.x - 1.25 + 0.0, k.z + KIT.z - 1.2, 0.5, 0.4, 0.6); }          // the counter and the dining table block the way
    else house.walls(0.4, 1.5, 0.87, 0.22, 0.9);
    // the mother, at the stove, facing it
    this.mom.root.position.set(0.95, 0, 1.05); this.mom.root.rotation.y = 0; if (house.raised) kit.add(this.mom.root); else { this.mom.root.position.set(house.at.x + 0.95, house.at.y, house.at.z + 1.05); g.add(this.mom.root); }
  }

  /** every frame: her head follows the player, and she moves a little */
  update(dt: number, cam: THREE.Vector3): void { this.acts?.update(dt); this.look.set(cam.x, cam.y - 0.1, cam.z); this.mom.update(dt, { walk: 0, look: this.look, talk: 0, tray: 0, fold: 1, bend: 0 }); }

  aim(cam: THREE.Vector3, fwd: THREE.Vector3): Text | null {
    this.near = null; this.onAct = false; const { x, y, z } = this.house.at;
    const act = this.acts?.aim(cam, fwd); if (act) { this.onAct = true; return act; }
    if (this.house.raised ? Math.abs(cam.x - x) > 6 || Math.abs(cam.z - z) > 5 || cam.y < this.house.kitchenAt.y - 0.5 || cam.y > y + 3 : Math.abs(cam.x - x) > 4 || Math.abs(cam.z - z) > 4 || Math.abs(cam.y - y) > 3) return null;
    let best = 0.9;
    for (const s of this.list) {
      this.pos.set(x + s.x, y + s.y, z + s.z); this.to.subVectors(this.pos, cam); const d = this.to.length(); if (d > (s.r ?? 1.9)) continue;
      const dot = this.to.divideScalar(d).dot(fwd); if (dot > best) { best = dot; this.near = s; }
    }
    return this.near ? T('look', '見る') : null;
  }
  use(): void { if (this.onAct) { this.acts?.use(); return; } if (this.near?.lift) { this.audio?.cue('read'); const d = this.near.lift === 'up' ? this.house.landing : this.house.outside; this.go?.(d.x, d.z, Math.PI / 2); return; } if (this.near) { this.audio?.cue('read'); this.read(this.near.title, '', this.fill(this.near.text)); } }
  dispose(): void { this.acts?.dispose(); this.mom.dispose(); this.mom.root.removeFromParent(); for (const m of this.mats) m.dispose(); for (const g of this.geos) g.dispose(); }
}

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const mergeAll = (l: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(l, false) ?? l[0];
