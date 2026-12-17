import * as THREE from 'three';
import { GeoBuilder, hexLathe, lathe, taperedTube, type V3 } from '../core/Geo';
import type { Mats } from '../materials/Materials';
import { buildKitsuneMeshes } from './Kitsune';
import { sharedUniforms, patchWeathering, WX_TOPPLE_BEGIN, WX_TOPPLE_GLSL, WX_TOPPLE_NORMAL } from '../materials/Weathering';
import { FLICKER_GLSL, flameUniforms } from '../materials/Flame';
import { ERA_WOOD } from '../materials/Materials';
import type { LanternModel } from './LanternModel';
import { overgrowth as OG } from '../config/overgrowth.js';

// ---------- Ishidōrō (stone lantern) ----------
export function lanternGeometries(): { stone: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const st = new GeoBuilder(), gl = new GeoBuilder();
  st.add('m', hexLathe([[0, 0], [0.4, 0], [0.4, 0.1], [0.34, 0.16], [0.2, 0.2], [0, 0.2]]));                       // kiso base
  st.add('m', lathe([[0, 0.2], [0.17, 0.2], [0.15, 0.55], [0.155, 1.0], [0.18, 1.04], [0, 1.04]], 14));            // sao shaft
  st.add('m', hexLathe([[0, 1.0], [0.2, 1.0], [0.3, 1.07], [0.34, 1.14], [0.3, 1.18], [0, 1.18]]));                // nakadai
  st.add('m', hexLathe([[0, 1.18], [0.26, 1.18], [0.26, 1.64], [0, 1.64]]));                                       // hibukuro
  st.add('m', hexLathe([[0, 1.64], [0.58, 1.64], [0.6, 1.7], [0.5, 1.76], [0.32, 1.88], [0.16, 2.0], [0.08, 2.05], [0, 2.05]])); // kasa
  st.add('m', lathe([[0, 2.04], [0.07, 2.04], [0.1, 2.1], [0.085, 2.18], [0.035, 2.25], [0, 2.28]], 12));         // hōju
  for (let i = 0; i < 6; i += 2) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const r = 0.2275; // hex apothem at radius 0.26
    gl.add('m', new THREE.PlaneGeometry(0.17, 0.3), [Math.sin(a) * (r + 0.003), 1.41, Math.cos(a) * (r + 0.003)], [0, a, 0]);
  }
  const out = { stone: st.merge('m')!, glow: gl.merge('m')! };
  st.dispose(); gl.dispose();
  return out;
}

export interface LanternSpot { x: number; y: number; z: number; yaw: number; s?: number }

/** the baked shrine-lantern model's two materials: PBR lacquer (era/weather/topple patched like every other prop) and the paper windows */
function lanternModelMaterials(model: LanternModel): { body: THREE.MeshStandardMaterial; glow: THREE.MeshStandardMaterial } {
  const M = model.maps;
  const body = new THREE.MeshStandardMaterial({ map: M.base, normalMap: M.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: M.rough, roughness: 1, metalnessMap: M.metal, metalness: 1, aoMap: M.ao, aoMapIntensity: 0.9 });
  patchWeathering(body, { worldUV: 1, ownUV: true, instanced: true, contact: true, topple: true, era: ERA_WOOD });
  const glow = new THREE.MeshStandardMaterial({ color: 0x2a1a0c, map: M.faceDiffuse, normalMap: M.faceNormal, emissive: 0xffb15a, emissiveMap: M.faceDiffuse, emissiveIntensity: 1.25, roughness: 0.7, side: THREE.DoubleSide });
  return { body, glow };
}

export function buildLanterns(spots: LanternSpot[], mats: Mats, rand0: () => number, model?: LanternModel | null, late?: { from: number; rand: () => number }): THREE.Group {
  const grp = new THREE.Group(), n = spots.length;
  const { stone, glow } = model ? { stone: model.stone, glow: model.glow } : lanternGeometries();
  const mm = model ? lanternModelMaterials(model) : null;
  const bodyMat: THREE.Material = mm ? mm.body : mats.lanternStone, gm: THREE.MeshStandardMaterial = mm ? mm.glow : mats.glow;
  // per-lantern flame state: aOff = 1 means snuffed. Meshes without the attribute read 0 (lit), so the shared glow material is safe elsewhere.
  const aOff = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  aOff.setUsage(THREE.DynamicDrawUsage);
  glow.setAttribute('aOff', aOff);
  if (!gm.userData.flame) {
    gm.userData.flame = true;
    gm.customProgramCacheKey = () => 'glow-flame';
    gm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uEraMix: sharedUniforms.uEraMix, uEraOrigin: sharedUniforms.uEraOrigin, uEraReach: sharedUniforms.uEraReach, uEraA: sharedUniforms.uEraA, uEraB: sharedUniforms.uEraB, uFlame: flameUniforms.uFlame });
      // lit windows tip over together with their lantern in the Reclaimed Future
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float aOff; varying float vOff; varying float vPh;\nuniform float uEraMix; uniform vec3 uEraOrigin; uniform float uEraReach; uniform float uEraA; uniform float uEraB;\n${WX_TOPPLE_GLSL}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${WX_TOPPLE_NORMAL}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n#ifdef USE_INSTANCING\nvPh = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.61;\n#else\nvPh = modelMatrix[3].x * 0.37 + modelMatrix[3].z * 0.61;\n#endif\nvOff = max(aOff, wxFut());   // windows go dark as the Reclaimed Future arrives\n${WX_TOPPLE_BEGIN}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vOff; varying float vPh;\n${FLICKER_GLSL}`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= (1.0 - 0.93 * vOff) * wxFlicker(vPh);');
    };
    gm.needsUpdate = true;
  }
  const aW = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), aM = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  const aS = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), aT = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  // Reclaimed Future: some lanterns lean, some have toppled onto their side (shader-driven, so they tip over with the timelapse)
  const aTop = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  const dmg = OG.damage.lanterns as { toppled: number; cracked: number };
  const a = new THREE.InstancedMesh(stone, bodyMat, n), b = new THREE.InstancedMesh(glow, gm, n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  spots.forEach((l, i) => {
    const rand = late && i >= late.from ? late.rand : rand0;
    const s = (l.s ?? 1) * (0.92 + rand() * 0.16), tilt = (rand() - 0.5) * 0.03;
    e.set((rand() - 0.5) * 0.02, l.yaw, tilt, 'YXZ'); q.setFromEuler(e);
    m4.compose(p.set(l.x, l.y - 0.05, l.z), q, sc.set(s, s, s));
    a.setMatrixAt(i, m4); b.setMatrixAt(i, m4);
    aW.setX(i, rand()); aM.setX(i, 0.55 + rand() * 0.45); aS.setX(i, s); aT.setX(i, tilt);
    aOff.setX(i, rand() < 0.35 ? 1 : 0); // about a third start unlit, so there is something to ignite
    const r = rand(), ang = rand() * 6.283, ax = Math.cos(ang), az = Math.sin(ang);
    if (r < dmg.toppled) aTop.setXYZW(i, ax, az, 1.25 + rand() * 0.25, 0.34 * s);              // fallen on its side (roof end lifted by the pivot)
    else if (r < dmg.toppled + dmg.cracked * 0.6) aTop.setXYZW(i, ax, az, 0.1 + rand() * 0.2, 0.02 * s); // leaning, held up by roots
  });
  stone.setAttribute('aWeathering', aW); stone.setAttribute('aMossFactor', aM);
  stone.setAttribute('aScale', aS); stone.setAttribute('aTilt', aT); stone.setAttribute('aTop', aTop); glow.setAttribute('aTop', aTop);
  for (const m of [a, b]) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
  a.castShadow = true; a.receiveShadow = true; a.name = 'lanterns';
  b.name = 'lantern-glow';
  grp.add(a, b);
  grp.userData.aOff = aOff;
  return grp;
}

// ---------- Kitsune ----------
export type FoxAttribute = 'key' | 'jewel' | 'scroll' | 'sheaf';

/** Seated Inari fox on a two-tier pedestal. Body, head, ears and tail are one smooth surface from `Kitsune.ts`; the bib is fitted to it. Faces +z. `pair` selects the shape variation, `mirror` flips it for the second guardian. */
export function buildKitsune(attr: FoxAttribute, pair = 0, mirror = false): GeoBuilder {
  const b = new GeoBuilder();
  b.box('stone', 1.3, 0.34, 1.5, [0, 0.07, 0], [0, 0, 0], 0.03);
  b.box('stone', 1.0, 0.36, 1.2, [0, 0.42, 0], [0, 0, 0], 0.03);
  const Y = 0.6; // top of pedestal
  const k = buildKitsuneMeshes(pair, mirror);
  // one mesh for every era; the granite shader adds cracks and chipped tips as the Reclaimed-Future blend arrives
  b.add('granite', k.body, [0, Y - 0.01, 0]);
  b.add('clothFox', k.bib, [0, Y - 0.01, 0]);
  b.add('clothFox', k.knot, [0, Y - 0.01, 0]);
  // symbolic attribute held at the mouth / paws
  const mouth: V3 = [0, Y + 0.875, 0.27];
  if (attr === 'jewel') {
    b.add('bronze', new THREE.SphereGeometry(0.075, 18, 14), [0.14, Y + 0.13, 0.4]);
    b.add('bronze', new THREE.ConeGeometry(0.04, 0.11, 12), [0.14, Y + 0.25, 0.4]);
  } else if (attr === 'key') {
    b.add('bronze', new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), mouth, [Math.PI / 2, 0, 0]);
    b.add('bronze', new THREE.TorusGeometry(0.03, 0.008, 8, 16), [mouth[0], mouth[1], mouth[2] - 0.18]);
    for (let i = 0; i < 3; i++) b.box('bronze', 0.05, 0.012, 0.025, [mouth[0], mouth[1] - 0.03, mouth[2] + 0.1 + i * 0.045], [0, 0, 0], 0.003);
  } else if (attr === 'scroll') {
    b.add('paper', new THREE.CylinderGeometry(0.035, 0.035, 0.34, 14), mouth, [0, 0, Math.PI / 2]);
    b.add('bronze', new THREE.CylinderGeometry(0.042, 0.042, 0.03, 14), [0.17, mouth[1], mouth[2]], [0, 0, Math.PI / 2]);
    b.add('bronze', new THREE.CylinderGeometry(0.042, 0.042, 0.03, 14), [-0.17, mouth[1], mouth[2]], [0, 0, Math.PI / 2]);
  } else {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, r = 0.05 + 0.02 * (i % 3);
      const blade = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * r, 0.14, Math.sin(a) * r), new THREE.Vector3(Math.cos(a) * r * 2.3, 0.3, Math.sin(a) * r * 2.3)]);
      b.add('straw', taperedTube(blade, 10, 5, (t) => 0.012 * (1 - 0.7 * t)), [mouth[0], mouth[1] - 0.12, mouth[2] + 0.06], [0.3, 0, 0]);
    }
    b.add('straw', new THREE.TorusGeometry(0.05, 0.012, 6, 14), [mouth[0], mouth[1] + 0.02, mouth[2] + 0.06], [Math.PI / 2 + 0.3, 0, 0]);
  }
  return b;
}

// ---------- Omokaru-ishi ----------
export function buildOmokaru(): GeoBuilder {
  const b = new GeoBuilder();
  for (const x of [-0.9, 0.9]) {
    b.add('stone', hexLathe([[0, 0], [0.5, 0], [0.5, 0.16], [0.4, 0.25], [0, 0.25]]), [x, 0, 0]);
    b.add('stone', lathe([[0, 0.25], [0.3, 0.25], [0.3, 0.7], [0.36, 0.78], [0, 0.78]], 14), [x, 0, 0]);
    const g = new THREE.IcosahedronGeometry(0.3, 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + 0.06 * Math.sin(p.getX(i) * 17 + p.getZ(i) * 11) * Math.cos(p.getY(i) * 13); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    g.computeVertexNormals();
    b.add('stone', g, [x, 1.05, 0], [0, x, 0], [1, 0.85, 1]);
  }
  return b;
}

// ---------- boulders & leaf litter ----------
export function boulderGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.16 * Math.sin(x * 3.1 + z * 2.3) * Math.cos(y * 2.7 + x * 1.3) + 0.05 * Math.sin(x * 11 + y * 9 + z * 7);
    p.setXYZ(i, x * n, Math.max(y * n, -0.45), z * n);
  }
  g.computeVertexNormals();
  g.deleteAttribute('uv');
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  return g;
}

export function buildBoulders(spots: { x: number; y: number; z: number; s: number; r: number }[], mats: Mats, rand: () => number): THREE.InstancedMesh {
  const n = spots.length, g = boulderGeometry();
  const aW = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), aM = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  const m = new THREE.InstancedMesh(g, mats.stoneI, n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  spots.forEach((s, i) => {
    e.set((rand() - 0.5) * 0.4, s.r, (rand() - 0.5) * 0.4, 'YXZ'); q.setFromEuler(e);
    m4.compose(p.set(s.x, s.y + s.s * 0.12, s.z), q, sc.set(s.s * (0.9 + rand() * 0.4), s.s * (0.6 + rand() * 0.3), s.s * (0.9 + rand() * 0.4)));
    m.setMatrixAt(i, m4);
    aW.setX(i, rand()); aM.setX(i, 0.7 + rand() * 0.3);
  });
  g.setAttribute('aWeathering', aW); g.setAttribute('aMossFactor', aM);
  m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere();
  m.castShadow = true; m.receiveShadow = true; m.name = 'boulders';
  return m;
}

export function buildLeafLitter(spots: { x: number; y: number; z: number }[], mats: Mats, rand: () => number): THREE.InstancedMesh {
  const g = new THREE.PlaneGeometry(0.17, 0.17, 1, 2);
  const lp = g.attributes.position;
  for (let i = 0; i < lp.count; i++) lp.setZ(i, 0.012 * (1 - Math.abs(lp.getX(i)) * 10)); // slight cupped curl
  g.rotateX(-Math.PI / 2);
  const m = new THREE.InstancedMesh(g, mats.leaf, spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), c = new THREE.Color();
  const pal = [0x8a4a1c, 0xa5561d, 0x6d3b1a, 0xb0782a, 0x5c4a22, 0x9b3a1a, 0x4f5a24];
  spots.forEach((s, i) => {
    e.set((rand() - 0.5) * 0.3, rand() * 6.283, (rand() - 0.5) * 0.3, 'YXZ'); q.setFromEuler(e);
    const k = 0.7 + rand() * 0.9;
    m4.compose(p.set(s.x, s.y + 0.012, s.z), q, new THREE.Vector3(k, k, k));
    m.setMatrixAt(i, m4);
    m.setColorAt(i, c.setHex(pal[Math.floor(rand() * pal.length)]).multiplyScalar(0.7 + rand() * 0.4));
  });
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.computeBoundingSphere();
  m.receiveShadow = true; m.name = 'leaf-litter';
  return m;
}
