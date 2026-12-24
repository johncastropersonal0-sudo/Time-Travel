import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { sharedUniforms } from '../materials/Weathering';
import type { World } from './World';

const COUNT = 14, NEAR = 26, FULL = 40;
/**
 * Other visitors, only ever seen from afar: flat figures that face the viewer, walk along the path and are gone before one can catch up with them. One
 * instanced mesh, one painted picture with two steps for each era's clothes; no collisions.
 */
export class Visitors {
  readonly mesh: THREE.InstancedMesh; private who: { s: number; v: number; lat: number }[] = []; private m = new THREE.Matrix4(); private era: THREE.IUniform<number> = { value: 0 }; readonly u = { uTime: sharedUniforms.uTime, uMap: { value: null as THREE.Texture | null }, uEra: this.era, uTint: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uDens: { value: 0 } }; private acc = 0; private n = COUNT;
  constructor(private world: World) {
    const r = mulberry32(606), g = new THREE.PlaneGeometry(1.0, 2.0).translate(0, 1.0, 0), seed = new Float32Array(COUNT); for (let i = 0; i < COUNT; i++) { seed[i] = r(); this.who.push({ s: (i + r()) / COUNT * world.path.total, v: (0.75 + r() * 0.5) * (r() < 0.5 ? -1 : 1), lat: (r() - 0.5) * 1.6 }); }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1)); this.u.uMap.value = this.paint();
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide, fog: false, transparent: true, depthWrite: false,
      vertexShader: `attribute float aSeed; uniform float uTime, uEra; varying vec2 vP; varying float vA, vD;
void main() { vec3 c = instanceMatrix[3].xyz; float t = uTime * 1.9 + aSeed * 20.0, d = distance(cameraPosition, c); vec2 f = normalize(cameraPosition.xz - c.xz); vec3 r = vec3(f.y, 0.0, -f.x);
  vec3 p = c + r * position.x * instanceMatrix[0][0] + vec3(0.0, position.y * (0.93 + 0.12 * aSeed) + 0.025 * abs(sin(t * 1.57)), 0.0); vP = vec2((uv.x + mod(floor(t), 2.0) + 2.0 * step(0.5, aSeed)) / 4.0, (uv.y + 3.0 - uEra) / 4.0); vA = smoothstep(${NEAR}.0, ${FULL}.0, d); vD = d; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'uniform sampler2D uMap; uniform vec3 uTint, uFog; uniform float uDens; varying vec2 vP; varying float vA, vD; void main() { vec4 c = texture2D(uMap, vP); float a = c.a * vA; if (a < 0.03) discard; gl_FragColor = vec4(mix(uFog, c.rgb * uTint, exp(-uDens * uDens * vD * vD)), a); }',
    }), COUNT); this.mesh.name = 'visitors'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  /** rows: modern, Edo, Meiji, 2126; columns: two people, two steps each */
  private paint(): THREE.Texture {
    const c = document.createElement('canvas'), W = 64, H = 128; c.width = W * 4; c.height = H * 4; const g = c.getContext('2d')!;
    const C = [['#4b5666', '#7c4a3f'], ['#5a4a3a', '#3f4a5c'], ['#33343c', '#6a3f4c'], ['#6d6a58', '#4f5d52']];
    for (let e = 0; e < 4; e++) for (let k = 0; k < 4; k++) {
      const p = k >> 1, step = (k & 1) ? 1 : -1, x = k * W + 32, y = e * H; g.save(); g.beginPath(); g.rect(k * W, y, W, H); g.clip(); g.fillStyle = C[e][p]; const robe = e === 1 || (e === 2 && p === 1) || e === 3;
      g.lineCap = 'round'; g.strokeStyle = robe ? '#2c241d' : '#262a33'; g.lineWidth = 7; g.beginPath(); g.moveTo(x - 3, y + 84); g.lineTo(x - 3 - 6 * step, y + 122); g.moveTo(x + 3, y + 84); g.lineTo(x + 3 + 6 * step, y + 122); g.stroke(); g.fillStyle = C[e][p];
      g.beginPath(); g.moveTo(x - 10, y + 40); g.quadraticCurveTo(x, y + 32, x + 10, y + 40); if (robe) { g.lineTo(x + 15 + step, y + 108); g.lineTo(x - 15 + step, y + 108); } else { g.lineTo(x + 11, y + 86); g.lineTo(x - 11, y + 86); } g.closePath(); g.fill();
      g.strokeStyle = C[e][p]; g.lineWidth = robe ? 9 : 6; g.beginPath(); g.moveTo(x - 10, y + 44); g.lineTo(x - 14 + 3 * step, y + 72); g.moveTo(x + 10, y + 44); g.lineTo(x + 14 + 3 * step, y + 72); g.stroke();
      g.fillStyle = '#c79d7c'; g.beginPath(); g.arc(x, y + 26, 7.5, 0, 7); g.fill(); g.fillStyle = '#231c18'; g.beginPath(); g.arc(x, y + 23, 7.8, Math.PI, 0); g.fill();
      if (e === 1) { g.fillStyle = '#b99d62'; g.beginPath(); g.moveTo(x - 19, y + 24); g.lineTo(x, y + 9); g.lineTo(x + 19, y + 24); g.closePath(); g.fill(); g.fillStyle = '#8a4a34'; g.fillRect(x - 11, y + 62, 22, 5); }
      if (e === 2 && p === 0) { g.fillStyle = '#1d1c20'; g.beginPath(); g.ellipse(x, y + 20, 13, 3, 0, 0, 7); g.fill(); g.fillRect(x - 7.5, y + 9, 15, 11); }
      if (e === 2 && p === 1) { g.fillStyle = '#a8474a'; g.beginPath(); g.arc(x + 3, y + 22, 22, Math.PI, 0); g.fill(); g.strokeStyle = '#3a2a1f'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 14, y + 62); g.lineTo(x + 5, y + 14); g.stroke(); }
      if (e === 0) { g.fillStyle = p ? '#d0a53f' : '#2f6d73'; g.fillRect(x - 9, y + 42, 18, 26); }
      if (e === 3) { g.fillStyle = C[e][p]; g.beginPath(); g.moveTo(x - 12, y + 40); g.quadraticCurveTo(x - 13, y + 11, x, y + 11); g.quadraticCurveTo(x + 13, y + 11, x + 12, y + 40); g.closePath(); g.fill(); g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(x + 15 + 3 * step, y + 76, 5, 0, 7); g.fill(); }
      g.restore();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; return t;
  }
  setScale(k: number): void { this.n = Math.round(COUNT * Math.min(1, 0.35 + 0.65 * k)); this.mesh.count = this.n; }
  update(dt: number, era: number, day: number, light: THREE.Color, fog: THREE.FogExp2): void {
    this.mesh.visible = day > 0.05; if (!this.mesh.visible) return; const P = this.world.path; this.era.value = era; this.u.uTint.value.copy(light); this.u.uFog.value.copy(fog.color); this.u.uDens.value = fog.density % 1;
    this.acc += dt; if (this.acc < 0.033) return; const d = this.acc; this.acc = 0;
    for (let i = 0; i < this.n; i++) { const w = this.who[i]; w.s += w.v * d; if (w.s < 4 || w.s > P.total - 14) { w.v = -w.v; w.s = Math.min(P.total - 14, Math.max(4, w.s)); } const pt = P.pointAt(w.s), tg = P.tangentAt(w.s), k = Math.min(1, day * 2); this.m.makeScale(k, k, k).setPosition(pt.x - tg.z * w.lat, P.steppedY(w.s), pt.z + tg.x * w.lat); this.mesh.setMatrixAt(i, this.m); }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
