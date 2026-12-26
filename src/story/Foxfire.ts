import * as THREE from 'three';
import { sharedUniforms } from '../materials/Weathering';

/** how the marker flames are drawn: x = shapes that differ (what has been dealt with is a ring, not only another colour), y = high contrast (larger, on a dark disc) */
export const markStyle = { value: new THREE.Vector2() };

/**
 * Kitsunebi: the small cold flames that mark what matters in a stage (the fire guardian, Guardian.ts, shows the way). One Points draw
 * call; the flicker is in the shader. `warm` turns a flame from fox blue to the amber of something that has been dealt with.
 */
export class Foxfire {
  readonly points: THREE.Points;
  private pos: THREE.BufferAttribute; private look: THREE.BufferAttribute;
  private u = { uTime: sharedUniforms.uTime, uLattice: sharedUniforms.uLattice, uPx: { value: 900 }, uMark: markStyle };
  private mat: THREE.ShaderMaterial;

  constructor(readonly count: number) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3); this.look = new THREE.BufferAttribute(new Float32Array(count * 3), 3);      // size (m), brightness, warm
    this.pos.setUsage(THREE.DynamicDrawUsage); this.look.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('aLook', this.look);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: this.u, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 aLook; uniform float uTime; uniform float uPx; uniform vec2 uMark; varying vec2 vL; varying float vPh;
void main(){
  vPh = position.x * 0.37 + position.z * 0.61;
  vec4 mv = viewMatrix * vec4(position + vec3(0.0, 0.05 * sin(uTime * 1.3 + vPh * 9.0), 0.0), 1.0);
  gl_Position = projectionMatrix * mv;
  float d = max(-mv.z, 0.2);
  vL = vec2(aLook.y * smoothstep(0.5, 1.4, d) * (1.0 - smoothstep(75.0, 130.0, d)), aLook.z);
  gl_PointSize = vL.x < 0.01 ? 0.0 : clamp(aLook.x * (1.0 + 0.4 * uMark.y) * uPx * projectionMatrix[1][1] * 0.5 / d, 9.0 + 13.0 * max(uMark.y, uMark.x * step(0.5, aLook.z)), 420.0);
  if (vL.x < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: `uniform float uTime; uniform sampler2D uLattice; uniform vec2 uMark; varying vec2 vL; varying float vPh;
void main(){
  vec2 q = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y) * 2.0;                       // y up
  float n = texture2D(uLattice, vec2(q.x * 0.006 + vPh, q.y * 0.007 - uTime * 0.012)).r - 0.5, r = length(q);
  vec2 f = vec2((q.x + n * 0.55 * smoothstep(-0.5, 0.9, q.y)) * (2.1 + 2.4 * max(q.y + 0.1, 0.0)), q.y * 1.25 + 0.3);
  float body = smoothstep(0.82, 0.1, length(f)), core = smoothstep(0.42, 0.0, length(f + vec2(0.0, 0.14))), halo = max(0.0, exp(-r * r * 4.5) - 0.012) * 0.34;
  vec3 c = mix(vec3(0.16, 0.52, 1.0), vec3(1.0, 0.5, 0.14), vL.y) * (body * 0.9 + halo) + mix(vec3(0.75, 1.0, 0.95), vec3(1.0, 0.86, 0.55), vL.y) * core;
  c *= vL.x * (0.86 + 0.28 * n);
  float a = clamp((body * 0.35 + core * 0.4) * vL.x, 0.0, 0.8);
  if (uMark.x * vL.y > 0.5) { float ring = smoothstep(0.16, 0.08, abs(r - 0.6)); c = vec3(1.0, 0.86, 0.5) * ring; a = max(ring, 0.55 * smoothstep(0.92, 0.8, r)) * step(0.01, vL.x); }
  a = max(a, uMark.y * 0.7 * smoothstep(1.0, 0.86, r));
  gl_FragColor = vec4(c, a);
}`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 7; this.points.name = 'foxfire';
  }
  place(i: number, x: number, y: number, z: number): void { this.pos.setXYZ(i, x, y, z); this.pos.needsUpdate = true; }
  /** brightness 0 hides a flame */
  set(i: number, size: number, bright: number, warm: number): void {
    const a = this.look.array as Float32Array, o = i * 3;
    if (Math.abs(a[o] - size) < 0.002 && Math.abs(a[o + 1] - bright) < 0.004 && Math.abs(a[o + 2] - warm) < 0.004) return;
    this.look.setXYZ(i, size, bright, warm); this.look.needsUpdate = true;
  }
  /** height of the drawing buffer in pixels */
  resize(px: number): void { this.u.uPx.value = px; }
  dispose(): void { this.points.geometry.dispose(); this.mat.dispose(); }
}
