import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';
import { sharedUniforms, type EraId } from '../materials/Weathering';
import type { Text } from '../packs/schema';
import type { AskBox } from '../ui/AskBox';
import type { Things } from '../ui/Things';
import { KoiSchool } from '../world/Koi';
import { PetFox } from '../world/PetFox';
import { freeSpot, type Spot } from '../world/Spots';
import type { World } from '../world/World';
import type { WorldHouse } from './WorldHouse';
import * as X from '../data/yardText';

const LETTERS = 'fushimi.letters', GUESTS = 'fushimi.guests';
interface Guest { name: string; day: string }
export interface YardHooks { read: (t: Text, sub: string, x: Text) => void; sound: (k: 'coin' | 'light' | 'suzu' | 'bow') => void; paper: () => void; bilingual: () => boolean; name: () => string; found: () => { foxes: [number, number]; slip: boolean; wish: boolean } }
/** shared corners, so the light runs smoothly over the stone */
const round = (g: THREE.BufferGeometry): THREE.BufferGeometry => { g.deleteAttribute('normal'); g.deleteAttribute('uv'); const m = mergeVertices(g, 1e-3), p = m.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 0.5 + p.getY(i) * 0.3; uv[i * 2 + 1] = p.getZ(i) * 0.5 + p.getY(i) * 0.3; } m.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return m; };
const load = <V,>(k: string, d: V): V => { try { return (JSON.parse(localStorage.getItem(k) ?? 'null') as V | null) ?? d; } catch { return d; } };
const save = (k: string, v: unknown): void => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be unavailable */ } };

/**
 * What makes the little house somebody's home: a vermilion gate frame round its door, a shelf for what was found on the mountain and a guest book inside; at the
 * foot of the stair a letter box, a tiny koi pond between stones and clipped azaleas, a fox that lives there, and after dusk a line of paper lanterns from the
 * path to the house. Merged by material; drawn only when the visitor is near.
 */
export class HouseYard {
  readonly group = new THREE.Group(); readonly fox: PetFox; readonly koi: KoiSchool | null = null; private yard = new THREE.Group(); private flag = new THREE.Group(); private foxes: THREE.InstancedMesh; private extras: THREE.Mesh[] = [];
  private lamps: THREE.InstancedMesh | null = null; private lampU = { uAmt: { value: 0 }, uTime: sharedUniforms.uTime, uSteady: { value: 0 } }; private page = document.createElement('canvas'); private pageTex = new THREE.CanvasTexture(this.page); private era: EraId = 0; private seenAt = -1; readonly clear: { x: number; z: number; r: number }[] = []; readonly at: { box?: Spot; pond?: Spot; book: THREE.Vector3; shelf: THREE.Vector3 };

  constructor(world: World, house: WorldHouse, things: Things, private ask: AskBox, private h: YardHooks) {
    const m = world.matMap(), out = house.outside, k = house.kitchenAt, parts = new Map<THREE.Material, THREE.BufferGeometry[]>(), near = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const put = (to: Map<THREE.Material, THREE.BufferGeometry[]>, mat: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number): void => { const n = (g.index ? g.toNonIndexed() : g).translate(x, y, z); const a = to.get(mat); if (a) a.push(n); else to.set(mat, [n]); }, box = (w: number, hh: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, hh, d), cyl = (a: number, b: number, hh: number, n = 14): THREE.BufferGeometry => new THREE.CylinderGeometry(a, b, hh, n);
    this.group.name = 'house-yard'; this.group.add(this.yard);
    // ---- the gate round the door: the curtained doorway in the south wall of floor 1 ----
    const dz = k.z + 3.56; for (const s of [-1, 1]) { put(parts, m.verm, cyl(0.085, 0.1, 2.5), k.x + s * 1.02, k.y + 1.25, dz); put(parts, m.black, cyl(0.12, 0.13, 0.22), k.x + s * 1.02, k.y + 0.11, dz); world.colliders.addObb(k.x + s * 1.02, dz, 0.1, 0.1, 0, 15, k.y + 2.4, k.y - 0.1); }
    put(parts, m.verm, box(2.5, 0.12, 0.1), k.x, k.y + 2.18, dz); put(parts, m.verm, box(2.7, 0.14, 0.18), k.x, k.y + 2.53, dz); put(parts, m.black, box(2.86, 0.07, 0.24), k.x, k.y + 2.635, dz); put(parts, m.black, box(0.2, 0.26, 0.05), k.x, k.y + 2.35, dz + 0.04);
    // ---- the shelf of found things and the guest book, on and over the cabinet of floor 1 ----
    this.at = { book: new THREE.Vector3(k.x + 2.1, k.y + 1.03, k.z + 2.86), shelf: new THREE.Vector3(k.x + 3.06, k.y + 1.55, k.z + 0.85) }; const sh = this.at.shelf;
    put(parts, m.wood, box(1.1, 0.035, 0.2), sh.x, sh.y - 0.13, sh.z); put(parts, m.wood, box(1.1, 0.035, 0.2), sh.x, sh.y + 0.17, sh.z); for (const s of [-1, 1]) put(parts, m.wood, box(0.035, 0.44, 0.2), sh.x + s * 0.55, sh.y + 0.02, sh.z);
    const fg = mergeGeometries([new THREE.SphereGeometry(0.034, 10, 8).scale(1, 1.3, 0.9).translate(0, 0.045, 0), new THREE.SphereGeometry(0.024, 10, 8).translate(0, 0.105, -0.012), new THREE.ConeGeometry(0.009, 0.028, 6).translate(-0.012, 0.135, -0.01), new THREE.ConeGeometry(0.009, 0.028, 6).translate(0.012, 0.135, -0.01), new THREE.ConeGeometry(0.01, 0.03, 8).rotateX(-Math.PI / 2).translate(0, 0.1, -0.04), new THREE.SphereGeometry(0.018, 8, 6).scale(0.8, 2, 0.8).translate(0.03, 0.05, 0.02)])!;
    this.foxes = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.55, emissive: 0x4a3c2a }), 12); const q = new THREE.Matrix4(); for (let i = 0; i < 12; i++) this.foxes.setMatrixAt(i, q.makeRotationY(((i * 5) % 7 - 3) * 0.09).setPosition(sh.x - 0.44 + (i % 6) * 0.13, sh.y + (i < 6 ? 0.19 : -0.112), sh.z - 0.01)); this.foxes.count = 0; this.foxes.name = 'found-foxes'; this.group.add(this.foxes);
    const paper = new THREE.MeshStandardMaterial({ color: 0xf5ecd8, roughness: 0.9, emissive: 0x4a4234, side: THREE.DoubleSide }), plaque = new THREE.MeshStandardMaterial({ color: 0xc79a62, roughness: 0.8, emissive: 0x33230f });
    { const a = new THREE.Mesh(box(0.05, 0.12, 0.012), paper), b = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 5), plaque); a.position.set(sh.x + 0.38, sh.y + 0.245, sh.z); a.rotation.z = 0.2; b.rotation.x = Math.PI / 2 - 0.1; b.position.set(sh.x + 0.4, sh.y - 0.04, sh.z + 0.03); a.visible = b.visible = false; this.extras.push(a, b); this.group.add(a, b); }
    this.pageTex.colorSpace = THREE.SRGBColorSpace; const B = this.at.book; put(parts, m.wood, box(0.42, 0.018, 0.3), B.x, B.y - 0.022, B.z); { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.27), new THREE.MeshStandardMaterial({ map: this.pageTex, roughness: 0.95, emissive: 0xffffff, emissiveMap: this.pageTex, emissiveIntensity: 0.22 })); p.rotation.set(-Math.PI / 2, 0, 0); p.rotation.z = Math.PI; p.position.set(B.x, B.y - 0.008, B.z); this.group.add(p); } this.write();
    things.add({ at: B, reach: 1.9, aim: 0.93, text: { en: 'Sign the guest book', ja: '芳名帳に名前を書く' }, use: () => this.sign() }, { at: sh, reach: 2, aim: 0.93, text: { en: 'Look at the shelf', ja: '棚を見る' }, use: () => { const f = h.found(); h.read(X.SHELF, '', X.shelfLine(f.foxes[0], f.foxes[1], f.slip, f.wish)); } });
    // ---- the yard at the foot of the stair ----
    const taken: (Spot & { r: number })[] = [{ ...out, r: 1.4 }], pond = freeSpot(world, out.x, out.z, 4, 15, 2.5, 0.75, taken) ?? freeSpot(world, out.x, out.z, 4, 22, 2.2, 1.2, taken), rnd = mulberry32(909);
    if (pond) {
      this.at.pond = pond; taken.push({ ...pond, r: 2.6 }); const R = 1.75, wy = pond.y + 0.3, rocks: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283, s = 0.33 + rnd() * 0.15, g = round(new THREE.IcosahedronGeometry(1, 3)), p = g.attributes.position; const f1 = rnd() * 9; for (let j = 0; j < p.count; j++) { const kx = 1 + 0.13 * Math.sin(p.getX(j) * 3.1 + f1) * Math.cos(p.getZ(j) * 2.7 + f1) + 0.05 * Math.sin(p.getY(j) * 7 + f1); p.setXYZ(j, p.getX(j) * kx, p.getY(j) * kx, p.getZ(j) * kx); } g.computeVertexNormals(); const x = pond.x + Math.cos(a) * (R + 0.16), z = pond.z + Math.sin(a) * (R + 0.16); rocks.push(g.scale(s * 1.1, s * (0.95 + rnd() * 0.4), s).rotateY(rnd() * 6).translate(x, Math.min(world.groundAt(x, z), pond.y) + 0.2, z)); }
      for (const g of rocks) put(near, m.granite, g, 0, 0, 0); put(near, new THREE.MeshStandardMaterial({ color: 0x23332c, roughness: 1 }), new THREE.CylinderGeometry(R + 0.1, R + 0.1, 0.04, 28), pond.x, pond.y + 0.0, pond.z); put(near, m.stone, new THREE.CylinderGeometry(R + 0.22, R + 0.3, 1.2, 28, 1, true), pond.x, pond.y - 0.35, pond.z);
      const water = new THREE.MeshStandardMaterial({ color: 0x2c4f48, transparent: true, opacity: 0.62, roughness: 0.06, metalness: 0.05, depthWrite: false }); water.customProgramCacheKey = () => 'yard-water';
      water.onBeforeCompile = (s) => { s.uniforms.uTime = sharedUniforms.uTime; s.uniforms.uRain = sharedUniforms.uRain; s.vertexShader = 'varying vec2 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xz;'); s.fragmentShader = 'varying vec2 vW; uniform float uTime, uRain;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', '{ vec2 r = 0.035 * (1.0 + 2.5 * uRain) * vec2(cos(vW.x * 5.0 + uTime * 0.9) + cos(vW.y * 8.3 - uTime * 1.3), sin(vW.y * 6.1 + uTime * 1.1) + cos(vW.x * 9.7 + uTime * 0.7)); normal = normalize(normal + (viewMatrix * vec4(r.x, 0.0, r.y, 0.0)).xyz); }'); };
      const w = new THREE.Mesh(new THREE.CircleGeometry(R + 0.12, 32).rotateX(-Math.PI / 2), water); w.position.set(pond.x, wy, pond.z); w.renderOrder = 1; w.name = 'yard-pond'; this.yard.add(w); this.koi = new KoiSchool({ x: 0, z: 0 }, R + 0.35, 0, [], 4); this.koi.group.position.set(pond.x, wy, pond.z); this.yard.add(this.koi.group); world.colliders.addCircle(pond.x, pond.z, R + 0.35);
      things.add({ at: new THREE.Vector3(pond.x, wy, pond.z), reach: 4.4, aim: 0.88, text: { en: 'Watch the koi', ja: '鯉を眺める' }, use: () => h.read({ en: 'The small pond', ja: '小さな池' }, '', X.POND) });
    }
    // clipped azaleas: a dome of many small leaves, in three sizes
    const leaf = new THREE.MeshStandardMaterial({ map: world.mats.leafTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85, color: 0x6f9a4a }), blobs: [number, number, number, number][] = [], c0 = pond ?? out;
    for (let i = 0; i < 7; i++) { const r = 0.42 + rnd() * 0.3, s = freeSpot(world, c0.x, c0.z, pond ? 2.5 : 2, 9, r, 0.6, taken); if (s) { taken.push({ ...s, r }); blobs.push([s.x, s.y, s.z, r]); world.colliders.addCircle(s.x, s.z, r * 0.8); } }
    if (blobs.length) {
      const per = 620, im = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.1), leaf, per * blobs.length), col = new THREE.Color(), e = new THREE.Euler(), qq = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
      blobs.forEach(([x, y, z, r], b) => { put(near, new THREE.MeshStandardMaterial({ color: 0x24361d, roughness: 1 }), new THREE.SphereGeometry(r * 0.93, 16, 10, 0, 6.2832, 0, 1.75).scale(1, 0.85, 1), x, y + r * 0.1, z); for (let i = 0; i < per; i++) { const t = Math.acos(1 - 1.15 * rnd()), a = rnd() * 6.283, d = r * (0.95 + rnd() * 0.08), nx = Math.sin(t) * Math.cos(a), ny = Math.cos(t), nz = Math.sin(t) * Math.sin(a); v.set(x + nx * d, y + r * 0.1 + ny * d * 0.85, z + nz * d); e.set(-Math.PI / 2 + t * Math.sin(a) + (rnd() - 0.5), rnd() * 6, t * Math.cos(a) + (rnd() - 0.5)); im.setMatrixAt(b * per + i, q.compose(v, qq.setFromEuler(e), one)); const f = 0.55 + 0.45 * ny + rnd() * 0.25; im.setColorAt(b * per + i, rnd() < 0.05 ? col.setRGB(1.6, 0.55, 0.85) : col.setRGB(f, f, f * 0.9)); } }); im.name = 'azaleas'; im.receiveShadow = true; this.yard.add(im);
    }
    // the letter box on its post; the little flag stands up while there is a letter for this era
    const L = freeSpot(world, out.x, out.z, 1.6, 7, 0.3, 0.3, taken); if (L) {
      this.at.box = L; const yaw = Math.atan2(out.x - L.x, out.z - L.z), G = (g: THREE.BufferGeometry, y: number, z = 0, x = 0): THREE.BufferGeometry => (g.index ? g.toNonIndexed() : g).translate(x, y, z).rotateY(yaw).translate(L.x, L.y, L.z);
      put(near, m.wood, G(box(0.09, 1.1, 0.09), 0.5), 0, 0, 0); put(near, m.verm, G(box(0.34, 0.26, 0.42), 1.16), 0, 0, 0); put(near, m.verm, G(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), 1.29), 0, 0, 0); put(near, m.black, G(box(0.22, 0.025, 0.012), 1.22, 0.212), 0, 0, 0);
      const f = new THREE.Mesh(mergeGeometries([box(0.012, 0.2, 0.02).translate(0, 0.1, 0), box(0.012, 0.07, 0.1).translate(0, 0.17, 0.05)])!, new THREE.MeshStandardMaterial({ color: 0xf2c14a, roughness: 0.6 })); this.flag.add(f); this.flag.position.set(L.x + Math.cos(yaw) * 0.18, L.y + 1.2, L.z - Math.sin(yaw) * 0.18); this.flag.rotation.order = 'YXZ'; this.flag.rotation.y = yaw; this.yard.add(this.flag); world.colliders.addCircle(L.x, L.z, 0.2);
      things.add({ at: new THREE.Vector3(L.x, L.y + 1.2, L.z), reach: 2.8, aim: 0.92, text: () => (this.unread ? { en: 'Open the letter box', ja: '郵便受けを開ける' } : { en: 'Read the letter again', ja: '手紙をもう一度読む' }), use: () => { h.paper(); h.read(X.LETTER_FROM, '', X.LETTERS[this.era]); save(LETTERS, load(LETTERS, 0) | (1 << this.era)); } });
    }
    for (const [from, to] of [[parts, this.group], [near, this.yard]] as const) for (const [mat, list] of from) { const o = new THREE.Mesh(mergeGeometries(list.map((g) => { for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); return g; }))!, mat); o.castShadow = o.receiveShadow = true; to.add(o); list.forEach((g) => g.dispose()); }
    // ---- the lanterns that show the way after dusk: along the path towards the house, then over the stepping stones ----
    const P = world.path, n0 = P.nearest(out.x, out.z), at: THREE.Vector3[] = []; for (let d = -48; d <= 48; d += 8) { const s = n0.s + d; if (s < 3 || s > P.total - 3) continue; const f = world.frame(s, (Math.round(d / 8) % 2 ? 1 : -1) * 2.35); at.push(new THREE.Vector3(f.x, 0, f.z)); }
    const ln = Math.hypot(out.x - n0.px, out.z - n0.pz); for (let d = 3.5; d < ln - 1.5; d += 3.4) { const t = d / ln, sx = -(out.z - n0.pz) / ln, sz = (out.x - n0.px) / ln, s = Math.round(d / 3.4) % 2 ? 0.95 : -0.95; at.push(new THREE.Vector3(n0.px + (out.x - n0.px) * t + sx * s, 0, n0.pz + (out.z - n0.pz) * t + sz * s)); }
    const good = at.filter((p) => { p.y = world.groundAt(p.x, p.z); for (let e = 0; e < 4; e++) { world.colliders.setEra(e); if (world.colliders.hit(p.x, p.z, 0.25, p.y)) return false; } return true; }); world.colliders.setEra(Math.round(sharedUniforms.uEraA.value));
    if (good.length) {
      const tint = (g: THREE.BufferGeometry, l: number): THREE.BufferGeometry => { const n = g.index ? g.toNonIndexed() : g; n.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count).fill(l), 1)); return n; };
      const geo = mergeGeometries([tint(cyl(0.018, 0.022, 0.62, 7).translate(0, 0.31, 0), 0), tint(cyl(0.1, 0.1, 0.02, 12).translate(0, 0.6, 0), 0), tint(new THREE.LatheGeometry([[0.07, 0.61], [0.115, 0.68], [0.12, 0.76], [0.1, 0.85], [0.07, 0.89]].map(([r, y]) => new THREE.Vector2(r, y)), 14), 1), tint(cyl(0.075, 0.085, 0.025, 12).translate(0, 0.9, 0), 0), tint(new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2).translate(0, 0.07, 0), 2)])!;
      this.lamps = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: true, uniforms: this.lampU, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: 'attribute float aLit; varying float vL, vF; varying vec3 vP; uniform float uTime, uSteady; void main() { vL = aLit; vP = position; vec4 w = instanceMatrix * vec4(position, 1.0); float id = instanceMatrix[3].x * 3.7; vF = mix(0.9 + 0.1 * sin(uTime * 4.1 + id) * sin(uTime * 2.7 + id), 1.0, uSteady); gl_Position = projectionMatrix * viewMatrix * modelMatrix * w; }',
        fragmentShader: 'varying float vL, vF; varying vec3 vP; uniform float uAmt; void main() { if (vL > 1.5) { float d = 1.0 - length(vP.xz) / 1.7; if (d <= 0.0) discard; gl_FragColor = vec4(vec3(1.0, 0.5, 0.18) * d * d * 0.32 * uAmt * vF, 0.0); } else if (vL > 0.5) { float rib = 0.82 + 0.18 * cos(vP.y * 180.0); gl_FragColor = vec4(mix(vec3(0.42, 0.36, 0.28), vec3(2.6, 1.35, 0.5) * vF, uAmt) * rib, 1.0); } else gl_FragColor = vec4(vec3(0.05, 0.035, 0.025) * (1.0 + 2.0 * uAmt * smoothstep(0.3, 0.7, vP.y)), 1.0); }' }), good.length);
      good.forEach((p, i) => this.lamps!.setMatrixAt(i, q.makeRotationY(i * 1.7).setPosition(p.x, p.y - 0.03, p.z))); this.lamps.name = 'house-trail'; this.lamps.renderOrder = 2; this.lamps.visible = false; this.lamps.frustumCulled = false; this.group.add(this.lamps);
    }
    this.clear.push(...taken.map((t) => ({ x: t.x, z: t.z, r: t.r + 0.35 }))); if (this.at.box) this.clear.push({ x: this.at.box.x, z: this.at.box.z, r: 0.7 });
    const home = new THREE.Vector3(c0.x + 0.1, c0.y, c0.z), fs = freeSpot(world, home.x, home.z, 2.6, 9, 0.4, 0.7) ?? out; this.fox = new PetFox(new THREE.Vector3(fs.x, fs.y, fs.z), (x, z) => world.groundAt(x, z), (x, z) => world.colliders.hit(x, z, 0.16, world.groundAt(x, z))); this.yard.add(this.fox.mesh); let said = 0;
    things.add({ at: this.fox.at, reach: 2.9, aim: 0.72, text: { en: 'Stroke the little fox', ja: '小さな狐をなでる' }, use: () => { this.fox.pet(); h.sound('suzu'); h.read({ en: 'The little fox', ja: '小さな狐' }, '', X.FOX[said++ % X.FOX.length]); } });
    this.group.traverse((o) => o.layers.disable(1));
  }
  get unread(): boolean { return !(load(LETTERS, 0) & (1 << this.era)); }
  get guests(): Guest[] { return load<Guest[]>(GUESTS, []).filter((g) => typeof g?.name === 'string' && typeof g.day === 'string'); }
  private sign(): void {
    const last = this.guests.at(-1); this.ask.ask({ en: 'Your name in the guest book', ja: '芳名帳に書くお名前' }, { en: 'It stays only in this browser.', ja: 'このブラウザーにのみ残ります。' }, last?.name ?? this.h.name(), 24, (v) => {
      if (v) { const g = this.guests.filter((x) => x.name !== v); g.push({ name: v, day: new Date().toISOString().slice(0, 10) }); save(GUESTS, g.slice(-8)); this.h.paper(); this.write(); }
      const now = this.guests.at(-1); this.h.read(X.BOOK, '', now ? X.bookLine(now.name, now.day) : X.BOOK_FIRST);
    });
  }
  /** the open page: a paw print, then the names as they were written */
  private write(): void {
    const c = this.page; c.width = 512; c.height = 364; const g = c.getContext('2d')!; g.fillStyle = '#f3e9d2'; g.fillRect(0, 0, 512, 364); const sh = g.createLinearGradient(236, 0, 276, 0); sh.addColorStop(0, 'rgba(90,60,30,0)'); sh.addColorStop(0.5, 'rgba(90,60,30,.35)'); sh.addColorStop(1, 'rgba(90,60,30,0)'); g.fillStyle = sh; g.fillRect(230, 0, 52, 364); g.strokeStyle = 'rgba(120,80,40,.28)'; for (let y = 66; y < 350; y += 36) { g.beginPath(); g.moveTo(22, y); g.lineTo(236, y); g.moveTo(278, y); g.lineTo(490, y); g.stroke(); }
    g.fillStyle = '#5a3a26'; g.font = '600 24px ui-serif,Georgia,serif'; g.fillText('芳名帳', 24, 38); g.beginPath(); g.ellipse(62, 88, 9, 8, 0, 0, 7); for (const [x, y] of [[50, 74], [58, 69], [67, 69], [75, 75]]) { g.moveTo(x + 4, y); g.ellipse(x, y, 4, 5, 0, 0, 7); } g.fill(); g.fillStyle = '#1f2c4a'; g.font = 'italic 25px ui-serif,Georgia,serif';
    this.guests.forEach((q, i) => { const x = i < 6 ? 26 : 282, y = (i < 6 ? 132 + i * 36 : 60 + (i - 6) * 36); g.save(); g.translate(x, y); g.rotate(Math.sin(i * 5) * 0.012); g.fillText(q.name, 0, 0, 206); g.restore(); }); this.pageTex.needsUpdate = true;
  }
  /** `night` 0..1; `cam` the eye */
  update(dt: number, cam: THREE.Vector3, era: EraId, night: number, still: boolean): void {
    this.era = era; const o = this.at.pond ?? this.fox.at, d = Math.hypot(cam.x - o.x, cam.z - o.z); this.yard.visible = d < 95; this.lampU.uAmt.value = night; this.lampU.uSteady.value = still ? 1 : 0; if (this.lamps) this.lamps.visible = night > 0.02 && d < 170;
    if (!this.yard.visible) return; this.fox.update(dt, cam, still); if (d < 40) this.koi?.update(dt, d); const up = this.unread ? 0 : 1.45; this.flag.rotation.x += (up - this.flag.rotation.x) * Math.min(1, dt * 5);
    const f = this.h.found(), key = f.foxes[0] * 4 + (f.slip ? 2 : 0) + (f.wish ? 1 : 0); if (key !== this.seenAt) { this.seenAt = key; this.foxes.count = Math.min(12, f.foxes[0]); this.extras[0].visible = f.slip; this.extras[1].visible = f.wish; }
  }
}
