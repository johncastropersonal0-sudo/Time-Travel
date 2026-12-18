import * as THREE from 'three';
import { patchEraOnly, patchGatePresence } from '../materials/Weathering';
import { shadows as SH } from '../config/shadows.js';

interface Item { x: number; z: number; y?: number; r: number; yaw: number; mask: number }
export interface BlobSpot { x: number; z: number; y?: number; yaw?: number; mask?: number }

/**
 * Cheap fake contact shadows: flat instanced decals (soft round or square blob textures from /textures) lying just above
 * the ground under statues, lanterns, gate pillars and street lights, so heavy objects sit on the ground instead of
 * floating over it. Each decal carries an era mask so it only exists while its object does. Sizes and opacities come
 * from src/config/shadows.js `contactBlobs`.
 */
export class ContactBlobs {
  readonly group = new THREE.Group();
  private mats: THREE.Material[] = [];

  constructor(ground: (x: number, z: number) => number) {
    this.group.name = 'contact-blobs';
    const C = SH.contactBlobs, tl = new THREE.TextureLoader();
    const make = (tex: string, items: Item[], opacity: number, name: string, gates = false): void => {
      if (!items.length) return;
      const t = tl.load(`${import.meta.env.BASE_URL}textures/${tex}`); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
      if (gates) patchGatePresence(m, 0.05, 0.4, '0.5'); else patchEraOnly(m, 'attr');   // a gate's shadow appears as its pillars come up
      this.mats.push(m);
      const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      geo.setAttribute('aEraMask', new THREE.InstancedBufferAttribute(new Float32Array(items.map((i) => i.mask)), 1));
      const mesh = new THREE.InstancedMesh(geo, m, items.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      items.forEach((it, i) => mesh.setMatrixAt(i, m4.compose(p.set(it.x, (it.y ?? ground(it.x, it.z)) + C.yOffset, it.z), q.setFromAxisAngle(up, it.yaw), sc.set(it.r * 2, 1, it.r * 2))));
      mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); mesh.renderOrder = 2; mesh.name = name; mesh.frustumCulled = true;
      this.group.add(mesh);
    };
    this.make = make;
  }
  private make!: (tex: string, items: Item[], opacity: number, name: string, gates?: boolean) => void;

  /** build all decal layers: round (statues, lanterns, street lights) and square (gate pillars) */
  build(kitsune: BlobSpot[], lanterns: BlobSpot[], lights: BlobSpot[], pillars: BlobSpot[]): void {
    const C = SH.contactBlobs, norm = (list: BlobSpot[], r: number): Item[] => list.map((s) => ({ x: s.x, z: s.z, y: s.y, r, yaw: s.yaw ?? 0, mask: s.mask ?? 15 }));
    this.make(C.kitsune.texture, [...norm(kitsune, C.kitsune.radius), ...norm(lanterns, C.lantern.radius), ...norm(lights, C.light.radius)], C.kitsune.opacity, 'blobs-round');
    this.make(C.gatePillar.texture, norm(pillars, C.gatePillar.radius), C.gatePillar.opacity, 'blobs-pillars', true);
  }

  dispose(): void { this.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) m.geometry.dispose(); }); this.mats.forEach((m) => { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); }); }
}
