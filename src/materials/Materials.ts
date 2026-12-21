import * as THREE from 'three';
import type { AssetManager } from '../core/AssetManager';
import type { PBRSet } from './ProceduralPBR';
import { patchWeathering, type EraSet } from './Weathering';
import { patchSway } from './Flame';
import { buildVegTextures } from './VegTextures';
import gatesData from '../data/gates.json';
import kitsuneData from '../data/kitsune.json';

const lin = (hex: number) => new THREE.Color(hex);
const ratio = (hex: number, base: number): [number, number, number] => { const a = lin(hex), b = lin(base); return [a.r / b.r, a.g / b.g, a.b / b.b]; };
/** [Modern, Edo, Meiji, Reclaimed Future] surface parameters. */
type EP = [number[], number, number, number];
export const E = (m: EP, e: EP, j: EP, f: EP): EraSet =>
  [m, e, j, f].map(([t, r, mo, w]) => ({ tint: t as [number, number, number], rough: r as number, moss: mo as number, weather: w as number })) as EraSet;
const VERM_MODERN = 0xd94423;
/** Myōjin vermilion per era: Modern #D94423 r0.35, Edo mineral #A82E19 r0.68 + heavy moss, Meiji fresh lacquer, Future: faded, algae-streaked, mossy. */
export const ERA_VERM = E([ratio(VERM_MODERN, VERM_MODERN), 0.97, 0.5, -0.15], [ratio(0xa82e19, VERM_MODERN), 1.89, 2.6, 0.55], [ratio(0xe24a24, VERM_MODERN), 0.82, 0.4, -0.2], [ratio(0x8a3b2a, VERM_MODERN), 2.0, 3.2, 0.9]);
export const ERA_BLACK = E([[1, 1, 1], 1, 0.5, -0.1], [[1.2, 1.15, 1.1], 1.7, 1.8, 0.4], [[1, 1, 1], 0.8, 0.4, -0.2], [[1.2, 1.25, 1.2], 1.9, 3.0, 0.7]);
export const ERA_STONE = E([[1.1, 1.12, 1.14], 0.85, 0.55, -0.15], [[0.95, 0.87, 0.76], 1.12, 2.3, 0.45], [[1.02, 1.02, 1.0], 0.95, 0.95, 0.05], [[0.85, 0.95, 0.82], 1.2, 3.4, 0.8]);
export const ERA_WOOD = E([[1.05, 1.03, 1.0], 0.92, 0.6, -0.1], [[0.9, 0.84, 0.74], 1.08, 2.0, 0.5], [[1, 0.98, 0.95], 1, 1, 0.1], [[0.8, 0.82, 0.7], 1.15, 3.0, 0.9]);
export const ERA_ROOF = E([[1.05, 1.05, 1.05], 0.95, 0.6, -0.1], [[0.9, 0.85, 0.78], 1.05, 2.2, 0.5], [[1, 1, 1], 1, 1, 0.1], [[0.85, 0.9, 0.78], 1.1, 3.4, 0.8]);
export const ERA_TREE = E([[1, 1, 1], 1, 1, 0], [[1.08, 1.04, 0.82], 1, 1.8, 0.2], [[1.04, 1.02, 0.92], 1, 1.2, 0.1], [[0.95, 1.05, 0.85], 1, 2, 0.1]);
export const ERA_GROUND = E([[1, 1, 1], 1, 0.7, 0], [[1.12, 0.98, 0.78], 1.05, 1.9, 0.2], [[1.05, 1.0, 0.9], 1, 1.0, 0.05], [[0.95, 1.05, 0.85], 1, 2.5, 0.2]);

/** Shared material library. `*I` variants read per-instance aWeathering / aMossFactor attributes. */
export interface Mats {
  verm: THREE.MeshStandardMaterial; vermI: THREE.MeshStandardMaterial;
  /** separate gate parts (vertex-coloured vermilion / black / raw timber) */
  vermRuin: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial; blackI: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial; stoneI: THREE.MeshStandardMaterial; lanternStone: THREE.MeshStandardMaterial;
  /** kitsune: fine polished granite (eras 1-3), cracked/chipped copy (Reclaimed Future only), woven red bib */
  granite: THREE.MeshStandardMaterial; graniteRuin: THREE.MeshStandardMaterial; clothFox: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial; roof: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial; straw: THREE.MeshStandardMaterial;
  paper: THREE.MeshStandardMaterial; shide: THREE.MeshStandardMaterial; cloth: THREE.MeshStandardMaterial;
  trunk: THREE.MeshStandardMaterial; trunkFar: THREE.MeshStandardMaterial; foliage: THREE.MeshStandardMaterial; foliageFar: THREE.MeshStandardMaterial;
  fern: THREE.MeshStandardMaterial; shrub: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial; moss: THREE.MeshStandardMaterial;
  /** Reclaimed-Future overgrowth layer: same looks, but scaled in/out by the era timelapse (WX_GROW) */
  fernG: THREE.MeshStandardMaterial; grassG: THREE.MeshStandardMaterial; mossG: THREE.MeshStandardMaterial; vine: THREE.MeshStandardMaterial; flowerG: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial; basin: THREE.MeshStandardMaterial; leaf: THREE.MeshStandardMaterial;
  all: THREE.Material[]; leafTex: THREE.Texture;
}

interface Opt { map?: boolean; normal?: number; ao?: number; rough?: boolean }

function attach(m: THREE.MeshStandardMaterial, s: PBRSet, o: Opt): THREE.MeshStandardMaterial {
  if (o.map) m.map = s.map;
  if (o.rough !== false) m.roughnessMap = s.roughnessMap;
  m.normalMap = s.normalMap;
  const n = o.normal ?? 1;
  m.normalScale.set(n, n);
  m.aoMap = s.aoMap;
  m.aoMapIntensity = o.ao ?? 0.8;
  return m;
}

export async function createMaterials(assets: AssetManager): Promise<Mats> {
  const [granite, bark, hiwada, forest] = await Promise.all([
    assets.getTextureSet('granite'), assets.getTextureSet('bark'),
    assets.getTextureSet('hiwada'), assets.getTextureSet('forest'),
  ]);
  const all: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => { all.push(m); return m; };

  const mk = (p: THREE.MeshPhysicalMaterialParameters, set: PBRSet | null, o: Opt, wx: Parameters<typeof patchWeathering>[1] | null) => {
    const m = reg(new THREE.MeshPhysicalMaterial(p));
    if (set) attach(m, set, o);
    if (wx) patchWeathering(m, wx);
    return m;
  };
  // Myōjin vermilion (#D94423, roughness ~0.35 via roughnessMap modulation of 0.4)
  const vermP = { color: 0xea5420, roughness: 0.4, metalness: 0 };                  // a little more orange than #D94423: the benchmark gates glow vermilion-orange
  const blackP = { color: 0x0e0c0b, roughness: 0.3, metalness: 0 };
  const wxT = { worldUV: 1 / 1.5, contact: true } as const;
  void ERA_BLACK;

  const verm = mk(vermP, bark, { normal: 0.02, ao: 0.0 }, { ...wxT, instanced: false, moss: 0.12, weather: 0.25, era: ERA_VERM, peel: gatesData.surface.peel });
  const vermI = mk(vermP, bark, { normal: 0.02, ao: 0.0 }, { ...wxT, instanced: true, eraMask: true, build: true, era: ERA_VERM, peel: gatesData.surface.peel });
  const vermRuin = mk({ color: 0xffffff, roughness: 0.4, metalness: 0, vertexColors: true }, bark, { normal: 0.02, ao: 0.0 }, { ...wxT, instanced: true, eraMask: true, build: true, era: ERA_VERM, peel: gatesData.surface.peel });
  vermRuin.clearcoat = 0.3; vermRuin.clearcoatRoughness = 0.35;
  const black = mk(blackP, bark, { normal: 0.0, ao: 0.0 }, { ...wxT, instanced: false, moss: 0.05, weather: 0.1, era: ERA_BLACK });
  const blackI = mk(blackP, bark, { normal: 0.0, ao: 0.0 }, { ...wxT, instanced: true, eraMask: true, build: true, era: ERA_BLACK });
  const stone = mk({ roughness: 0.85 }, granite, { map: true, normal: 1 }, { worldUV: 0.5, instanced: false, moss: 0.35, weather: 0.35, contact: true, crack: 0.9, era: ERA_STONE });
  const stoneI = mk({ roughness: 0.85 }, granite, { map: true, normal: 1 }, { worldUV: 0.5, instanced: true, contact: true, crack: 0.9, era: ERA_STONE });
  // stone lanterns: same finish recipe as the torii — flat colour, bark roughness map only, normal ~off, no AO, light clearcoat
  const lanternStone = mk({ color: 0x9b9d99, roughness: 0.4, metalness: 0 }, bark, { normal: 0.02, ao: 0.0 }, { worldUV: 1 / 1.5, instanced: true, contact: true, topple: true, era: ERA_STONE });
  lanternStone.clearcoat = 0.3; lanternStone.clearcoatRoughness = 0.35;
  // ---- kitsune: very smooth polished granite; no texture normals, soft sheen, low micro-roughness ----
  const G = kitsuneData.granite, gP = { color: new THREE.Color(G.color), roughness: G.roughness, metalness: 0 };
  const graniteWx = { worldUV: 1 / 1.5, instanced: false, moss: 0.22, weather: 0.18, contact: true, era: ERA_STONE } as const;
  // ONE shared material for every era: the cracks / chipped tips fade in with the Reclaimed-Future blend inside the shader
  const granite_ = mk(gP, bark, { normal: G.normalScale, ao: 0.0 }, { ...graniteWx, moss: 0.22 * kitsuneData.ruin.mossBoost, weather: 0.35 });
  const graniteRuin = granite_;
  for (const gm of [granite_]) { gm.clearcoat = G.clearcoat; gm.clearcoatRoughness = G.clearcoatRoughness; gm.sheen = G.sheen; gm.sheenRoughness = 0.5; gm.sheenColor.set(0xdfe6ea); }
  patchRuinGranite(granite_);
  const wood = mk({ roughness: 0.9 }, bark, { map: true, normal: 0.8 }, { worldUV: 0.6, instanced: false, moss: 0.15, weather: 0.5, contact: true, era: ERA_WOOD });
  const roof = mk({ roughness: 1 }, hiwada, { map: true, normal: 0.5 }, { worldUV: 0.5, instanced: false, moss: 0.22, weather: 0.4, era: ERA_ROOF });
  verm.clearcoat = vermI.clearcoat = 0.3; verm.clearcoatRoughness = vermI.clearcoatRoughness = 0.35;
  black.clearcoat = blackI.clearcoat = 0.5; black.clearcoatRoughness = blackI.clearcoatRoughness = 0.25;
  roof.clearcoat = 0.12; roof.clearcoatRoughness = 0.55;
  const bronze = reg(new THREE.MeshStandardMaterial({ color: 0xb58a3c, metalness: 0.85, roughness: 0.38 }));
  const straw = mk({ color: 0xa88c52, roughness: 0.95 }, bark, { normal: 0.6, rough: false }, { worldUV: 2, instanced: false, moss: 0, weather: 0.3 });
  const paper = reg(new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9, side: THREE.DoubleSide }));
  const shide = reg(paper.clone()); patchSway(shide, 'ribbon');           // zigzag paper on the sacred ropes flutters in the wind
  const cloth = reg(new THREE.MeshStandardMaterial({ color: 0xbf2c1a, roughness: 0.95, side: THREE.DoubleSide }));
  // kitsune bib: red woven cloth, faded and mossy in the Reclaimed Future
  const fade = kitsuneData.ruin.bibFade;
  const clothFox = mk({ color: 0xc02a1a, roughness: 0.92, side: THREE.DoubleSide }, null, {}, { worldUV: 1, ownUV: true, instanced: false, moss: 0.3, weather: 0.1, era: E([[1, 1, 1], 1, 0.3, 0], [[0.95, 0.92, 0.9], 1, 0.4, 0.1], [[1, 1, 1], 1, 0.2, 0], [[fade[0], fade[1], fade[2]], 1.1, 2.2, 0.5]) });
  clothFox.normalMap = weaveNormal(); clothFox.normalScale.set(0.8, 0.8); clothFox.sheen = 0.5; clothFox.sheenRoughness = 0.8; clothFox.sheenColor.set(0xff8a70);
  const trunk = mk({ roughness: 1 }, bark, { map: true, normal: 1.4 }, { worldUV: 0.5, instanced: false, moss: 0.4, weather: 0.5, contact: true, wind: true, era: ERA_TREE });
  const trunkFar = mk({ roughness: 1 }, bark, { map: true, normal: 1.4 }, { worldUV: 0.5, instanced: false, moss: 0.4, weather: 0.5, contact: true, wind: true, farDim: true, era: ERA_TREE });
  const foliageFar = mk({ color: 0xffffff, roughness: 0.85, vertexColors: true, side: THREE.DoubleSide }, forest, { normal: 0.6, rough: false, ao: 0 }, { worldUV: 0.4, instanced: false, moss: 0, weather: 0.35, wind: true, flutter: true, needle: true, farDim: true, era: ERA_TREE });
  foliageFar.aoMap = null; foliageFar.map = null; foliageFar.envMapIntensity = 0.3; foliageFar.normalScale.set(0.25, 0.25);
  // ---- undergrowth: alpha-to-coverage cards (soft MSAA-resolved edges), back-lit by the low sun ----
  const vt = buildVegTextures();
  // cedar boughs: separate needle sprays (alpha-to-coverage), back-lit by the sun
  const foliage = mk({ color: 0xffffff, map: vt.cedar, roughness: 0.7, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: true, envMapIntensity: 0.5 }, null, {}, { worldUV: 1, ownUV: true, instanced: false, moss: 0, weather: 0.25, wind: true, flutter: true, sss: 1.7, era: ERA_TREE });
  foliage.sheen = 0.5; foliage.sheenRoughness = 0.6; foliage.sheenColor.set(0xa8c27a);
  const plant = (map: THREE.Texture, wx: Omit<Parameters<typeof patchWeathering>[1], 'instanced'>, rough = 0.62) => {
    const m = mk({ color: 0xffffff, map, roughness: rough, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true, envMapIntensity: 0.55 }, null, {}, { ownUV: true, moss: 0, weather: 0.05, era: ERA_TREE, ...wx, instanced: false });
    m.sheen = 0.6; m.sheenRoughness = 0.55; m.sheenColor.set(0xb6d58a);
    m.map = map;
    return m;
  };
  const fern = plant(vt.fern, { worldUV: 1, wind: true, windK: 0.5, sss: 1.5, fade: [38, 62] });
  const shrub = plant(vt.sprig, { worldUV: 1, wind: true, windK: 0.07, flutter: true, sss: 1.8, fade: [60, 92] });
  const grass = plant(vt.grass, { worldUV: 1, wind: true, windK: 0.9, sss: 1.2, fade: [30, 48] }, 0.7);
  const moss = mk({ color: 0xffffff, map: vt.moss, roughness: 0.96, vertexColors: true, alphaTest: 0.4, alphaToCoverage: true, envMapIntensity: 0.5 }, null, {}, { ownUV: true, instanced: false, moss: 0, weather: 0.05, sss: 0.35, era: ERA_GROUND, fade: [55, 85], worldUV: 1 });
  moss.sheen = 0.9; moss.sheenRoughness = 0.7; moss.sheenColor.set(0x9ccc70);
  const fernG = plant(vt.fern, { worldUV: 1, wind: true, windK: 0.6, sss: 1.5, grow: 'uniform', fade: [45, 70] });
  const grassG = plant(vt.grass, { worldUV: 1, wind: true, windK: 1.0, sss: 1.2, grow: 'uniform', fade: [34, 54] }, 0.7);
  const vine = plant(vt.sprig, { worldUV: 1, wind: true, windK: 0.05, flutter: true, sss: 1.6, grow: 'climb', fade: [50, 80] });
  const flowerG = plant(vt.flower, { worldUV: 1, wind: true, windK: 0.05, flutter: true, sss: 1.1, grow: 'climb', fade: [50, 80] }, 0.55);
  const mossG = mk({ color: 0xffffff, map: vt.moss, roughness: 0.96, vertexColors: true, alphaTest: 0.4, alphaToCoverage: true, envMapIntensity: 0.5 }, null, {}, { ownUV: true, instanced: false, moss: 0, weather: 0.05, sss: 0.35, era: ERA_GROUND, fade: [55, 85], worldUV: 1, grow: 'uniform' });
  mossG.sheen = 0.9; mossG.sheenRoughness = 0.7; mossG.sheenColor.set(0x9ccc70);
  const glow = reg(new THREE.MeshStandardMaterial({ color: 0x1a0e04, emissive: 0xffa24a, emissiveIntensity: 1.1, roughness: 0.6 }));
  const basin = reg(new THREE.MeshStandardMaterial({ color: 0x0a1614, roughness: 0.04, metalness: 0.0 }));
  const leaf = reg(new THREE.MeshStandardMaterial({ color: 0xffffff, map: vt.leaf, alphaTest: 0.45, alphaToCoverage: true, roughness: 0.9, side: THREE.DoubleSide }));
  return { verm, vermI, vermRuin, black, blackI, stone, stoneI, lanternStone, granite: granite_, graniteRuin, clothFox, wood, roof, bronze, straw, paper, shide, cloth, trunk, trunkFar, foliage, foliageFar, fern, shrub, grass, moss, fernG, grassG, mossG, vine, flowerG, glow, basin, leaf, all, leafTex: vt.leaf };
}

/** small tileable cloth-weave normal map (over/under threads) */
function weaveNormal(): THREE.CanvasTexture {
  const N = 64, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!, img = g.createImageData(N, N), cell = 8;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const over = ((x / cell | 0) + (y / cell | 0)) % 2 === 0, fx = (x % cell) / cell, fy = (y % cell) / cell;
    const nx = over ? 0 : Math.cos(fx * Math.PI) * 0.6, ny = over ? Math.cos(fy * Math.PI) * 0.6 : 0, nz = 1, l = Math.hypot(nx, ny, nz), i = (y * N + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16;
  return t;
}

/** Reclaimed-Future granite: cracks (3D voronoi edges), moss darkening in crevices and chipped ear/tail tips (discarded + carved edge). */
function patchRuinGranite(mat: THREE.MeshPhysicalMaterial): void {
  const R = kitsuneData.ruin, prev = mat.onBeforeCompile;
  mat.side = THREE.DoubleSide; // chipped tips show the inside
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vKop;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKop = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vKop;
vec3 kh3(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }
float kcrack(vec3 p){ vec3 i = floor(p), f = fract(p); float d1 = 9.0, d2 = 9.0; for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 g = vec3(float(x),float(y),float(z)); float d = length(g + kh3(i+g) - f); if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d; } return d2 - d1; }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{ // chipped tips: erase the very top of each ear and the end of the tail, with a ragged edge
  float rag = kcrack(vKop * 60.0);
  bool ear = vKop.y > ${R.chipHeightEar.toFixed(3)} - rag * 0.04 && abs(vKop.x) < 0.2 && vKop.z < 0.12;
  bool tailM = vKop.z > -0.02 && abs(vKop.x) > 0.28 && vKop.y > 0.62 - rag * 0.05;
  float kf = mix(step(2.5, uEraA), step(2.5, uEraB), wxBlend);
  if ((ear || tailM) && kf > 0.5) discard;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float c = kcrack(vKop * 11.0 * ${R.crackDensity.toFixed(2)}); float line = 1.0 - smoothstep(0.0, ${R.crackWidth.toFixed(3)}, c); float kf2 = mix(step(2.5, uEraA), step(2.5, uEraB), wxBlend); diffuseColor.rgb *= 1.0 - line * 0.75 * kf2; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.7, 0.85, 0.55), smoothstep(0.1, 0.5, c) * 0.25 * kf2); }`);
  };
  mat.customProgramCacheKey = () => 'granite-ruin';
}
