import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { sharedUniforms } from '../materials/Weathering';

/**
 * GPU leaf-fall: thousands of individual leaves tumbling and drifting in a camera-centred wrap-around volume.
 * No per-frame CPU work except the camera uniform; each leaf has its own fall speed, drift, flutter and spin.
 */
export class LeafFall {
  readonly mesh: THREE.Mesh;
  private cam = { value: new THREE.Vector3() };
  private geo: THREE.InstancedBufferGeometry;
  private mat: THREE.MeshStandardMaterial;
  private total: number;

  constructor(leafMap: THREE.Texture, count = 420) {
    const base = new THREE.PlaneGeometry(0.2, 0.2, 1, 2);
    const bp = base.attributes.position;
    for (let i = 0; i < bp.count; i++) bp.setZ(i, 0.025 * (1 - Math.abs(bp.getX(i)) * 9)); // slightly cupped leaf
    base.computeVertexNormals();
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const k of ['position', 'normal', 'uv'] as const) g.setAttribute(k, base.attributes[k]);
    const r = mulberry32(4242), seed = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i++) seed[i] = r();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = count;
    this.total = count;
    this.geo = g;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: leafMap, alphaTest: 0.45, alphaToCoverage: true, roughness: 0.78, side: THREE.DoubleSide });
    m.customProgramCacheKey = () => 'leaffall';
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uCam = this.cam; sh.uniforms.uTime = sharedUniforms.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec4 aSeed;
uniform vec3 uCam;
uniform float uTime;
varying vec3 vLeafCol;`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
float lfA1 = uTime * (1.5 + 2.0 * aSeed.w) + aSeed.w * 30.0;
float lfA2 = uTime * (1.1 + 1.5 * fract(aSeed.w * 3.7)) + aSeed.z * 20.0;
mat3 lfRx = mat3(1.0, 0.0, 0.0, 0.0, cos(lfA2), sin(lfA2), 0.0, -sin(lfA2), cos(lfA2));
mat3 lfRz = mat3(cos(lfA1), sin(lfA1), 0.0, -sin(lfA1), cos(lfA1), 0.0, 0.0, 0.0, 1.0);
mat3 lfR = lfRx * lfRz;
objectNormal = lfR * objectNormal;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 box = vec3(44.0, 24.0, 44.0);
  float sp = 0.55 + 0.8 * fract(aSeed.w * 7.31);
  vec3 vel = vec3(0.55 + 0.4 * sin(aSeed.w * 40.0), -sp, 0.25 + 0.4 * cos(aSeed.w * 27.0));
  vec3 p = aSeed.xyz * box + vel * uTime;
  p.x += sin(uTime * (0.7 + aSeed.w) + aSeed.w * 50.0) * 1.7;   // free-flowing sway
  p.z += cos(uTime * (0.55 + aSeed.w) + aSeed.w * 31.0) * 1.7;
  vec3 center = uCam + vec3(0.0, 5.0, 0.0);
  p = mod(p - center + box * 0.5, box) - box * 0.5;
  float hy = p.y / box.y + 0.5;
  float fade = smoothstep(0.0, 0.1, hy) * (1.0 - smoothstep(0.9, 1.0, hy));
  fade *= smoothstep(0.7, 2.2, length(center + p - uCam));          // never slap the lens
  transformed = lfR * transformed * fade + center + p;
  float pick = fract(aSeed.w * 13.7);
  vec3 c0 = vec3(0.42, 0.18, 0.04), c1 = vec3(0.26, 0.12, 0.03), c2 = vec3(0.17, 0.22, 0.05), c3 = vec3(0.52, 0.33, 0.08);
  vLeafCol = pick < 0.3 ? c0 : pick < 0.55 ? c1 : pick < 0.8 ? c2 : c3;
  vLeafCol *= 1.5 + 0.9 * fract(aSeed.z * 5.3);
}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vLeafCol;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= vLeafCol;`);
    };
    this.mat = m;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'leaf-fall';
  }

  /** quality tier: fraction of the leaf budget that is drawn */
  setScale(k: number): void { this.geo.instanceCount = Math.max(1, Math.round(this.total * k)); }

  update(cam: THREE.Vector3): void { this.cam.value.copy(cam); }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); }
}
