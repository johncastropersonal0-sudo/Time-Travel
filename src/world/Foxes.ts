import * as THREE from 'three';
import type { Text } from '../packs/schema';
import type { Aimable } from '../ui/Interact';
import type { World } from './World';

/**
 * Hidden foxes: a small white fox statue waits beside three places of the mountain in each of the four eras (12 in all). E picks one up
 * (it vanishes with a tiny chime) and a counter tells how many are found; the count is kept only in this browser. All foxes share two
 * geometries and one material, and only the current era's are visible.
 */
const KEY = 'fushimi.foxes';
const SPOTS: { at: string; side: number; dist: number }[] = [{ at: 'romon', side: 1, dist: 5 }, { at: 'senbon', side: -1, dist: 6 }, { at: 'okusha', side: 1, dist: 7 }];
export class Foxes implements Aimable {
  readonly busy = false;
  private groups: THREE.Group[] = []; private fox: { g: THREE.Group; id: string }[] = []; private found = new Set<string>(); private near: { g: THREE.Group; id: string } | null = null;
  private geos: THREE.BufferGeometry[] = []; private mat = new THREE.MeshStandardMaterial({ color: 0xf2eee4, roughness: 0.6, emissive: 0x332a20 });
  private pos = new THREE.Vector3(); private to = new THREE.Vector3();
  readonly group = new THREE.Group();
  constructor(world: World, private say: (msg: string) => void, private chime?: () => void) {
    try { for (const id of JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]) this.found.add(id); } catch { /* storage may be unavailable */ }
    const body = new THREE.SphereGeometry(0.16, 10, 8), head = new THREE.ConeGeometry(0.09, 0.2, 8), ear = new THREE.ConeGeometry(0.035, 0.1, 5); this.geos.push(body, head, ear);
    for (let e = 0; e < 4; e++) {
      const eg = new THREE.Group(); eg.visible = false; this.group.add(eg); this.groups.push(eg);
      SPOTS.forEach((sp, i) => {
        const lm = world.landmarks.find((l) => l.id === sp.at); if (!lm) return;
        const a = lm.yaw + Math.PI / 2, x = lm.x + Math.cos(a) * sp.side * sp.dist + Math.sin(lm.yaw) * (e - 1.5) * 2.2, z = lm.z - Math.sin(a) * sp.side * sp.dist + Math.cos(lm.yaw) * (e - 1.5) * 2.2;
        const g = new THREE.Group(), b = new THREE.Mesh(body, this.mat), h = new THREE.Mesh(head, this.mat), l = new THREE.Mesh(ear, this.mat), r = new THREE.Mesh(ear, this.mat);
        b.scale.set(1, 0.9, 1.5); b.position.y = 0.2; h.rotation.x = Math.PI / 2; h.position.set(0, 0.32, 0.22); l.position.set(-0.05, 0.44, 0.17); r.position.set(0.05, 0.44, 0.17);
        g.add(b, h, l, r); g.position.set(x, world.groundAt(x, z), z); g.rotation.y = (i + e) * 1.9; eg.add(g);
        const id = `${e}-${i}`; this.fox.push({ g, id }); g.visible = !this.found.has(id);
      });
    }
  }
  get count(): number { return this.found.size; } get total(): number { return this.fox.length; }
  /** every frame: only the current era's foxes show */
  /** found, of how many */
  get tally(): [number, number] { return [this.found.size, this.fox.length]; }
  update(era: number, travelling: boolean): void { for (let e = 0; e < 4; e++) this.groups[e].visible = e === era && !travelling; }
  aim(cam: THREE.Vector3, fwd: THREE.Vector3): Text | null {
    this.near = null; let best = 0.88;
    for (const f of this.fox) { if (!f.g.visible || !f.g.parent?.visible) continue; this.pos.copy(f.g.position); this.pos.y += 0.3; this.to.subVectors(this.pos, cam); const d = this.to.length(); if (d > 3) continue; const dot = this.to.divideScalar(d).dot(fwd); if (dot > best) { best = dot; this.near = f; } }
    return this.near ? { en: 'pick up the little fox', ja: '小さな狐を拾う' } : null;
  }
  use(): void {
    const f = this.near; if (!f) return; f.g.visible = false; this.found.add(f.id); this.chime?.();
    try { localStorage.setItem(KEY, JSON.stringify([...this.found])); } catch { /* storage may be unavailable */ }
    this.say(`Fox ${this.found.size} / ${this.fox.length} · 狐 ${this.found.size} / ${this.fox.length}`);
  }
  dispose(): void { for (const g of this.geos) g.dispose(); this.mat.dispose(); this.group.removeFromParent(); }
}
