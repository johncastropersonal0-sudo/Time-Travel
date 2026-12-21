import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from './World';
import { eraBits } from '../packs/registry';

/**
 * Near-path ambience from the benchmark pictures, around the entrance plaza: lit vending machines today (the Modern tiles), and rows of glowing
 * red paper lanterns on poles in Edo and Meiji. Few boxes, merged per material, no lights of their own (glow is emissive, bloom does the rest).
 */
export class Roadside {
  readonly group = new THREE.Group();
  readonly props: { obj: THREE.Object3D; mask: number }[] = [];
  private mats: THREE.Material[] = []; private geos: THREE.BufferGeometry[] = [];

  constructor(world: World) {
    const seg = world.path.segs.find((x) => x.name === 'plaza')!;
    const mat = (p: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial(p); this.mats.push(m); return m; };
    const place = (g: THREE.BufferGeometry, m: THREE.Material, mask: number, name: string) => {
      this.geos.push(g); const o = new THREE.Mesh(g, m); o.name = name; o.frustumCulled = true; this.group.add(o); this.props.push({ obj: o, mask });
    };
    const at = (s: number, lat: number) => { const f = world.frame(s, lat), y = world.terrainAt(f.x, f.z); return { f, y, yaw: Math.atan2(f.tx, f.tz) }; };
    const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, yaw: number): THREE.BufferGeometry => { g.rotateY(yaw); g.translate(x, y, z); return g; };
    const MODERN = eraBits((p) => p.props.family === 'modern' && p.props.lamps === 'lit'), OLD = eraBits((p) => p.props.family === 'edo' || p.props.family === 'meiji');

    // vending machines: a body and a bright front panel, two side by side at either side of the approach
    const body: THREE.BufferGeometry[] = [], panel: THREE.BufferGeometry[] = [];
    for (const [ds, lat] of [[9, -6.2], [9, 6.2], [11, 6.2]] as const) {
      const { f, y, yaw } = at(seg.s0 + ds, lat), face = lat < 0 ? yaw - Math.PI / 2 : yaw + Math.PI / 2;
      body.push(put(new THREE.BoxGeometry(0.9, 1.8, 0.75).translate(0, 0.9, 0), f.x, y, f.z, face));
      const pn = new THREE.BoxGeometry(0.7, 1.3, 0.04).translate(0, 1.0, 0.4); panel.push(put(pn, f.x, y, f.z, face));
    }
    place(mergeGeometries(body)!, mat({ color: 0xc8c8cc, roughness: 0.4, metalness: 0.6 }), MODERN, 'vending-body');
    place(mergeGeometries(panel)!, mat({ color: 0x223040, emissive: 0xcfe4ff, emissiveIntensity: 1.6, roughness: 0.3 }), MODERN, 'vending-glow');

    // paper lanterns: a pole each side and a string of red lanterns between them
    const pole: THREE.BufferGeometry[] = [], lamp: THREE.BufferGeometry[] = [];
    for (const ds of [14, 24]) {
      const a = at(seg.s0 + ds, -5.2), b = at(seg.s0 + ds, 5.2);
      for (const q of [a, b]) pole.push(put(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 6).translate(0, 2.1, 0), q.f.x, q.y, q.f.z, 0));
      for (let i = 1; i < 7; i++) {
        const t = i / 7, x = a.f.x + (b.f.x - a.f.x) * t, z = a.f.z + (b.f.z - a.f.z) * t, y0 = a.y + (b.y - a.y) * t, sag = Math.sin(t * Math.PI) * 0.35;
        lamp.push(put(new THREE.SphereGeometry(0.26, 10, 8).scale(1, 1.25, 1).translate(0, 3.5 - sag, 0), x, y0, z, 0));
      }
    }
    place(mergeGeometries(pole)!, mat({ color: 0x3a2a1e, roughness: 0.9 }), OLD, 'lantern-poles');
    place(mergeGeometries(lamp)!, mat({ color: 0xb83a24, emissive: 0xe85a24, emissiveIntensity: 1.0, roughness: 0.6 }), OLD, 'paper-lanterns');
  }
  dispose(): void { this.geos.forEach((g) => g.dispose()); this.mats.forEach((m) => m.dispose()); }
}
