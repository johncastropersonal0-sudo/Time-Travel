import * as THREE from 'three';
import { sharedUniforms } from '../materials/Weathering';

/**
 * Pond water. A MeshStandardMaterial (so it gets the scene's HDR environment reflections, fog and tone mapping for free)
 * patched with custom GLSL:
 *  - layered sine / Gerstner-style wave normals plus two scrolling noise-normal layers (wind ripples);
 *  - rain-droplet ripple rings when uWetness > 0.3 (analytic ring gradients, three offset cell layers);
 *  - Schlick Fresnel (alpha and planar-reflection weight) and Beer-Lambert depth absorption (alpha and tint from the local depth);
 *  - the yin-yang layout of the pond: the "yang" half is deep and dark jade, the "yin" half is shallow and bright;
 *  - optional real-time PLANAR reflection (a mirrored camera rendered to a half-resolution target), blended by Fresnel.
 * Mode `env` skips the planar texture and relies on the environment cube/PMREM map only: that is the stable fallback.
 */
export class Water {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly u = {
    uRainRipple: { value: 0 },
    uPlanar: { value: 0 },
    uReflTex: { value: null as THREE.Texture | null },
    uTexMat: { value: new THREE.Matrix4() },
    uRadius: { value: 5.5 },
    uAbs: { value: new THREE.Vector3(0.9, 0.28, 0.45) },
  };

  constructor(radius: number) {
    this.u.uRadius.value = radius;
    const g = new THREE.CircleGeometry(radius, 96); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: 0x1f4a44, roughness: 0.03, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.25 });
    m.customProgramCacheKey = () => 'pond-water';
    const u = this.u;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u, { uTime: sharedUniforms.uTime, uWetness: sharedUniforms.uWetness, uEraA: sharedUniforms.uEraA, uEraB: sharedUniforms.uEraB, uEraMix: sharedUniforms.uEraMix, uWind: sharedUniforms.uWind });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWLocal; varying vec3 vWWorld;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWLocal = position; vWWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWLocal; varying vec3 vWWorld;
uniform float uTime, uWetness, uRainRipple, uPlanar, uRadius, uEraA, uEraB, uEraMix, uWind;
uniform sampler2D uReflTex; uniform mat4 uTexMat; uniform vec3 uAbs;
float wh21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 wh22(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float wvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(wh21(i), wh21(i+vec2(1,0)), f.x), mix(wh21(i+vec2(0,1)), wh21(i+vec2(1,1)), f.x), f.y); }
// gradient of a sum of directional sine waves (Gerstner-like crests): returns d(height)/d(x,z)
vec2 wsineGrad(vec2 p, float t){
  vec2 g = vec2(0.0);
  float a[4]; a[0] = 0.010; a[1] = 0.007; a[2] = 0.0045; a[3] = 0.003;
  float k[4]; k[0] = 1.7; k[1] = 2.9; k[2] = 5.3; k[3] = 8.7;
  vec2 d[4]; d[0] = vec2(0.8, 0.6); d[1] = vec2(-0.5, 0.86); d[2] = vec2(0.2, -0.98); d[3] = vec2(-0.9, -0.4);
  for (int i = 0; i < 4; i++) { float ph = dot(d[i], p) * k[i] + t * (0.8 + 0.35 * float(i)); g += d[i] * a[i] * k[i] * cos(ph) * (0.6 + uWind); }
  return g;
}
// rain rings: three offset cell layers, one drop per cell with a repeating life; returns height gradient
vec2 wrainGrad(vec2 p, float t, float amt){
  vec2 g = vec2(0.0);
  for (int L = 0; L < 3; L++) {
    float sz = 0.9 + 0.35 * float(L);
    vec2 q = p / sz + vec2(float(L) * 17.3, float(L) * 9.1), c = floor(q);
    vec2 r = wh22(c); vec2 center = c + 0.2 + 0.6 * r;
    float life = fract(t * (0.55 + 0.3 * wh21(c + 3.7)) + wh21(c));
    float rad = life * 0.6;
    vec2 dv = (q - center) * sz; float dist = length(dv);
    float rr = (dist - rad) * 22.0;
    float ring = exp(-rr * rr) * (1.0 - life);
    float gate = step(wh21(c + 11.0), amt);
    g += gate * (dv / max(dist, 1e-3)) * (-2.0 * rr * 22.0) * ring * 0.0016;
  }
  return g;
}
float wYin(vec2 q){ // 1 = yang half (deep), 0 = yin half (shallow); q in the unit disc
  float d1 = length(q - vec2(0.0, 0.5)), d2 = length(q - vec2(0.0, -0.5));
  float a = q.x >= 0.0 ? step(d1, 0.5) : 1.0 - step(d2, 0.5);
  if (d1 < 0.125) a = 0.0; if (d2 < 0.125) a = 1.0;
  return a;
}`)
        .replace('#include <normal_fragment_maps>', `
vec2 wp = vWWorld.xz;
vec2 wg = wsineGrad(wp, uTime);
wg += (vec2(wvn(wp * 1.9 + vec2(uTime * 0.05, uTime * 0.03)), wvn(wp * 1.9 + 17.0 + vec2(-uTime * 0.04, uTime * 0.05))) - 0.5) * 0.045 * (0.5 + uWind);
wg += (vec2(wvn(wp * 6.1 + vec2(uTime * 0.11, -uTime * 0.07)), wvn(wp * 6.1 + 9.0 + vec2(-uTime * 0.09, -uTime * 0.1))) - 0.5) * 0.02 * (0.5 + uWind);
float wRain = smoothstep(0.3, 0.9, uWetness) * uRainRipple;
if (wRain > 0.01) wg += wrainGrad(wp, uTime, wRain);
vec3 wNormalWS = normalize(vec3(-wg.x, 1.0, -wg.y));
normal = normalize((viewMatrix * vec4(wNormalWS, 0.0)).xyz);
float wCos = clamp(dot(normal, normalize(vViewPosition)), 0.04, 1.0);
float wFres = 0.02 + 0.98 * pow(1.0 - wCos, 5.0);
float wF3 = mix(step(2.5, uEraA), step(2.5, uEraB), uEraMix);
float wYang = wYin(vWLocal.xz / uRadius);
float wDepth = mix(0.32, 0.95, wYang) * (1.0 - 0.3 * wF3);
vec3 wAbs = uAbs * (1.0 + 1.8 * wF3);                                   // Beer-Lambert coefficients (red absorbs first): murky and green in the Reclaimed Future
vec3 wT = exp(-wAbs * wDepth / wCos);
float wClear = 1.0 - dot(wT, vec3(0.333));
vec3 wDeep = mix(vec3(0.020, 0.075, 0.062), vec3(0.030, 0.095, 0.05), wF3);
vec3 wShallow = mix(vec3(0.07, 0.19, 0.15), vec3(0.09, 0.2, 0.08), wF3);
diffuseColor.rgb = mix(wShallow, wDeep, wYang);
diffuseColor.a = clamp(0.30 + 0.62 * wClear + wFres, 0.0, 0.97);
roughnessFactor = mix(0.03, 0.12, wF3);`)
        .replace('#include <opaque_fragment>', `
{
  vec4 wpc = uTexMat * vec4(vWWorld, 1.0);
  vec2 wuv = wpc.xy / wpc.w + wNormalWS.xz * 0.05;
  vec3 wrc = texture2D(uReflTex, wuv).rgb;
  outgoingLight = mix(outgoingLight, wrc * 1.05, clamp(wFres * 1.6 + 0.16, 0.0, 0.9) * uPlanar);
}
#include <opaque_fragment>`);
    };
    this.material = m;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'pond-water'; this.mesh.renderOrder = 3; this.mesh.receiveShadow = true;
  }
}

/** Planar reflection: a mirrored camera renders the (reflect-layer) scene to a half-resolution target; shared by the pond. */
export class PlanarReflection {
  readonly target: THREE.WebGLRenderTarget;
  private cam = new THREE.PerspectiveCamera();
  private n = new THREE.Vector3(); private rp = new THREE.Vector3(); private view = new THREE.Vector3(); private tgt = new THREE.Vector3();
  private mirrorPos = new THREE.Vector3(); private rotM = new THREE.Matrix4();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  scale = 0.5;
  /** reflection layer: objects that should appear mirrored are enabled on it */
  static readonly LAYER = 1;

  constructor(w: number, h: number) {
    this.target = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), { type: THREE.HalfFloatType, samples: 0 });
    this.target.texture.generateMipmaps = false;
    this.cam.layers.set(PlanarReflection.LAYER);
  }
  resize(w: number, h: number): void { this.target.setSize(Math.max(2, Math.floor(w * this.scale)), Math.max(2, Math.floor(h * this.scale))); }

  /** render the mirrored view of `scene` across the horizontal plane y = planeY and write the texture matrix (same construction as three's Reflector) */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, planeY: number, texMat: THREE.Matrix4): void {
    this.n.set(0, 1, 0);
    this.rp.set(0, planeY, 0);
    this.mirrorPos.copy(this.rp).sub(camera.position).reflect(this.n).negate().add(this.rp);
    this.rotM.extractRotation(camera.matrixWorld);
    this.view.set(0, 0, -1).applyMatrix4(this.rotM).add(camera.position);
    this.tgt.copy(this.rp).sub(this.view).reflect(this.n).negate().add(this.rp);
    this.cam.position.copy(this.mirrorPos);
    this.cam.up.set(0, 1, 0).applyMatrix4(this.rotM).reflect(this.n);
    this.cam.lookAt(this.tgt);
    this.cam.fov = camera.fov; this.cam.aspect = camera.aspect; this.cam.near = camera.near; this.cam.far = Math.min(camera.far, 1200);
    this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    // texture matrix (as in three's Reflector): bias * projection * view
    texMat.copy(this.bias).multiply(this.cam.projectionMatrix).multiply(this.cam.matrixWorldInverse);
    const prevRT = renderer.getRenderTarget(), prevAuto = renderer.shadowMap.autoUpdate, prevNeeds = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, this.cam);
    renderer.setRenderTarget(prevRT);
    renderer.shadowMap.autoUpdate = prevAuto; renderer.shadowMap.needsUpdate = prevNeeds;
  }
  dispose(): void { this.target.dispose(); }
}
