import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';

/**
 * The little fox of the house: it trots about the yard, stops to look, comes to a visitor who stands still and sits down. One mesh with one material; legs,
 * tail and head move in the vertex shader (`aPart`: 1..4 legs, 5 tail, 6 head).
 */
export class PetFox {
  readonly mesh: THREE.Mesh; readonly at = new THREE.Vector3(); private u = { uWalk: { value: 0 }, uGait: { value: 0 }, uSit: { value: 0 }, uT: { value: 0 }, uLook: { value: 0 }, uJoy: { value: 0 } };
  private to = new THREE.Vector3(); private yaw = 0; private wait = 1; private r = mulberry32(77); private speed = 0; private sit = 0; private joy = 0; private lastX = 0; private lastZ = 0; private calm = 0;
  constructor(private home: THREE.Vector3, private ground: (x: number, z: number) => number, private blocked: (x: number, z: number) => boolean) {
    const O = 0xc8672a, W = 0xf1e8da, D = 0x2c211b, list: THREE.BufferGeometry[] = [], c = new THREE.Color();
    const put = (g: THREE.BufferGeometry, hex: number, part: number, belly = false): void => {
      const n = g.index ? g.toNonIndexed() : g, k = n.attributes.position.count, col = new Float32Array(k * 3), id = new Float32Array(k).fill(part); n.computeVertexNormals(); const N = n.attributes.normal;
      for (let i = 0; i < k; i++) { c.setHex(belly && N.getY(i) < -0.35 ? W : hex); c.toArray(col, i * 3); } n.setAttribute('color', new THREE.BufferAttribute(col, 3)); n.setAttribute('aPart', new THREE.BufferAttribute(id, 1)); n.deleteAttribute('uv'); list.push(n);
    };
    const ball = (sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.SphereGeometry(1, 16, 12).scale(sx, sy, sz).translate(x, y, z);
    // +z is forward; the withers are 0.30 m high
    const prof = [[0.001, -0.24], [0.055, -0.22], [0.082, -0.12], [0.078, 0], [0.088, 0.1], [0.075, 0.19], [0.05, 0.25], [0.001, 0.27]].map(([r, y]) => new THREE.Vector2(r, y));
    put(new THREE.LatheGeometry(prof, 16).rotateX(Math.PI / 2).scale(0.92, 1.05, 1).translate(0, 0.26, 0), O, 0, true); put(ball(0.05, 0.075, 0.05, 0, 0.27, 0.2), W, 0);
    put(new THREE.CylinderGeometry(0.04, 0.062, 0.14, 12).rotateX(0.75).translate(0, 0.335, 0.245), O, 6); put(ball(0.066, 0.057, 0.07, 0, 0.4, 0.3), O, 6); put(ball(0.052, 0.036, 0.06, 0, 0.38, 0.325), W, 6); put(new THREE.ConeGeometry(0.03, 0.11, 12).rotateX(Math.PI / 2).translate(0, 0.386, 0.4), O, 6, true); put(ball(0.011, 0.009, 0.011, 0, 0.392, 0.455), D, 6);
    for (const s of [-1, 1]) { put(new THREE.ConeGeometry(0.026, 0.085, 8).scale(1, 1, 0.5).rotateZ(-s * 0.18).translate(s * 0.04, 0.475, 0.285), O, 6); put(new THREE.ConeGeometry(0.014, 0.05, 6).scale(1, 1, 0.5).rotateZ(-s * 0.18).translate(s * 0.041, 0.475, 0.297), D, 6); put(ball(0.0085, 0.0095, 0.0075, s * 0.034, 0.41, 0.358), D, 6); }
    [[-1, 0.17], [1, 0.17], [-1, -0.17], [1, -0.17]].forEach(([s, z], i) => { put(new THREE.CylinderGeometry(0.026, 0.016, 0.16, 9).translate(s * 0.045, 0.17, z), O, i + 1); put(new THREE.CylinderGeometry(0.015, 0.014, 0.1, 9).translate(s * 0.045, 0.05, z), D, i + 1); put(ball(0.019, 0.013, 0.026, s * 0.045, 0.012, z + 0.008), D, i + 1); });
    const tail = new THREE.LatheGeometry([[0.001, 0], [0.024, 0.02], [0.05, 0.14], [0.055, 0.22], [0.034, 0.3]].map(([r, y]) => new THREE.Vector2(r, y)), 14).rotateX(-Math.PI / 2 - 0.35).translate(0, 0.29, -0.2), tip = new THREE.LatheGeometry([[0.035, 0.296], [0.018, 0.35], [0.001, 0.385]].map(([r, y]) => new THREE.Vector2(r, y)), 14).rotateX(-Math.PI / 2 - 0.35).translate(0, 0.29, -0.2); put(tail, O, 5); put(tip, W, 5);
    const g = mergeGeometries(list)!, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }); mat.customProgramCacheKey = () => 'pet-fox';
    mat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, this.u); sh.vertexShader = 'attribute float aPart; uniform float uWalk, uGait, uSit, uT, uLook, uJoy;\nvec2 rot(vec2 p, vec2 o, float a) { float c = cos(a), s = sin(a); p -= o; return o + vec2(c * p.x - s * p.y, s * p.x + c * p.y); }\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
if (aPart > 0.5 && aPart < 4.5) { float dg = (aPart < 1.5 || aPart > 3.5) ? 0.0 : 3.1416; bool hind = aPart > 2.5; float z0 = hind ? -0.17 : 0.17; float a = sin(uWalk + dg) * 0.55 * uGait; transformed.yz = rot(transformed.yz, vec2(0.25, z0), a); transformed.y += max(0.0, cos(uWalk + dg)) * 0.03 * uGait * step(transformed.y, 0.16); if (hind) transformed.yz = mix(transformed.yz, vec2(transformed.y * 0.45 + 0.004, transformed.z + 0.1 + transformed.y * 0.2), uSit); }
else if (aPart > 4.5 && aPart < 5.5) { float d = -(transformed.z + 0.2); transformed.x += d * d * (1.4 * sin(uT * mix(1.6, 7.0, uJoy) - d * 5.0) * mix(0.6, 1.2, uJoy)); transformed.yz = rot(transformed.yz, vec2(0.29, -0.2), uSit * 0.3); transformed.y -= uSit * 0.16; }
if (aPart > 5.5) { transformed.xz = rot(transformed.xz, vec2(0.0, 0.22), uLook); transformed.y += 0.01 * sin(uWalk * 2.0) * uGait - 0.03 * uJoy; }
if (aPart < 0.5 || aPart > 5.5) { transformed.yz = rot(transformed.yz, vec2(0.25, 0.17), -uSit * 0.62); transformed.y += 0.006 * sin(uWalk * 2.0) * uGait + 0.002 * sin(uT * 2.6); }
transformed.y = max(transformed.y, 0.002);`); };
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = true; this.mesh.name = 'pet-fox'; this.at.copy(home); this.to.copy(home); this.lastX = home.x;
  }
  pet(): void { this.joy = 3.5; }
  update(dt: number, cam: THREE.Vector3, still: boolean): void {
    const moved = Math.hypot(cam.x - this.lastX, cam.z - this.lastZ) / Math.max(dt, 1e-3); this.lastX = cam.x; this.lastZ = cam.z; this.calm = moved < 0.5 ? this.calm + dt : 0;
    const dx = cam.x - this.at.x, dz = cam.z - this.at.z, d = Math.hypot(dx, dz); let want = 0, sit = 0; this.joy = Math.max(0, this.joy - dt);
    if (d > 45) { this.mesh.visible = false; return; } this.mesh.visible = true;
    if (d < 7 && this.calm > 1.2 && Math.hypot(cam.x - this.home.x, cam.z - this.home.z) < 11) { this.to.set(cam.x - dx / d * 1.35, 0, cam.z - dz / d * 1.35); if (d < 1.9) sit = 1; else want = 1.5; }
    else if (d < 1.1) { this.to.set(this.at.x - dx / d * 3, 0, this.at.z - dz / d * 3); want = 2.2; }
    else { const e = Math.hypot(this.to.x - this.at.x, this.to.z - this.at.z); if (e < 0.35) { if ((this.wait -= dt) <= 0) { this.wait = 1.5 + this.r() * 5; const a = this.r() * 6.283, q = 1.5 + this.r() * 6; this.to.set(this.home.x + Math.cos(a) * q, 0, this.home.z + Math.sin(a) * q); } else if (this.wait > 2.5) sit = 1; } else want = 0.8; }
    if (still) want = Math.min(want, 0.8); this.sit += (sit - this.sit) * Math.min(1, dt * 3); if (this.sit > 0.3 && sit === 0) want = 0;
    this.speed += (want - this.speed) * Math.min(1, dt * 4); const ty = want > 0 || sit === 0 ? Math.atan2(this.to.x - this.at.x, this.to.z - this.at.z) : Math.atan2(dx, dz); if (want > 0 || (sit && d < 7)) { const q = sit ? Math.atan2(dx, dz) : ty, w = Math.atan2(Math.sin(q - this.yaw), Math.cos(q - this.yaw)); this.yaw += Math.sign(w) * Math.min(Math.abs(w), dt * 3.4); }
    const nx = this.at.x + Math.sin(this.yaw) * this.speed * dt, nz = this.at.z + Math.cos(this.yaw) * this.speed * dt;
    if (this.speed > 0.05) { if (this.blocked(nx, nz)) { const a = this.yaw + 2 + this.r(); this.to.set(this.at.x + Math.sin(a) * 2, 0, this.at.z + Math.cos(a) * 2); this.yaw += dt * 3; } else { this.at.x = nx; this.at.z = nz; } }
    const y = this.ground(this.at.x, this.at.z); this.at.y += (y - this.at.y) * Math.min(1, dt * 12); if (Math.abs(this.at.y - y) > 1) this.at.y = y; this.mesh.position.copy(this.at); this.mesh.rotation.y = this.yaw;
    const U = this.u; U.uT.value += dt; U.uWalk.value += this.speed * dt * 11; U.uGait.value = Math.min(1, this.speed * 1.1); U.uSit.value = this.sit; U.uJoy.value += ((this.joy > 0 ? 1 : 0) - U.uJoy.value) * Math.min(1, dt * 4); const lk = Math.atan2(dx, dz) - this.yaw, l = d < 9 ? Math.max(-0.8, Math.min(0.8, Math.atan2(Math.sin(lk), Math.cos(lk)))) : 0; U.uLook.value += (-l - U.uLook.value) * Math.min(1, dt * 4);
  }
}
