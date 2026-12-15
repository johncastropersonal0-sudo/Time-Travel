import * as THREE from 'three';
import type { Mats } from '../materials/Materials';
import { overgrowth as OG } from '../config/overgrowth.js';
import { chunked, fernGeometry, mossGeometry, type Item, type UndergrowthHost } from './Undergrowth';
import { vineGeometry } from './Overgrowth';

interface TreeLike { x: number; y: number; z: number; s: number; yaw: number; tone: number }

/**
 * Reclaimed Future growth ON the existing cedars: spiralling vines up the trunks, moss collars and ferns at the roots
 * and curtains of hanging moss from the lower limbs. Everything is an instance of a `grow` material (scale 0 outside the
 * Reclaimed Future, rising with the timelapse), and the trees themselves are never read-for-removal, hidden, thinned or
 * shrunk: this class only reads their positions. Counts and heights come from src/config/overgrowth.js (`vines.onTrees`).
 */
export class TreeGrowth {
  readonly group = new THREE.Group();
  readonly counts = { vines: 0, moss: 0, ferns: 0, hanging: 0 };

  constructor(_w: UndergrowthHost, mats: Mats, trees: readonly TreeLike[], rand: () => number) {
    this.group.name = 'tree-growth';
    const V = OG.vines.onTrees as { perTree: [number, number]; height: [number, number] };
    const vines: Item[] = [], moss: Item[] = [], ferns: Item[] = [], hanging: Item[] = [];
    const tone = (r: number, g: number, b: number, j = 0.2) => new THREE.Color(r * (1 - j + rand() * 2 * j), g * (1 - j + rand() * 2 * j), b * (1 - j + rand() * 2 * j));
    for (const t of trees) {
      const r0 = 0.5 * t.s;                                          // trunk radius at the base
      // vines climbing the trunk: 1-2 strands, spiral baked into the vine geometry
      const nv = V.perTree[0] + Math.floor(rand() * (V.perTree[1] - V.perTree[0] + 1));
      for (let i = 0; i < nv; i++) {
        if (rand() < 0.35) continue;
        const a = rand() * 6.283, h = V.height[0] + rand() * (V.height[1] - V.height[0]);
        vines.push({ x: t.x + Math.cos(a) * r0 * 0.85, y: t.y - 0.1, z: t.z + Math.sin(a) * r0 * 0.85, yaw: rand() * 6.283, sx: 1.2 * t.s, sy: h, sz: 1.2 * t.s, c: tone(0.85, 1.0, 0.7) });
      }
      // moss collar: 3 cushions around the root flare
      if (rand() < 0.85) for (let i = 0; i < 3; i++) { const a = rand() * 6.283, r = r0 * (1.0 + rand() * 0.5); moss.push({ x: t.x + Math.cos(a) * r, y: t.y + 0.04, z: t.z + Math.sin(a) * r, yaw: rand() * 6.283, sx: 1.1 * t.s, sy: 0.8, sz: 1.0 * t.s, c: tone(0.5, 0.66, 0.45, 0.18) }); }
      // ferns tucked against the trunk
      if (rand() < 0.6) { const a = rand() * 6.283, r = r0 * 1.5; ferns.push({ x: t.x + Math.cos(a) * r, y: t.y - 0.02, z: t.z + Math.sin(a) * r, yaw: rand() * 6.283, sx: 1.2, sy: 1.1, sz: 1.2, c: tone(0.85, 1.0, 0.75) }); }
      // hanging moss from the lowest limbs (curtains, pointing down)
      if (rand() < 0.4) { const a = rand() * 6.283, hh = 5 + rand() * 5; hanging.push({ x: t.x + Math.cos(a) * r0 * 1.6, y: t.y + hh, z: t.z + Math.sin(a) * r0 * 1.6, yaw: rand() * 6.283, sx: 0.9, sy: 1.0 + rand() * 1.8, sz: 0.9, tilt: new THREE.Vector3(0, -1, 0), c: tone(0.7, 0.85, 0.6) }); }
    }
    this.counts.vines = vines.length; this.counts.moss = moss.length; this.counts.ferns = ferns.length; this.counts.hanging = hanging.length;
    const vg = vineGeometry(rand);
    // big 192 m cells keep the draw-call count low (vines and hanging moss share one geometry and material, so they are one list)
    this.group.add(chunked(vg, mats.vine, [...vines, ...hanging], 'tree-vines', 192), chunked(mossGeometry(), mats.mossG, moss, 'tree-moss', 192),
      chunked(fernGeometry(), mats.fernG, ferns, 'tree-ferns', 192));
    this.group.traverse((o) => { o.castShadow = false; });
  }
}
