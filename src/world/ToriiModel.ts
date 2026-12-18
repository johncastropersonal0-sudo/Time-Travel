import * as THREE from 'three';
import { ERA_BLACK, ERA_STONE, ERA_WOOD } from '../materials/Materials';
import { ERA_BITS, patchWeathering, type EraSet } from '../materials/Weathering';

/**
 * The big gate (assets-src/torii/torii_4.fbx, baked by scripts/bake-torii.mjs): a high-poly Ōtorii in two levels of detail with a base
 * colour and a normal map per material. Standing on y = 0, centred on x, the plaque on the -z side (the side a visitor walking up sees),
 * `height` metres tall. Used for the Ōtorii of the Modern Day and the Reclaimed Future only; the other two eras keep the plain gate.
 */
export interface ToriiModel {
  height: number; width: number;
  /** x of the two pillars' centres, their radius and the z of their centres */
  poles: { x: [number, number]; r: number };
  lods: Record<string, THREE.BufferGeometry>[];
  maps: Record<string, { col: THREE.Texture; nrm: THREE.Texture }>;
}
interface Meta { height: number; width: number; poles: ToriiModel['poles']; lods: Record<string, { verts: number; indices: number; position: number; normal: number; uv: number; index: number }>[] }

export async function loadToriiModel(base: string): Promise<ToriiModel> {
  const meta = await (await fetch(`${base}torii.json`)).json() as Meta;
  const bin = await (await fetch(`${base}torii.bin`)).arrayBuffer();
  const lods = meta.lods.map((parts) => {
    const out: Record<string, THREE.BufferGeometry> = {};
    for (const [k, p] of Object.entries(parts)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, p.position, p.verts * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bin, p.normal, p.verts * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, p.uv, p.verts * 2), 2));
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(bin, p.index, p.indices), 1));
      g.computeBoundingSphere(); out[k] = g;
    }
    return out;
  });
  const loader = new THREE.TextureLoader(), keys = Object.keys(meta.lods[0]);
  const tex = (file: string, srgb: boolean): Promise<THREE.Texture> => new Promise((res, rej) => loader.load(`${base}${file}`, (t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; res(t);
  }, undefined, rej));
  const maps: ToriiModel['maps'] = {};
  await Promise.all(keys.map(async (k) => { const [col, nrm] = await Promise.all([tex(`${k}_col.jpg`, true), tex(`${k}_nrm.jpg`, false)]); maps[k] = { col, nrm }; }));
  return { height: meta.height, width: meta.width, poles: meta.poles, lods, maps };
}

/** the era tables and the look of each part: [era table, roughness, metalness, moss, weathering] */
const LOOK: Record<string, [EraSet, number, number, number, number]> = {
  headRed: [ERA_WOOD, 0.55, 0, 0.1, 0.3], midRed: [ERA_WOOD, 0.55, 0, 0.1, 0.3], poleWood: [ERA_WOOD, 0.6, 0, 0.15, 0.4], board: [ERA_WOOD, 0.7, 0, 0.1, 0.3], extra: [ERA_WOOD, 0.6, 0, 0.1, 0.3],
  headBlack: [ERA_BLACK, 0.4, 0, 0.05, 0.2], headBase: [ERA_BLACK, 0.4, 0, 0.05, 0.2], midBlack: [ERA_BLACK, 0.4, 0, 0.05, 0.2], poleBlack: [ERA_BLACK, 0.45, 0, 0.1, 0.3],
  poleStone: [ERA_STONE, 0.85, 0, 0.25, 0.5], rope: [ERA_WOOD, 0.95, 0, 0.05, 0.3], plate: [ERA_BLACK, 0.4, 0.6, 0, 0.2],
};
/** the same eras show the gate that the material mask lets through: the Modern Day (bit 1) and the Reclaimed Future (bit 8) */
export const GRAND_ERAS = ERA_BITS[0] | ERA_BITS[3];

/** one gate, seen from near (full detail) or far (about a seventh of the triangles); the materials are shared by both and by every gate made */
export function buildGrandGate(model: ToriiModel, shared: { mats: THREE.MeshStandardMaterial[] }): THREE.LOD {
  const mats: Record<string, THREE.MeshStandardMaterial> = {};
  for (const k of Object.keys(model.maps)) {
    const [era, rough, metal, moss, weather] = LOOK[k], M = model.maps[k];
    const m = new THREE.MeshStandardMaterial({ map: M.col, normalMap: M.nrm, normalScale: new THREE.Vector2(0.9, 0.9), roughness: rough, metalness: metal });
    patchWeathering(m, { worldUV: 1, ownUV: true, instanced: false, contact: true, moss, weather, mask: GRAND_ERAS, era });
    mats[k] = m; shared.mats.push(m);
  }
  const lod = new THREE.LOD();
  model.lods.forEach((parts, l) => {
    const g = new THREE.Group();
    for (const [k, geo] of Object.entries(parts)) { const mesh = new THREE.Mesh(geo, mats[k]); mesh.castShadow = k !== 'rope' && k !== 'plate'; mesh.receiveShadow = true; g.add(mesh); }
    lod.addLevel(g, l ? 110 : 0);
  });
  return lod;
}
