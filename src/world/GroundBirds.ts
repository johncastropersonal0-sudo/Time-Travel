import * as THREE from 'three';
import { mulberry32 } from '../core/noise';

const PER = 9;
/** sparrows on the path: they peck and hop, and fly up together when somebody runs at them */
interface Flock { x: number; y: number; z: number; state: 'ground' | 'flying' | 'away'; t: number; side: number }

/**
 * A few flocks along the way, one instanced mesh for all of them. Only the flock state lives on the CPU (seven numbers a flock, uploaded when a state
 * changes); pecking, hopping, wing beats and the flight away are in the vertex shader.
 */
export class GroundBirds {
  readonly mesh: THREE.InstancedMesh;
  private flocks: Flock[]; private state: THREE.InstancedBufferAttribute; private u = { uTime: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } }; private per = PER;
  onScatter: ((x: number, y: number, z: number) => void) | null = null;

  constructor(spots: { x: number; y: number; z: number }[], ground: (x: number, z: number) => number) {
    this.flocks = spots.map((s, i) => ({ ...s, state: 'ground', t: 0, side: i % 2 ? 1 : -1 }));
    const g = this.birdGeometry(), n = spots.length * PER, r = mulberry32(909), seed = new Float32Array(n * 4), st = new Float32Array(n * 2); for (let i = 0; i < seed.length; i++) seed[i] = r();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); this.state = new THREE.InstancedBufferAttribute(st, 2); g.setAttribute('aFly', this.state);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.u, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 } }, fog: true, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aSeed; attribute vec2 aFly; attribute vec3 aTint; attribute float aWing; uniform float uTime; varying vec3 vC; varying float vL;
#include <fog_pars_vertex>
void main() {
  vec3 p = position; float fly = aFly.x > 0.5 ? max(0.0, uTime - aFly.y - aSeed.x * 0.35) : 0.0, up = step(0.001, fly), tt = uTime + aSeed.w * 40.0;
  float beat = sin(fly * (38.0 + 9.0 * aSeed.y)) * 1.0;
  if (aWing != 0.0) { float a = up > 0.0 ? beat : 1.45; float w = abs(p.x) ; p.x = sign(p.x) * w * mix(0.28, cos(a), up); p.y += up > 0.0 ? w * sin(a) : -w * 0.1; p.z -= (1.0 - up) * w * 0.5; }
  float peck = (1.0 - up) * smoothstep(0.55, 0.9, sin(tt * (1.3 + aSeed.y)) * sin(tt * 0.41 + 2.0)), c = cos(peck * 0.95), s = sin(peck * 0.95);
  p.yz = mat2(c, -s, s, c) * p.yz;
  float turn = aSeed.z * 6.283 + (1.0 - up) * floor(tt * 0.25 + aSeed.x) * 1.9; vec2 away = vec2(cos(aSeed.z * 1.6 - 0.8), sin(aSeed.z * 1.6 - 0.8));
  if (up > 0.0) turn = atan(away.x, away.y) + 0.15 * sin(fly * 3.0 + aSeed.w * 9.0);
  p.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p.xz;
  vec4 w = instanceMatrix * vec4(p, 1.0);
  w.y += (1.0 - up) * 0.05 * abs(sin(tt * 7.0)) * step(0.86, fract(tt * 0.25 + aSeed.x));
  w.xyz += up * vec3(away.x * (2.0 * fly + 3.4 * fly * fly) * 0.6, 2.6 * fly + 0.9 * fly * fly - 0.12 * cos(fly * 9.0), away.y * (2.0 * fly + 3.4 * fly * fly) * 0.6);
  vL = 0.62 + 0.38 * clamp(position.y * 12.0, 0.0, 1.0); vC = aTint * (0.85 + 0.3 * aSeed.y);
  vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: `uniform vec3 uLight; varying vec3 vC; varying float vL;
#include <fog_pars_fragment>
void main() { gl_FragColor = vec4(vC * vL * uLight, 1.0);
  #include <fog_fragment>
}`,
    });
    this.mesh = new THREE.InstancedMesh(g, mat, n); this.mesh.name = 'path-birds'; const m = new THREE.Matrix4();
    spots.forEach((s, f) => { for (let k = 0; k < PER; k++) { const i = f * PER + k, a = seed[i * 4 + 2] * 6.283, d = 0.35 + seed[i * 4] * 1.5, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, sc = 0.9 + 0.3 * seed[i * 4 + 1]; m.makeScale(sc, sc, sc).setPosition(x, ground(x, z), z); this.mesh.setMatrixAt(i, m); } });
    this.mesh.computeBoundingSphere(); this.mesh.frustumCulled = false; this.mesh.castShadow = false;
  }

  /** body, head, tail, beak and two wings of a sparrow, coloured per vertex: 60-odd triangles */
  private birdGeometry(): THREE.InstancedBufferGeometry {
    const pos: number[] = [], nor: number[] = [], tint: number[] = [], wing: number[] = [], add = (g: THREE.BufferGeometry, c: number, w = 0): void => {
      const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position, N = q.attributes.normal, col = new THREE.Color(c);
      for (let i = 0; i < P.count; i++) { const belly = !w && P.getY(i) < 0.045 ? 1.6 : 1; pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); tint.push(col.r * belly, col.g * belly, col.b * belly); wing.push(w); }
    };
    add(new THREE.SphereGeometry(0.05, 6, 4).scale(0.8, 0.85, 1.35).translate(0, 0.06, 0), 0x7a5a3c); add(new THREE.SphereGeometry(0.03, 5, 4).translate(0, 0.105, 0.062), 0x6b3f22);
    add(new THREE.ConeGeometry(0.008, 0.024, 4).rotateX(Math.PI / 2).translate(0, 0.103, 0.1), 0x2a221a); add(new THREE.BoxGeometry(0.03, 0.006, 0.07).translate(0, 0.066, -0.095), 0x4a3524);
    for (const s of [1, -1]) { const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute([s * 0.02, 0.085, 0.045, s * 0.02, 0.085, -0.05, s * 0.13, 0.085, -0.02, s * 0.02, 0.085, 0.045, s * 0.13, 0.085, -0.02, s * 0.1, 0.085, 0.04], 3)); w.computeVertexNormals(); add(w, 0x5c4029, 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3)); g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1)); return g;
  }

  setScale(k: number): void { this.per = k > 0.05 ? PER : 0; }
  /** `day` 0 at night or in rain: the birds are not there */
  update(dt: number, at: THREE.Vector3, speed: number, day: number, light: THREE.Color): void {
    this.u.uTime.value += dt; this.u.uLight.value.copy(light); this.mesh.visible = this.per > 0 && day > 0.35; if (!this.mesh.visible) return;
    const now = this.u.uTime.value;
    for (let f = 0; f < this.flocks.length; f++) {
      const k = this.flocks[f], d2 = (k.x - at.x) ** 2 + (k.z - at.z) ** 2; k.t += dt;
      if (k.state === 'ground' && (d2 < 5.5 || (speed > 2.6 && d2 < 60)) && Math.abs(k.y - at.y) < 4) { k.state = 'flying'; k.t = 0; this.set(f, 1, now); if (d2 < 60) this.onScatter?.(k.x, k.y + 0.5, k.z); }
      else if (k.state === 'flying' && k.t > 6) k.state = 'away';
      else if (k.state === 'away' && k.t > 45 && d2 > 900) { k.state = 'ground'; this.set(f, 0, 0); }      // they are back once nobody is looking
    }
  }
  private set(f: number, on: number, at: number): void { for (let k = 0; k < PER; k++) this.state.setXY(f * PER + k, on, at); this.state.needsUpdate = true; }
  get flying(): number { return this.flocks.filter((f) => f.state !== 'ground').length; }
}
