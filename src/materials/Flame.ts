import * as THREE from 'three';
import { sharedUniforms } from './Weathering';

/**
 * Lamps that breathe and things that hang in the wind. Both are a few lines of shader on materials that are drawn anyway, driven by
 * `ambience.flicker` and `ambience.sway` of the era packs (src/world/Ambience.ts writes the uniforms).
 */
export const flameUniforms = {
  /** x = depth of the flicker, y = its own clock (so that a change of speed never makes it jump) */
  uFlame: { value: new THREE.Vector2(0, 0) },
  uSway: { value: 0 },
};

/** different for every lamp, nearly constant within one */
export const flamePhase = (x: number, z: number): number => x * 0.37 + z * 0.61;

/** the "limit flashes" setting: lamps then breathe slowly and barely */
let limit = false;
export function setFlickerLimit(on: boolean): void { limit = on; }
/** depth and clock of the flicker, from the era packs (Ambience.ts) */
export function setFlame(depth: number, step: number): void { const f = flameUniforms.uFlame.value; f.x = limit ? depth * 0.25 : depth; f.y = (f.y + (limit ? step * 0.2 : step)) % 6283.1853; }

/** brightness 0..1 of the flame with phase `ph`; the point lights use this copy of the GLSL below */
export function flicker(ph: number): number {
  const { x: depth, y: t } = flameUniforms.uFlame.value;
  return 1 - depth * (0.5 + 0.5 * Math.sin(t + ph * 6.28 + 1.7 * Math.sin(t * 0.37 + ph * 11))) * (0.65 + 0.35 * Math.sin(t * 2.3 + ph * 17));
}
export const FLICKER_GLSL = `uniform vec2 uFlame;
float wxFlicker(float ph){ float t = uFlame.y; return 1.0 - uFlame.x * (0.5 + 0.5 * sin(t + ph * 6.28 + 1.7 * sin(t * 0.37 + ph * 11.0))) * (0.65 + 0.35 * sin(t * 2.3 + ph * 17.0)); }`;

/** lamp glass of one era: needs `patchEraOnly` first, which gives the fragment its world position `vEWP` */
export function patchFlicker(mat: THREE.Material): void {
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + '|flick';
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.uFlame = flameUniforms.uFlame;
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `${FLICKER_GLSL}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= wxFlicker(vEWP.x * 0.37 + vEWP.z * 0.61);');
  };
  mat.needsUpdate = true;
}

/**
 * Swings in the wind. 'pivot': a rigid thing turning about its hook (attribute `aPivot`, see `pivots`); 'ribbon': paper that flutters
 * more the further it is from its rope (uv.y 0 at the top).
 */
export function patchSway(mat: THREE.Material, kind: 'pivot' | 'ribbon'): void {
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + '|sway-' + kind;
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, { uSway: flameUniforms.uSway, uTime: sharedUniforms.uTime, uWind: sharedUniforms.uWind });
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', `uniform float uSway; uniform float uTime; uniform float uWind;${kind === 'pivot' ? ' attribute vec3 aPivot;' : ''}\nvoid main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${kind === 'pivot' ? `{
  vec3 d = transformed - aPivot; float ph = aPivot.x * 0.7 + aPivot.z * 1.3, k = uSway * (0.25 + uWind);
  float ax = k * (0.05 * sin(uTime * 1.9 + ph) + 0.025 * sin(uTime * 3.1 + ph * 2.0)), az = k * 0.045 * sin(uTime * 1.6 + ph * 1.7 + 1.0);
  transformed += vec3(-d.y * az, (d.x * az - d.z * ax), d.y * ax);   // small angles: hangs on its hook
}` : `{
  float hang = uv.y * uv.y, ph = position.x * 2.1 + position.z * 2.7, k = (0.25 + uWind) * hang;
  transformed += k * vec3(0.07 * sin(uTime * 2.3 + ph), 0.02 * sin(uTime * 4.6 + ph), 0.09 * sin(uTime * 1.9 + ph * 1.3) + 0.03 * sin(uTime * 5.3 + uv.y * 4.0));
}`}`);
  };
  mat.needsUpdate = true;
}

/** gives every vertex of a merged geometry the hook of the copy it belongs to (`hooks.length` equal copies, in order) */
export function pivots(g: THREE.BufferGeometry, hooks: THREE.Vector3[]): THREE.BufferGeometry {
  const n = g.attributes.position.count, per = n / hooks.length, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) hooks[Math.floor(i / per)].toArray(a, i * 3);
  g.setAttribute('aPivot', new THREE.BufferAttribute(a, 3));
  return g;
}

/** carp streamers: a wave runs from the pole to the tail and grows on the way; in still air they hang. `aCarp` = direction x, z, metres from the pole, phase */
export function patchCarp(mat: THREE.Material): void {
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + '|carp';
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, { uTime: sharedUniforms.uTime, uWind: sharedUniforms.uWind });
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', `${/uniform float uTime;/.test(sh.vertexShader) ? '' : 'uniform float uTime;'} ${/uniform float uWind;/.test(sh.vertexShader) ? '' : 'uniform float uWind;'} attribute vec4 aCarp;\nvoid main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float L = aCarp.z, k = 0.35 + uWind, t = uTime * (2.6 + 1.2 * aCarp.w * 0.1);
  transformed += vec3(-aCarp.y, 0.0, aCarp.x) * (sin(L * 2.4 - t * 1.7 + aCarp.w) * 0.11 * L * k + sin(t * 0.31 + aCarp.w) * 0.16 * L);
  transformed.y += sin(L * 1.8 - t * 1.3 + aCarp.w * 1.7) * 0.06 * L * k - L * L * 0.075 * (1.0 - 0.55 * min(k, 1.0));
}`);
  };
  mat.needsUpdate = true;
}
