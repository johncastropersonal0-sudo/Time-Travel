import * as THREE from 'three';
import type { PBRSet } from './ProceduralPBR';
import { GATE_POSE_GLSL, GATE_PROGRESS_GLSL, gateBuildUniform } from './GateBuild';

/** 0 = Modern, 1 = Edo, 2 = Meiji, 3 = Reclaimed Future. Era bits in masks: 1, 2, 4, 8. */
export type EraId = 0 | 1 | 2 | 3;
export const ERA_BITS = [1, 2, 4, 8] as const;
export const ALL_ERAS = 15;

/** Uniforms shared by every patched material. */
export const sharedUniforms = {
  uWetness: { value: 0 },
  /** rain falling right now (rings in the puddles) and snow lying on the ground, 0..1 */
  uRain: { value: 0 }, uSnow: { value: 0 },
  /** the pooled lamp lights (world position, brightness) for their streaks in wet puddles, and their colour */
  uLamp: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uLampCol: { value: new THREE.Color(1, 0.6, 0.28) },
  /** share of the distance at which ferns, grass, moss and vines have faded out (quality tier) */
  uCover: { value: 1 },
  uCarpet: { value: 1 },       // 1 on the high tier: a carpet of small leaves over the ground, as in photo 01 of the reference set
  uPuddle: { value: 1 },       // 1 on the high tier: standing water on flat ground in rain; 0 elsewhere
  uTime: { value: 0 },
  uWind: { value: 0.6 },
  /** strength of the gusts that travel over grass, ferns and trees (0 with reduced motion) */
  uGust: { value: 1 },
  // --- Era timelapse: 0 = fully the `from` era, 1 = fully the `to` era (switches stagger per ~8 m cell) ---
  uEraMix: { value: 0 },
  /** where the timelapse started (player position) and the distance to the farthest world corner */
  uEraOrigin: { value: new THREE.Vector3() },
  uEraReach: { value: 1000 },
  uEraA: { value: 0 },
  uEraB: { value: 0 },
  // sun direction (towards the sun, view space) and colour, for leaf translucency
  uSunView: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 0.8, 0.55) },
  // Reclaimed Future light: drifting cloud shadows (large, slow) and canopy dapple (small, on upward surfaces); strengths set per frame from the era blend
  uCloud: { value: 0 },
  uDapple: { value: 0 },
  uCloudTex: { value: null as THREE.Texture | null },
  uDappleTex: { value: null as THREE.Texture | null },
  uLattice: { value: null as THREE.Texture | null },
  /** 1 with the sun high, falling toward ~0.3 as it sets: dims far-LOD trees (see WeatheringOpts.farDim) */
  uFarDim: { value: 1 },
  /** overgrowth amount per era (`decay` in the era packs, eased): drives how far grow-materials scale up in each era */
  uDecay: { value: new THREE.Vector4(0, 0.04, 0.01, 1) },
};
{
  const tl = new THREE.TextureLoader();
  const mask = (name: string): THREE.Texture => { const t = tl.load(`${import.meta.env.BASE_URL}textures/${name}.png`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  sharedUniforms.uCloudTex.value = mask('cloud_shadow_mask'); sharedUniforms.uDappleTex.value = mask('canopy_dapple_mask');
}

/**
 * 256 x 256 lattice of random values. `wxN` reads smoothed value noise from it with a single bilinear fetch; computing the same
 * noise from sin() hashes cost four sin() per call and up to ~50 per pixel, one of the largest items in the frame.
 */
{
  const N = 256, d = new Uint8Array(N * N * 2); let s = 0x2545f491;
  for (let i = 0; i < d.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = s >>> 24; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  sharedUniforms.uLattice.value = t;
}

/** vertex helpers for lanterns that tip over as the Reclaimed Future arrives: aTop = (axis.x, axis.z, angle, lift) per instance */
export const WX_TOPPLE_GLSL = `
attribute vec4 aTop;
float wxFut() {
  vec3 b = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float st = clamp(distance(b, uEraOrigin) / uEraReach, 0.0, 1.0) * 0.5;
  float l = smoothstep(st, st + 0.45, uEraMix);
  return mix(step(2.5, uEraA), step(2.5, uEraB), l);
}
vec3 wxRot(vec3 p, float k) {
  vec3 ax = normalize(vec3(aTop.x, 0.0001, aTop.y)); float a = aTop.z * k, c = cos(a), sn = sin(a);
  return p * c + cross(ax, p) * sn + ax * dot(ax, p) * (1.0 - c);
}`;
export const WX_TOPPLE_BEGIN = `{ float tk = wxFut(); transformed = wxRot(transformed, tk); transformed.y += aTop.w * sin(abs(aTop.z * tk)); }`;
export const WX_TOPPLE_NORMAL = `objectNormal = wxRot(objectNormal, wxFut());`;

export interface EraParams {
  /** multiplicative albedo tint (linear) */
  tint: [number, number, number];
  /** multiplier on roughnessFactor */
  rough: number;
  /** multiplier on moss coverage */
  moss: number;
  /** added to weathering darkening */
  weather: number;
}
export type EraSet = [EraParams, EraParams, EraParams, EraParams];

interface EraUniforms {
  uTintA: { value: THREE.Vector3 }; uTintB: { value: THREE.Vector3 };
  uParA: { value: THREE.Vector4 }; uParB: { value: THREE.Vector4 };
  uMask: { value: number };
}
const mkU = (mask = ALL_ERAS): EraUniforms => ({
  uTintA: { value: new THREE.Vector3(1, 1, 1) }, uTintB: { value: new THREE.Vector3(1, 1, 1) },
  uParA: { value: new THREE.Vector4(1, 1, 0, 0) }, uParB: { value: new THREE.Vector4(1, 1, 0, 0) },
  uMask: { value: mask },
});

/** Every patched material with per-era surface parameters; the EraTransitionManager drives these. */
export const eraRegistry: { u: EraUniforms; params: EraSet }[] = [];
const IDENT: EraParams = { tint: [1, 1, 1], rough: 1, moss: 1, weather: 0 };

export function setEraBlend(a: EraId, b: EraId): void {
  for (const e of eraRegistry) {
    const A = e.params[a], B = e.params[b];
    e.u.uTintA.value.set(...A.tint); e.u.uTintB.value.set(...B.tint);
    e.u.uParA.value.set(A.rough, A.moss, A.weather, 0); e.u.uParB.value.set(B.rough, B.moss, B.weather, 0);
  }
  sharedUniforms.uEraA.value = a; sharedUniforms.uEraB.value = b;
}

export interface WeatheringOpts {
  worldUV: number;
  /** ground only: a mosaic of small green, yellow and rust leaves over up-facing surfaces (high tier, within 45 m) */
  carpet?: boolean;
  instanced: boolean;
  moss?: number;
  weather?: number;
  contact?: boolean;
  wind?: boolean;
  /** wind amplitude coefficient (trees 0.0032, ground ferns ~0.25) */
  windK?: number;
  /** per-instance era presence mask attribute `aEraMask` */
  eraMask?: boolean;
  /** torii: instead of switching, a gate is built or taken down when its era comes or goes (GateBuild.ts); needs eraMask and the vertex attribute aPart */
  build?: boolean;
  /** material-wide era presence mask (bits 1/2/4) */
  mask?: number;
  /** per-era surface parameters */
  era?: EraSet;
  /** per-leaf flutter driven by the aLeaf (phase, tip) vertex attribute */
  flutter?: boolean;
  /** fine needle/leaf noise on albedo */
  needle?: boolean;
  /** keep the mesh's own UVs (alpha-card textures) instead of world-space triplanar UVs */
  ownUV?: boolean;
  /** subsurface-style back-light: sunlight glowing through leaves */
  sss?: number;
  /** far-LOD trees: outgoing light scaled by uFarDim, so distant trees darken with the low sun like the shaded forest around them (the sun shadow only covers ~38 m) */
  farDim?: boolean;
  /** shrink instances to nothing between these camera distances (metres) — cheap far-LOD for ground cover */
  fade?: [number, number];
  /** overgrowth layer: scale from the instance origin by the local "future" weight (0 outside the Reclaimed Future era). 'climb' grows upward faster than outward (vines). */
  grow?: 'uniform' | 'climb';
  /** Reclaimed Future: vermilion paint fades and peels off in flakes, showing grey timber (0..1) */
  peel?: number;
  /** Reclaimed Future: cracked paving (voronoi crack lines, dark in the cracks with moss/grass creeping in), 0..1 coverage */
  crack?: number;
  /** per-instance attribute aTop tips the object over (stone lanterns) as the Reclaimed Future arrives */
  topple?: boolean;
}

const WAVE_UNIFORMS = `
uniform float uEraMix; uniform vec3 uEraOrigin; uniform float uEraReach;
uniform float uEraA; uniform float uEraB;
float wxBit(float m, float i) { return mod(floor(m / exp2(i) + 0.01), 2.0); }
float wxBlend;`;

/**
 * Time-space blend: each fragment switches era at a moment set by its distance from where the timelapse began
 * (near gates, lamps and paths first, the far valley last), with a small per-8 m-cell jitter so the front is
 * not a clean ring. blend is exactly 0 at uEraMix = 0 and exactly 1 at uEraMix = 1 (start <= 0.53, span 0.45).
 */
const WAVE_MAIN = (wp: string) => `
  wxBlend = 0.0;
  if (uEraMix > 0.0) {                       // only while a timelapse is running
  float wxNorm = clamp(distance(${wp}, uEraOrigin) / uEraReach, 0.0, 1.0);
  vec3 wxCell = floor(${wp} / 8.0);
  float wxJit = (fract(sin(dot(wxCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453) - 0.5) * 0.06;
  float wxStart = max(wxNorm * 0.5 + wxJit, 0.0);
  wxBlend = smoothstep(wxStart, wxStart + 0.45, uEraMix);
  }`;

/**
 * Patches a MeshStandardMaterial: world-space UVs, moss on upward world normals (y > 0.5), weathering,
 * wetness, contact darkening, wind sway, and the era wavefront (per-fragment world-space blend + discard + rim).
 */
export function patchWeathering(mat: THREE.MeshStandardMaterial, o: WeatheringOpts): void {
  const defines: Record<string, string | number> = { WX_UVSCALE: o.worldUV.toFixed(5), WX_WINDK: (o.windK ?? 0.0032).toFixed(5) };
  if (o.instanced) defines.WX_INSTANCED = 1;
  else { defines.WX_MOSS = (o.moss ?? 0.5).toFixed(3); defines.WX_WEATHER = (o.weather ?? 0.25).toFixed(3); }
  if (o.contact) defines.WX_CONTACT = 1;
  if (o.wind) defines.WX_WIND = 1;
  if (o.eraMask) defines.WX_ERAMASK = 1;
  if (o.build) defines.WX_BUILD = 1;
  if (o.needle) defines.WX_NEEDLE = 1;
  if (o.flutter) defines.WX_FLUTTER = 1;
  if (o.ownUV) defines.WX_OWNUV = 1;
  if (o.grow) defines[o.grow === 'climb' ? 'WX_GROW_CLIMB' : 'WX_GROW'] = 1;
  if (o.fade) { defines.WX_FADE0 = o.fade[0].toFixed(1); defines.WX_FADE1 = o.fade[1].toFixed(1); }
  if (o.peel) defines.WX_PEEL = o.peel.toFixed(3);
  if (o.sss) defines.WX_SSS = o.sss.toFixed(3);
  if (o.crack) defines.WX_CRACK = o.crack.toFixed(3);
  if (o.topple) defines.WX_TOPPLE = 1;
  if (o.carpet) defines.WX_CARPET = 1;
  if (o.farDim) defines.WX_FARDIM = 1;
  mat.defines = { ...(mat.defines ?? {}), ...defines };
  const u = mkU(o.mask ?? ALL_ERAS);
  eraRegistry.push({ u, params: o.era ?? [IDENT, IDENT, IDENT, IDENT] });
  mat.userData.eraU = u; mat.userData.worldUV = !o.ownUV;
  mat.customProgramCacheKey = () => `wx|${o.instanced}|${o.worldUV}|${o.moss}|${o.weather}|${!!o.contact}|${!!o.wind}|${o.windK}|${!!o.eraMask}|${!!o.needle}|${!!o.flutter}|${!!o.ownUV}|${!!o.carpet}|${o.sss ?? 0}|${o.fade?.join(',') ?? ''}|${o.grow ?? ''}|${o.peel ?? 0}|${o.crack ?? 0}|${!!o.topple}|${!!o.farDim}|${!!o.build}|cl5`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uWetness: sharedUniforms.uWetness, uRain: sharedUniforms.uRain, uSnow: sharedUniforms.uSnow, uLamp: sharedUniforms.uLamp, uLampCol: sharedUniforms.uLampCol, uPuddle: sharedUniforms.uPuddle, uCarpet: sharedUniforms.uCarpet, uCover: sharedUniforms.uCover, uTime: sharedUniforms.uTime, uWind: sharedUniforms.uWind, uGust: sharedUniforms.uGust,
      uEraMix: sharedUniforms.uEraMix, uEraOrigin: sharedUniforms.uEraOrigin, uEraReach: sharedUniforms.uEraReach, uEraA: sharedUniforms.uEraA, uEraB: sharedUniforms.uEraB,
      uLattice: sharedUniforms.uLattice, uSunView: sharedUniforms.uSunView, uSunColor: sharedUniforms.uSunColor, uCloud: sharedUniforms.uCloud, uDapple: sharedUniforms.uDapple, uCloudTex: sharedUniforms.uCloudTex, uDappleTex: sharedUniforms.uDappleTex, uDecay: sharedUniforms.uDecay, uFarDim: sharedUniforms.uFarDim, uGateBuild: gateBuildUniform, ...u,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
vec3 vWN; vec3 vWP;
#ifdef WX_INSTANCED
varying vec2 vWear;                    // per-instance moss, weathering
#endif
#ifdef WX_CONTACT
varying float vH;
#endif
#ifndef WX_OWNUV
varying vec2 vWxUv;
#endif
#ifdef WX_PEEL
varying vec3 vLP;
#endif
uniform float uTime;
uniform float uWind; uniform float uCover; uniform float uGust;
float wxGust(vec2 p) { // broad fronts that walk over the mountain: 0 between two gusts, 1 in the middle of one
  float a = dot(p, vec2(0.094, 0.056)) - uTime * 1.05, b = dot(p, vec2(-0.031, 0.067)) - uTime * 0.43, f = 0.5 + 0.5 * sin(a + 1.4 * sin(b)); return f * f * f * uGust;
}
uniform vec4 uDecay;
uniform float uEraMix; uniform vec3 uEraOrigin; uniform float uEraReach; uniform float uEraA; uniform float uEraB;
#ifdef WX_TOPPLE
${WX_TOPPLE_GLSL}
#endif
#ifdef WX_INSTANCED
attribute float aWeathering;
attribute float aMossFactor;
#endif
#ifdef WX_ERAMASK
attribute float aEraMask;
varying float vEraMask;                // with WX_BUILD: how far the gate is built
#endif
#ifdef WX_BUILD
${GATE_PROGRESS_GLSL}${GATE_POSE_GLSL}
#endif
#ifdef WX_FLUTTER
attribute vec2 aLeaf;
#endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
#ifdef WX_TOPPLE
${WX_TOPPLE_NORMAL}
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef WX_CONTACT
vH = transformed.y;
#endif
#ifdef WX_BUILD
float gbP = gbProgress(aWeathering);
gbPose(gbP, transformed);
#endif
#ifdef WX_TOPPLE
${WX_TOPPLE_BEGIN}
#endif
#ifdef WX_PEEL
vLP = transformed;
#ifdef WX_INSTANCED
vLP += vec3(aWeathering * 37.0, aWeathering * 11.0, aWeathering * 53.0);
#endif
#endif
#if defined(WX_GROW) || defined(WX_GROW_CLIMB)
{
  #ifdef USE_INSTANCING
  vec3 wxGB = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #else
  vec3 wxGB = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #endif
  float wxGs = max(clamp(distance(wxGB, uEraOrigin) / uEraReach, 0.0, 1.0) * 0.5, 0.0);
  float wxGl = smoothstep(wxGs, wxGs + 0.45, uEraMix);
  float wxG = mix(smoothstep(0.0, 1.0, uDecay[int(uEraA)]), smoothstep(0.0, 1.0, uDecay[int(uEraB)]), wxGl);   // overgrowth 0 -> 1 as this spot enters the Reclaimed Future (decay in the era packs)
  #ifdef WX_GROW_CLIMB
  transformed *= vec3(sqrt(wxG), wxG, sqrt(wxG));
  #else
  transformed *= wxG;
  #endif
}
#endif
#ifdef WX_FADE0
{
  #ifdef USE_INSTANCING
  vec3 wxFB = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #else
  vec3 wxFB = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #endif
  transformed *= 1.0 - smoothstep(WX_FADE0 * uCover, WX_FADE1 * uCover, distance(wxFB, cameraPosition));
}
#endif
#ifdef WX_WIND
{
  float wxh = max(transformed.y, 0.0);
  #ifdef USE_INSTANCING
  vec3 wxB = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #else
  vec3 wxB = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #endif
  float ph = uTime * 1.35 + wxB.x * 0.31 + wxB.z * 0.23;
  float wxGu = wxGust(wxB.xz), amp = uWind * wxh * wxh * WX_WINDK * (0.8 + 1.1 * wxGu);
  transformed.x += sin(ph + wxh * 0.12) * amp * (1.0 + 0.5 * sin(uTime * 0.37 + wxB.x));
  transformed.z += cos(ph * 0.83 + wxh * 0.09) * amp * 0.6;
  #if defined(WX_FADE0) && defined(USE_INSTANCING)
  { vec3 wxD = normalize((vec4(0.86, 0.0, 0.5, 0.0) * instanceMatrix).xyz); float wxLe = wxGu * uWind * 0.32 * wxh * min(1.0, wxh * 2.0); transformed.xz += wxD.xz * wxLe; transformed.y -= wxLe * 0.3; }   // the whole meadow bows the same way
  #endif
  #ifdef WX_FLUTTER
  {
    float tt = uTime * 2.2 + aLeaf.x * 6.2831 + wxB.x * 0.21 + wxB.z * 0.17;
    float gust = 0.6 + 0.4 * sin(uTime * 0.31 + wxB.x * 0.05) + 0.7 * wxGu;
    transformed += aLeaf.y * uWind * gust * vec3(sin(tt) * 0.26, cos(tt * 1.37) * 0.14, cos(tt * 0.91) * 0.26);
  }
  #endif
}
#endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
mat4 wxM = modelMatrix;
#ifdef USE_INSTANCING
wxM = modelMatrix * instanceMatrix;
#endif
vWN = normalize(mat3(wxM) * objectNormal);
vWP = (wxM * vec4(transformed, 1.0)).xyz;
#ifdef WX_BUILD
vEraMask = gbP;
#elif defined(WX_ERAMASK)
vEraMask = aEraMask;
#endif
#ifdef WX_INSTANCED
vWear = vec2(aMossFactor, aWeathering);
#endif
#ifndef WX_OWNUV
vWxUv = (abs(vWN.y) > 0.7 ? vWP.xz : (abs(vWN.x) > 0.7 ? vWP.zy : vWP.xy)) * WX_UVSCALE;
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
vec3 vWN; vec3 vWP;                    // rebuilt from the view-space position and normal in main(): every value passed per vertex costs memory bandwidth on all ~2M vertices
#ifdef WX_INSTANCED
varying vec2 vWear;
#define vMoss vWear.x
#define vWeather vWear.y
#else
#define vMoss WX_MOSS
#define vWeather WX_WEATHER
#endif
#ifdef WX_CONTACT
varying float vH;
#endif
#ifndef WX_OWNUV
varying vec2 vWxUv;
#define vMapUv vWxUv
#define vNormalMapUv vWxUv
#define vRoughnessMapUv vWxUv
#define vAoMapUv vWxUv
#endif
#ifdef WX_PEEL
varying vec3 vLP;
#endif
uniform float uWetness; uniform float uRain; uniform float uSnow; uniform vec4 uLamp[4]; uniform vec3 uLampCol; uniform float uPuddle; uniform float uCarpet; uniform float uTime;
uniform float uCloud; uniform float uDapple; uniform sampler2D uCloudTex; uniform sampler2D uDappleTex; uniform float uFarDim;
uniform vec3 uSunView; uniform vec3 uSunColor;
uniform vec3 uTintA; uniform vec3 uTintB; uniform vec4 uParA; uniform vec4 uParB; uniform float uMask;
#ifdef WX_ERAMASK
varying float vEraMask;
#endif
${WAVE_UNIFORMS}
float wxMoss; float wxPm = 0.0;           // wxPm: how much of this pixel is standing water
vec2 wxRings(vec2 p) {                    // rings of raindrops: one drop per cell and beat, two layers
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 2.6 : 4.1) + float(k) * 7.7, id = floor(q); float h = fract(sin(dot(id, vec2(127.1, 311.7)) + float(k)) * 43758.5453);
    float t = fract(uTime * 0.9 + h); vec2 d = fract(q) - 0.5 - 0.22 * vec2(sin(h * 40.0), cos(h * 31.0)); float r = length(d);
    sum += d / max(r, 0.01) * sin((r - t * 0.5) * 60.0) * smoothstep(0.09, 0.0, abs(r - t * 0.5)) * (1.0 - t);
  }
  return sum;
}
uniform sampler2D uLattice;
float wxN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uLattice, (i + f + 0.5) / 256.0, 0.0).r;
}`)
      .replace('void main() {', `void main() {
  vWP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  vWN = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);${WAVE_MAIN('vWP')}
  #ifndef WX_BUILD
  #ifdef WX_ERAMASK
  float wxMask = vEraMask;
  #else
  float wxMask = uMask;
  #endif
  if (mix(wxBit(wxMask, uEraA), wxBit(wxMask, uEraB), wxBlend) < 0.5) discard;
  #endif
  vec4 wxPar = mix(uParA, uParB, wxBlend);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
float wxNoise = wxN(vWP.xz * 2.3) * 0.65 + wxN(vWP.xz * 9.0) * 0.35;
wxMoss = clamp(vMoss * wxPar.y * smoothstep(0.5, 0.9, vWN.y) * (0.35 + 1.1 * wxNoise), 0.0, 1.0);
#ifdef WX_CONTACT
float wxCg = 1.0 - smoothstep(0.0, 0.4, vH);
wxMoss = clamp(wxMoss + wxCg * 0.55 * wxNoise, 0.0, 1.0);
diffuseColor.rgb *= 1.0 - 0.5 * wxCg;
#endif
#ifdef WX_NEEDLE
diffuseColor.rgb *= 0.55 + 0.9 * wxN(vWP.xz * 5.0 + vWP.y * 4.0) * wxN(vWP.xy * 11.0 + vWP.z * 3.0);
#endif
diffuseColor.rgb *= mix(uTintA, uTintB, wxBlend);
#ifdef WX_PEEL
float wxPeel = 0.0;
{ // flakes are in part space so they stay glued on while a gate falls
  float f3 = mix(step(2.5, uEraA), step(2.5, uEraB), wxBlend);
  if (f3 > 0.0 && diffuseColor.r > 0.08) {
    vec2 pq = vec2(vLP.x + vLP.z, vLP.y);
    float n = wxN(pq * vec2(5.0, 1.7)) * 0.55 + wxN(pq * vec2(17.0, 5.0)) * 0.3 + wxN(pq * vec2(43.0, 21.0)) * 0.15;
    float th = 1.0 - WX_PEEL * (0.75 + 0.5 * wxN(vLP.yx * 0.45));
    wxPeel = smoothstep(th, th + 0.035, n) * f3;
    float rim = (smoothstep(th - 0.05, th, n) - smoothstep(th, th + 0.035, n)) * f3;
    float grain = 0.7 + 0.5 * wxN(vec2(pq.x * 46.0, pq.y * 2.2));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(dot(diffuseColor.rgb, vec3(0.5))), vec3(0.42, 0.2, 0.14), 0.6), 0.3 * f3 * wxN(pq * 1.3));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.02, rim);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.135, 0.1) * grain, wxPeel);
  }
}
#endif
diffuseColor.rgb *= 1.0 - clamp(0.3 * (vWeather + wxPar.z), 0.0, 0.6) * wxN(vWP.xz * 1.7 + vWP.y);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.24, 0.04) * (0.65 + 0.75 * wxNoise), wxMoss);
diffuseColor.rgb *= mix(1.0, 0.62, uWetness);
#ifdef WX_CARPET
if (uCarpet > 0.0) { // leaf carpet: nearest-of-nine feature points make oval leaves of random size and colour with dark gaps between them
  float cpD = length(vViewPosition);
  float cpFade = smoothstep(60.0, 22.0, cpD);
  if (cpFade > 0.0) {
    vec2 cpP = vWP.xz * 4.6, cpI = floor(cpP), cpF = fract(cpP);
    float cpBest = 9.0, cpId = 0.0; vec2 cpV = vec2(0.0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j)), h2 = fract(sin(vec2(dot(cpI + g, vec2(127.1, 311.7)), dot(cpI + g, vec2(269.5, 183.3)))) * 43758.5453);
      vec2 d = g + h2 - cpF; float dd = dot(d * vec2(1.0, 1.55), d * vec2(1.0, 1.55));
      if (dd < cpBest) { cpBest = dd; cpId = fract(h2.x * 7.31 + h2.y * 3.17); cpV = d; }
    }
    float leaf = smoothstep(0.44, 0.24, sqrt(cpBest));
    vec3 lc = cpId < 0.45 ? vec3(0.10, 0.27, 0.05) : cpId < 0.8 ? vec3(0.17, 0.34, 0.06) : cpId < 0.95 ? vec3(0.30, 0.38, 0.07) : vec3(0.36, 0.17, 0.06);
    lc *= 0.75 + 0.5 * fract(cpId * 17.0 + cpV.x);
    float cpFlat = smoothstep(0.88, 0.97, abs(normalize(cross(dFdx(vWP), dFdy(vWP))).y));
    float cpK = cpFade * cpFlat * uCarpet;
    diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.45, cpK), lc, leaf * 0.85 * cpK);
  }
}
#endif
float wxSn = 0.0;
if (uSnow > 0.0) { // snow settles on whatever looks up, first in patches
  wxSn = smoothstep(0.35, 0.75, vWN.y + (wxNoise - 0.5) * 0.5) * smoothstep(0.0, 0.35, uSnow - 0.55 * wxN(vWP.xz * 0.9 + 3.7));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.85, 0.93) * (0.9 + 0.1 * wxNoise), wxSn * 0.93);
}
#ifdef WX_CRACK
{ // Reclaimed Future paving: patchy voronoi cracks, dark in the crack and green where plants have crept in
  float cf = mix(step(2.5, uEraA), step(2.5, uEraB), wxBlend) * smoothstep(0.55, 0.9, vWN.y) * WX_CRACK;
  if (cf > 0.0) {
    vec2 cp = vWP.xz * 1.1 + vec2(vWP.y * 0.7, 0.0), ip = floor(cp), fp = fract(cp); float d1 = 9.0, d2 = 9.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec2 o = texelFetch(uLattice, ivec2(ip + g) & 255, 0).rg; float d = length(g + o - fp); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    float ed = d2 - d1, pch = smoothstep(0.32, 0.62, wxN(vWP.xz * 0.45));
    float line = (1.0 - smoothstep(0.0, 0.05 + 0.04 * pch, ed)) * mix(0.35, 1.0, pch);
    float green = (1.0 - smoothstep(0.02, 0.2, ed)) * smoothstep(0.4, 0.75, wxNoise) * pch;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.23, 0.045) * (0.6 + 0.8 * wxNoise), green * cf * 0.65);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.18, line * cf);
  }
}
#endif
if (uCloud + uDapple > 0.0) { // Reclaimed Future light: slow cloud shadows over the whole mountain and a dappled canopy pattern on upward surfaces
  float cl = texture2D(uCloudTex, vWP.xz * 0.0045 + vec2(uTime * 0.012, uTime * 0.005)).r;
  float dp = uDapple > 0.0 ? texture2D(uDappleTex, vWP.xz * 0.11 + vec2(uTime * 0.02, -uTime * 0.015)).r : 1.0;
  diffuseColor.rgb *= 1.0 - uCloud * 0.42 * (1.0 - cl) - uDapple * 0.34 * (1.0 - dp) * smoothstep(0.35, 0.8, vWN.y);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
#ifdef WX_BUILD
if (vEraMask < 0.999) { // bare timber until the lacquer has been brushed on
  float gn = wxN(vec2(vWP.x + vWP.z, vWP.y) * vec2(2.1, 1.3)) * 0.7 + wxN(vec2(vWP.x - vWP.z, vWP.y) * vec2(19.0, 3.0)) * 0.3;
  float gl = smoothstep(gn - 0.08, gn + 0.08, smoothstep(0.7, 1.0, vEraMask) * 1.2 - 0.1);
  diffuseColor.rgb = mix(vec3(0.46, 0.3, 0.17) * (0.75 + 0.4 * wxN(vec2(vWP.x + vWP.z, vWP.y * 0.12) * 23.0)), diffuseColor.rgb, gl);
}
#endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor *= wxPar.x;
roughnessFactor = mix(roughnessFactor, 0.92, wxMoss);
roughnessFactor = mix(clamp(mix(roughnessFactor, roughnessFactor * 0.5, uWetness), 0.04, 1.0), 0.85, wxSn);
{ // puddles: flat ground only, mirror-smooth and darker, so the sky and the sun glint in them
  float wxPd = uPuddle * smoothstep(0.55, 0.85, uWetness);
  if (wxPd > 0.0) {
    float wxFlat = smoothstep(0.93, 0.985, abs(normalize(cross(dFdx(vWP), dFdy(vWP))).y));
    wxPm = smoothstep(0.5, 0.6, wxN(vWP.xz * 0.55) * 0.6 + wxN(vWP.xz * 1.9) * 0.4) * wxFlat * wxPd * (1.0 - wxMoss) * (1.0 - wxSn);
    roughnessFactor = mix(roughnessFactor, 0.03, wxPm);
    diffuseColor.rgb *= 1.0 - 0.4 * wxPm;
  }
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec2 wxRip = vec2(0.0);
if (wxPm > 0.01) { // standing water is level; rain rings and a little wind move it
  if (uRain > 0.02 && vViewPosition.z < 22.0) wxRip = wxRings(vWP.xz) * uRain * 0.22;
  wxRip += (vec2(wxN(vWP.xz * 3.0 + uTime * 0.5), wxN(vWP.zx * 3.0 - uTime * 0.4)) - 0.5) * 0.03;
  normal = normalize(mix(normal, normalize((viewMatrix * vec4(wxRip.x, 1.0, wxRip.y, 0.0)).xyz), wxPm));
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (wxPm > 0.01 && uLamp[0].w > 0.0) { // the lamps next to the player stand in the puddles as long shaky streaks
  vec3 wxR = reflect(normalize(vWP - cameraPosition), normalize(vec3(wxRip.x * 0.3, 1.0, wxRip.y * 0.3)));
  for (int i = 0; i < 4; i++) {
    vec3 wxL = uLamp[i].xyz - vWP; float dl = length(wxL); wxL /= dl;
    vec2 a = normalize(wxR.xz + 1e-4), b = normalize(wxL.xz + 1e-4); float side = 1.0 - dot(a, b), up = wxR.y - wxL.y;
    totalEmissiveRadiance += uLampCol * uLamp[i].w * wxPm * exp(-side * 260.0 - up * up * 11.0) * smoothstep(16.0, 3.0, dl);
  }
}
#ifdef WX_SSS
{
  vec3 wxV = normalize(vViewPosition);
  float wxS = pow(clamp(dot(-wxV, uSunView), 0.0, 1.0), 2.5);
  float wxE = 0.35 + 0.65 * pow(1.0 - abs(dot(normalize(vNormal), wxV)), 1.2); // thin-edge transmission
  totalEmissiveRadiance += diffuseColor.rgb * uSunColor * wxS * wxE * WX_SSS;
}
#endif
`)
      .replace('#include <opaque_fragment>', `#ifdef WX_FARDIM
  outgoingLight *= uFarDim;
#endif
#include <opaque_fragment>`);
    if (!o.ownUV) {
      shader.vertexShader = shader.vertexShader.replace('#include <uv_pars_vertex>', '').replace('#include <uv_vertex>', '');
      shader.fragmentShader = shader.fragmentShader.replace('#include <uv_pars_fragment>', '');
    }
  };
  mat.needsUpdate = true;
}

/**
 * Light-weight wave patch for any built-in material (props, skyline): world-space blend, era presence
 * discard (material mask, or per-instance `aEraMask` when mask === 'attr') and the luminous rim.
 */
export function patchEraOnly(mat: THREE.Material, mask: number | 'attr'): void {
  const u = { uMask: { value: mask === 'attr' ? ALL_ERAS : mask } };
  const attr = mask === 'attr', lit = (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial || (mat as unknown as THREE.MeshLambertMaterial).isMeshLambertMaterial;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + `|era${attr}`;
  mat.onBeforeCompile = (shader, r) => {
    prev?.call(mat, shader, r);
    Object.assign(shader.uniforms, {
      uEraMix: sharedUniforms.uEraMix, uEraOrigin: sharedUniforms.uEraOrigin, uEraReach: sharedUniforms.uEraReach, uEraA: sharedUniforms.uEraA, uEraB: sharedUniforms.uEraB, ...u,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
${lit ? '' : 'varying vec3 vEWP;'}
${attr ? 'attribute float aEraMask; varying float vEMask;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  ${lit ? '' : `mat4 ewM = modelMatrix;
  #ifdef USE_INSTANCING
  ewM = modelMatrix * instanceMatrix;
  #endif
  vEWP = (ewM * vec4(transformed, 1.0)).xyz;`}
  ${attr ? 'vEMask = aEraMask;' : ''}
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
${lit ? 'vec3 vEWP;' : 'varying vec3 vEWP;'}
uniform float uMask;
${attr ? 'varying float vEMask;' : ''}
${WAVE_UNIFORMS}`)
      .replace('void main() {', `void main() {${lit ? '\n  vEWP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;' : ''}${WAVE_MAIN('vEWP')}
  if (mix(wxBit(${attr ? 'vEMask' : 'uMask'}, uEraA), wxBit(${attr ? 'vEMask' : 'uMask'}, uEraB), wxBlend) < 0.5) discard;`)
;
  };
  mat.needsUpdate = true;
}

/** Vertex-only patch for flat things that belong to a torii (donor inscription, contact shadow): they grow in between two moments of its building. */
export function patchGatePresence(mat: THREE.Material, from: number, to: number, seed = 'aWeathering'): void {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + `|gate${from}${to}${seed}`;
  mat.onBeforeCompile = (shader, r) => {
    prev?.call(mat, shader, r);
    Object.assign(shader.uniforms, { uEraMix: sharedUniforms.uEraMix, uEraOrigin: sharedUniforms.uEraOrigin, uEraA: sharedUniforms.uEraA, uEraB: sharedUniforms.uEraB, uGateBuild: gateBuildUniform });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uEraMix; uniform vec3 uEraOrigin; uniform float uEraA; uniform float uEraB;
attribute float aEraMask;${seed === 'aWeathering' ? ' attribute float aWeathering;' : ''}${GATE_PROGRESS_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed *= smoothstep(${from.toFixed(3)}, ${to.toFixed(3)}, gbProgress(${seed}));`);
  };
}

/** shadow of a torii under construction (the standard shadow pass would show it finished) */
export function gateShadowMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.customProgramCacheKey = () => 'gate-shadow';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uEraMix: sharedUniforms.uEraMix, uEraOrigin: sharedUniforms.uEraOrigin, uEraA: sharedUniforms.uEraA, uEraB: sharedUniforms.uEraB, uGateBuild: gateBuildUniform });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uEraMix; uniform vec3 uEraOrigin; uniform float uEraA; uniform float uEraB;
attribute float aEraMask; attribute float aWeathering;${GATE_PROGRESS_GLSL}${GATE_POSE_GLSL}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ngbPose(gbProgress(aWeathering), transformed);');
  };
  return m;
}

export function applyPBRSet(mat: THREE.MeshStandardMaterial, set: PBRSet, normalScale = 1): void {
  mat.map = set.map;
  mat.roughnessMap = set.roughnessMap;
  mat.normalMap = set.normalMap;
  mat.normalScale.set(normalScale, normalScale);
  mat.aoMap = set.aoMap;
  mat.aoMapIntensity = 1;
  mat.needsUpdate = true;
}
