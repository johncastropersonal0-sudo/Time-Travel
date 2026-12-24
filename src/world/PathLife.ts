import * as THREE from 'three';
import { sharedUniforms } from '../materials/Weathering';

/**
 * Footprints in mud and snow: a ring of 72 small sheets, one per step, that darken what is under them and fade after a while. One instanced draw call,
 * nothing on dry ground.
 */
export class StepPrints {
  readonly mesh: THREE.InstancedMesh;
  private i = 0; private foot = 1; private born: THREE.InstancedBufferAttribute; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private p = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1);
  private u = { uTime: sharedUniforms.uTime, uDark: { value: 0.5 }, uSnow: sharedUniforms.uSnow };
  constructor(private n = 72) {
    const g = new THREE.PlaneGeometry(0.13, 0.29).rotateX(-Math.PI / 2); this.born = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(-1e4), 1); g.setAttribute('aBorn', this.born);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: this.u, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
      vertexShader: 'attribute float aBorn; uniform float uTime; varying vec2 vP; varying float vA; void main() { vP = uv * 2.0 - 1.0; float a = uTime - aBorn; vA = smoothstep(70.0, 40.0, a) * step(0.0, a); vec4 mv = viewMatrix * instanceMatrix * vec4(position, 1.0); vA *= smoothstep(26.0, 14.0, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uDark, uSnow; varying vec2 vP; varying float vA;
void main() { // a straw sandal: a rounded sole with a narrower heel and the ridges of the straw
  float w = 0.86 - 0.22 * smoothstep(0.1, -0.7, vP.y), e = length(vec2(vP.x / w, vP.y)); if (e > 1.0 || vA < 0.01) discard;
  float ridge = 0.85 + 0.15 * sin(vP.y * 26.0), k = smoothstep(1.0, 0.72, e) * vA * uDark * ridge; gl_FragColor = vec4(mix(vec3(1.0), mix(vec3(0.34, 0.27, 0.2), vec3(0.55, 0.63, 0.78), smoothstep(0.2, 0.6, uSnow)), k), 1.0); }`,
    }), n);
    this.mesh.name = 'step-prints'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false; for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
  }
  /** one step of the player; `depth` 0..1 how soft the ground is */
  step(x: number, z: number, yaw: number, depth: number, ground: (x: number, z: number) => number): void {
    this.foot = -this.foot; if (depth < 0.15) return;
    const sx = Math.cos(yaw) * 0.11 * this.foot, sz = -Math.sin(yaw) * 0.11 * this.foot, px = x + sx, pz = z + sz, h = 0.25;
    this.p.set(ground(px - h, pz) - ground(px + h, pz), 2 * h, ground(px, pz - h) - ground(px, pz + h)).normalize();                 // the slope the sole lies on
    this.q.setFromUnitVectors(this.up, this.p).multiply(new THREE.Quaternion().setFromAxisAngle(this.up, yaw + this.foot * -0.08));
    this.m.compose(this.p.set(px, ground(px, pz) + 0.015, pz), this.q, this.s); this.mesh.setMatrixAt(this.i, this.m); this.mesh.instanceMatrix.needsUpdate = true;
    this.born.setX(this.i, sharedUniforms.uTime.value); this.born.needsUpdate = true; this.u.uDark.value = 0.35 + 0.5 * depth; this.i = (this.i + 1) % this.n; this.mesh.visible = true;
  }
}

/** breath in cold air: a small cloud in front of the mouth every few seconds, faster when running; six soft points */
export class Breath {
  readonly points: THREE.Points;
  private t = 0; private next = 2; private u = { uAge: { value: 9 }, uFrom: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3() }, uPx: { value: 900 }, uAmt: { value: 0 } };
  constructor() {
    const n = 6, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aI', new THREE.BufferAttribute(new Float32Array(n).map((_, i) => i / n), 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, fog: false, uniforms: this.u,
      vertexShader: 'attribute float aI; uniform float uAge, uPx, uAmt; uniform vec3 uFrom, uDir; varying float vA; void main() { float a = max(0.0, uAge - aI * 0.45), r = 1.0 - exp(-a * 1.4); vec3 p = uFrom + uDir * (0.45 + 0.75 * r) + vec3(sin(aI * 40.0) * 0.12 * r, -0.13 + 0.1 * a + 0.05 * sin(aI * 23.0), cos(aI * 31.0) * 0.12 * r); vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(300.0, uPx * (0.09 + 0.3 * r) / max(0.2, -mv.z)); vA = uAmt * smoothstep(0.0, 0.25, a) * smoothstep(2.4, 0.5, a) * 0.075; }',
      fragmentShader: 'varying float vA; void main() { float d = 2.0 * length(gl_PointCoord - 0.5), f = max(0.0, 1.0 - d); gl_FragColor = vec4(vec3(0.82, 0.87, 0.95), f * f * vA * 2.0); }',
    }));
    this.points.name = 'breath'; this.points.frustumCulled = false; this.points.renderOrder = 11; this.points.visible = false;
  }
  update(dt: number, cold: number, cam: THREE.Vector3, dir: THREE.Vector3, speed: number, height: number): void {
    this.t += dt; this.u.uAge.value = this.t; this.points.visible = cold > 0.1 && this.t < 3; if (cold <= 0.1) return;
    if (this.t > this.next) { this.t = 0; this.next = speed > 2.6 ? 1.9 : 3.6; this.u.uFrom.value.copy(cam); this.u.uDir.value.copy(dir); this.u.uAmt.value = cold; this.u.uPx.value = height; }
  }
}

/** mist lying in the valley and between the ridges at dawn: a few wide upright veils that always face the viewer and drift slowly. Not on the low tier */
export class ValleyMist {
  readonly mesh: THREE.InstancedMesh;
  private u = { uTime: sharedUniforms.uTime, uAmt: { value: 0 }, uCol: { value: new THREE.Color() }, uLattice: sharedUniforms.uLattice };
  constructor(spots: { x: number; y: number; z: number; w: number; h: number }[]) {
    const g = new THREE.PlaneGeometry(1, 1), n = spots.length;
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: 'uniform float uTime; varying vec2 vP; varying float vS, vA; void main() { vP = uv; vec3 c = instanceMatrix[3].xyz; vS = c.x * 0.37 + c.z * 0.11; vec2 f = normalize(cameraPosition.xz - c.xz); vec3 r = vec3(f.y, 0.0, -f.x); vec3 p = c + r * position.x * instanceMatrix[0][0] + vec3(0.0, position.y * instanceMatrix[1][1], 0.0); p += r * sin(uTime * 0.02 + vS) * 14.0; vA = smoothstep(26.0, 90.0, distance(cameraPosition, c)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
      fragmentShader: `uniform float uAmt, uTime; uniform vec3 uCol; uniform sampler2D uLattice; varying vec2 vP; varying float vS, vA;
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return textureLod(uLattice, (i + f + 0.5) / 256.0, 0.0).r; }
void main() { vec2 q = vec2(vP.x * 5.0 + vS + uTime * 0.012, vP.y * 2.2); float n = n2(q) * 0.6 + n2(q * 2.7 + 3.0) * 0.3 + n2(q * 6.1) * 0.1;
  float edge = smoothstep(0.0, 0.25, vP.x) * smoothstep(1.0, 0.75, vP.x) * smoothstep(0.0, 0.3, vP.y) * smoothstep(1.0, 0.35, vP.y); gl_FragColor = vec4(uCol, edge * smoothstep(0.25, 0.75, n) * uAmt * vA * 0.55); }`,
    }), n);
    const m = new THREE.Matrix4(); spots.forEach((s, i) => this.mesh.setMatrixAt(i, m.makeScale(s.w, s.h, 1).setPosition(s.x, s.y, s.z))); this.mesh.name = 'valley-mist'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.visible = false;
  }
  update(amount: number, col: THREE.Color): void { this.u.uAmt.value = amount; this.mesh.visible = amount > 0.02; this.u.uCol.value.copy(col).multiplyScalar(1.05); }
}
