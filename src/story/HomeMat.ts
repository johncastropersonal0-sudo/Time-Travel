import * as THREE from 'three';

/**
 * The lighting of the home of the ending (bedroom and mother) without a single real light: every surface is a MeshBasicMaterial whose
 * colour is multiplied in the fragment shader by a cheap, baked-style light: a soft ambient from above, the morning light that comes in at the window,
 * and the warm glow of the paper lamp. The uniforms are shared by every material of the home, so moving the lamp or the window moves all of it.
 * The merged geometry carries baked darkening in its vertex colours (corners, floor edges), which a real light would have needed shadows for.
 */
export const homeLight = {
  uLamp: { value: new THREE.Vector3() }, uLampCol: { value: new THREE.Color(1.0, 0.62, 0.3) },
  uWinPos: { value: new THREE.Vector3() }, uWinDir: { value: new THREE.Vector3(0.12, 0.5, -0.86).normalize() }, uWinCol: { value: new THREE.Color(1.0, 0.9, 0.7) },
  uAmbA: { value: new THREE.Color(0.58, 0.52, 0.46) }, uAmbB: { value: new THREE.Color(0.34, 0.27, 0.22) },
};

const PARS = /* glsl */`
uniform vec3 uLamp, uLampCol, uWinPos, uWinDir, uWinCol, uAmbA, uAmbB; uniform float uEmit, uWrap;
varying vec3 vHN, vHW;
vec3 homeLight() {
  vec3 N = normalize(vHN); if (!gl_FrontFacing) N = -N;
  vec3 amb = mix(uAmbB, uAmbA, N.y * 0.5 + 0.5);
  float wd = distance(vHW, uWinPos), wl = pow(max(dot(N, uWinDir) * (0.5 + 0.5 * uWrap) + (0.5 - 0.5 * uWrap), 0.0), 1.4) / (1.0 + wd * wd * 0.09);
  vec3 toL = uLamp - vHW; float dl = length(toL), ll = (max(dot(N, toL / dl), 0.0) * 0.7 + 0.3) / (1.0 + dl * dl * 1.5);
  return amb + uWinCol * wl * 1.8 + uLampCol * ll * 1.4 + vec3(uEmit);
}`;

export interface HomeOpts { tint?: number; vertexColors?: boolean; side?: THREE.Side; alphaTest?: number; emit?: number; wrap?: number }

/** one material of the home; `emit` makes it glow by itself (paper lamp), `wrap` softens the light round the form (skin, cloth) */
export function homeMat(map: THREE.Texture | null, o: HomeOpts = {}): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map, color: o.tint ?? 0xffffff, vertexColors: o.vertexColors ?? false, side: o.side ?? THREE.FrontSide, alphaTest: o.alphaTest ?? 0, fog: false });
  const emit = { value: o.emit ?? 0 }, wrap = { value: o.wrap ?? 0.2 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, homeLight, { uEmit: emit, uWrap: wrap });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHN, vHW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHN = normalize(mat3(modelMatrix) * normal); vHW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('reflectedLight.indirectDiffuse *= diffuseColor.rgb;', 'reflectedLight.indirectDiffuse *= diffuseColor.rgb * homeLight();');
  };
  m.customProgramCacheKey = () => 'home';
  return m;
}

type V = [number, number, number];
interface Acc { p: number[]; n: number[]; u: number[]; c: number[]; i: number[] }

/** collects rectangles, boxes and ready-made geometry by material key and merges each key into one mesh (few draw calls) */
export class Mesher {
  private acc = new Map<string, Acc>();
  private of(key: string): Acc { let a = this.acc.get(key); if (!a) { a = { p: [], n: [], u: [], c: [], i: [] }; this.acc.set(key, a); } return a; }

  /** a rectangle from `o` spanned by `u` and `v` (its front is u x v); `tex`: metres per texture repeat (one number or [across, up]); `shade` bakes darkness into the vertices */
  quad(key: string, o: V, u: V, v: V, sa = 1, sb = 1, tex: number | [number, number] = 1, shade?: (x: number, y: number, z: number) => number): this {
    sa = Math.max(1, Math.round(sa)); sb = Math.max(1, Math.round(sb));                          // whole cells only: a fractional count tears the sheet into slanted flaps and leaves it short of its far edge
    const a = this.of(key), base = a.p.length / 3, lu = Math.hypot(...u), lv = Math.hypot(...v), [tu, tv] = Array.isArray(tex) ? tex : [tex, tex];
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], nl = Math.hypot(nx, ny, nz) || 1;
    for (let j = 0; j <= sb; j++) for (let i = 0; i <= sa; i++) {
      const s = i / sa, t = j / sb, x = o[0] + u[0] * s + v[0] * t, y = o[1] + u[1] * s + v[1] * t, z = o[2] + u[2] * s + v[2] * t, k = shade ? shade(x, y, z) : 1;
      a.p.push(x, y, z); a.n.push(nx / nl, ny / nl, nz / nl); a.u.push((lu * s) / tu, (lv * t) / tv); a.c.push(k, k, k);
    }
    for (let j = 0; j < sb; j++) for (let i = 0; i < sa; i++) { const p = base + j * (sa + 1) + i, q = p + 1, r = p + sa + 2, w = p + sa + 1; a.i.push(p, q, r, p, r, w); }
    return this;
  }
  /** an axis-aligned box; the bottom is darker than the sides and the sides darker than the top */
  box(key: string, cx: number, cy: number, cz: number, w: number, h: number, d: number, tex: number | [number, number] = 0.6, k = 1): this {
    const x = w / 2, y = h / 2, z = d / 2, up = (s: number) => () => s * k;
    return this.quad(key, [cx + x, cy - y, cz + z], [0, 0, -d], [0, h, 0], 1, 1, tex, up(0.86)).quad(key, [cx - x, cy - y, cz - z], [0, 0, d], [0, h, 0], 1, 1, tex, up(0.8))
      .quad(key, [cx - x, cy + y, cz + z], [w, 0, 0], [0, 0, -d], 1, 1, tex, up(1)).quad(key, [cx - x, cy - y, cz - z], [w, 0, 0], [0, 0, d], 1, 1, tex, up(0.5))
      .quad(key, [cx - x, cy - y, cz + z], [w, 0, 0], [0, h, 0], 1, 1, tex, up(0.9)).quad(key, [cx + x, cy - y, cz - z], [-w, 0, 0], [0, h, 0], 1, 1, tex, up(0.84));
  }
  /** ready-made geometry (position, normal, uv), moved and scaled; `k` darkens it */
  geo(key: string, g: THREE.BufferGeometry, at: V = [0, 0, 0], scale: V = [1, 1, 1], k = 1, rotY = 0): this {
    const a = this.of(key), base = a.p.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, c = Math.cos(rotY), s = Math.sin(rotY);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i) * scale[0], y = P.getY(i) * scale[1], z = P.getZ(i) * scale[2];
      a.p.push(at[0] + x * c + z * s, at[1] + y, at[2] - x * s + z * c);
      const nx = N.getX(i) / scale[0], ny = N.getY(i) / scale[1], nz = N.getZ(i) / scale[2], nl = Math.hypot(nx, ny, nz) || 1;
      a.n.push((nx * c + nz * s) / nl, ny / nl, (-nx * s + nz * c) / nl); a.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); a.c.push(k, k, k);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) a.i.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) a.i.push(base + i);
    g.dispose(); return this;
  }
  build(mats: Record<string, THREE.Material>): THREE.Group {
    const grp = new THREE.Group();
    for (const [key, a] of this.acc) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(a.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(a.c, 3));
      g.setIndex(a.i); const m = new THREE.Mesh(g, mats[key]); m.name = `home-${key}`; m.matrixAutoUpdate = false; grp.add(m);
    }
    this.acc.clear(); return grp;
  }
}
