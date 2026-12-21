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

    // vending machines: a coloured body and a lit front drawn on a small canvas (rows of drinks, a coin slot, buttons)
    const face = ((): THREE.CanvasTexture => {
      const c = document.createElement('canvas'); c.width = 96; c.height = 192; const g = c.getContext('2d')!;
      g.fillStyle = '#e9f2ff'; g.fillRect(0, 0, 96, 192);
      const cols = ['#d8402a', '#2a7fd8', '#3aa655', '#e8b020', '#8a4fc0', '#e8e8e8'];
      for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) { g.fillStyle = cols[(r * 3 + k) % cols.length]; g.fillRect(6 + k * 17, 10 + r * 30, 11, 22); g.fillStyle = '#ffffffaa'; g.fillRect(8 + k * 17, 12 + r * 30, 3, 18); }
      g.fillStyle = '#1b2430'; g.fillRect(0, 136, 96, 56);
      g.fillStyle = '#555'; g.fillRect(8, 142, 40, 8); g.fillStyle = '#ffd24a'; for (let k = 0; k < 5; k++) g.fillRect(8 + k * 8, 156, 6, 6);
      g.fillStyle = '#0c1118'; g.fillRect(20, 170, 56, 16);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    this.mats.push({ dispose: () => face.dispose() } as THREE.Material);
    const bodyR: THREE.BufferGeometry[] = [], bodyB: THREE.BufferGeometry[] = [], panel: THREE.BufferGeometry[] = [];
    let vi = 0;
    for (const [ds, lat] of [[9, -6.2], [11, -6.2], [9, 6.2], [11, 6.2]] as const) {
      const { f, y, yaw } = at(seg.s0 + ds, lat), faceYaw = lat < 0 ? yaw - Math.PI / 2 : yaw + Math.PI / 2;
      const b = put(new THREE.BoxGeometry(0.9, 1.8, 0.75).translate(0, 0.9, 0), f.x, y, f.z, faceYaw); (vi++ % 2 ? bodyB : bodyR).push(b);
      panel.push(put(new THREE.PlaneGeometry(0.76, 1.5).translate(0, 1.0, 0.385), f.x, y, f.z, faceYaw));
    }
    place(mergeGeometries(bodyR)!, mat({ color: 0xc03028, roughness: 0.4, metalness: 0.4 }), MODERN, 'vending-body-red');
    place(mergeGeometries(bodyB)!, mat({ color: 0x2a62b8, roughness: 0.4, metalness: 0.4 }), MODERN, 'vending-body-blue');
    place(mergeGeometries(panel)!, mat({ color: 0xffffff, map: face, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.8, roughness: 0.3 }), MODERN, 'vending-glow');

    // paper lanterns on posts along both edges of the plaza: a post with a short arm, a ribbed paper cylinder with dark caps
    const pole: THREE.BufferGeometry[] = [], paper: THREE.BufferGeometry[] = [], caps: THREE.BufferGeometry[] = [];
    for (let ds = 8; ds <= 36; ds += 7) for (const lat of [-5.4, 5.4]) {
      const q = at(seg.s0 + ds, lat), ax = (lat < 0 ? 1 : -1) * 0.45;       // the arm reaches toward the path
      const o = (g: THREE.BufferGeometry, dx: number, y: number): THREE.BufferGeometry => { g.translate(dx, y, 0); return put(g, q.f.x, q.y, q.f.z, q.yaw); };
      pole.push(o(new THREE.CylinderGeometry(0.06, 0.08, 3.1, 6), 0, 1.55));
      pole.push(o(new THREE.BoxGeometry(Math.abs(ax) * 2, 0.06, 0.06), ax, 3.05));
      paper.push(o(new THREE.CylinderGeometry(0.2, 0.2, 0.52, 10), ax * 2, 2.62));
      caps.push(o(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10), ax * 2, 2.9), o(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10), ax * 2, 2.35));
    }
    place(mergeGeometries(pole)!, mat({ color: 0x3a2a1e, roughness: 0.9 }), OLD, 'lantern-poles');
    place(mergeGeometries(caps)!, mat({ color: 0x1a1410, roughness: 0.7 }), OLD, 'lantern-caps');
    place(mergeGeometries(paper)!, mat({ color: 0xc8452a, emissive: 0xe8641f, emissiveIntensity: 0.9, roughness: 0.6 }), OLD, 'paper-lanterns');
  }
  dispose(): void { this.geos.forEach((g) => g.dispose()); this.mats.forEach((m) => m.dispose()); }
}
