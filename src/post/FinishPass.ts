import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';

/**
 * The finishing look in ONE full-resolution pass: god rays, bloom, ACES tone mapping, sRGB and the golden-hour grade.
 *
 * These used to be four passes (a 40-tap ray march at full resolution, bloom blended over the frame, output, grade), each reading and
 * writing the whole HDR frame. Now the soft parts are computed small and everything is put together once:
 *  - shafts: 40-tap radial blur of the bright parts of the frame towards the sun, at half resolution (they are blurry by nature);
 *    skipped completely while the sun is behind the camera;
 *  - bloom: threshold + four blur levels starting at quarter resolution;
 *  - combine: frame + shafts (capped, the sky disc is far above display range) + bloom -> ACES -> sRGB -> grade and vignette;
 *  - `soft` (the blurred eyes of the opening) uses the same small targets for the whole picture instead of the bloom, so it costs nothing extra;
 *  - SMAA on the finished 8-bit picture (its helper buffers are 8-bit too: the half-float defaults only cost memory traffic).
 * Every target is cleared before it is drawn, so tile-based GPUs (Apple, mobile) never load its old contents.
 */
const VERT = /* glsl */`
precision highp float;
attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const raw = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string | number> = {}): THREE.RawShaderMaterial =>
  new THREE.RawShaderMaterial({ vertexShader: VERT, fragmentShader: 'precision highp float; varying vec2 vUv;\n' + fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });

/** blur radius in texels per bloom level */
const KERNELS = [10, 14, 18, 22];

function blurMaterial(radius: number): THREE.RawShaderMaterial {
  const sigma = radius / 3, c = Array.from({ length: radius }, (_, i) => 0.39894 * Math.exp(-0.5 * i * i / (sigma * sigma)) / sigma), off: number[] = [], wgt: number[] = [];
  for (let i = 1; i < radius; i += 2) { const a = c[i], b = c[i + 1] ?? 0; off.push((i * a + (i + 1) * b) / (a + b)); wgt.push(a + b); }   // two taps per bilinear fetch
  return raw(/* glsl */`
    uniform sampler2D tSrc; uniform vec2 uStep; uniform float uOff[N], uWgt[N];
    void main() {
      vec3 s = texture2D(tSrc, vUv).rgb * ${c[0].toFixed(6)};
      for (int i = 0; i < N; i++) { vec2 o = uStep * uOff[i]; s += (texture2D(tSrc, vUv + o).rgb + texture2D(tSrc, vUv - o).rgb) * uWgt[i]; }
      gl_FragColor = vec4(s, 1.0);
    }`, { tSrc: { value: null }, uStep: { value: new THREE.Vector2() }, uOff: { value: off }, uWgt: { value: wgt } }, { N: off.length });
}

export class FinishPass extends Pass {
  rays = true; bloom = true; grade = true;
  /** 0 sharp .. 20 very blurred. Going to or from 0 switches the bloom, so do it while the eyes are shut */
  soft = 0;
  readonly sun = { uv: new THREE.Vector2(0.5, 0.7), tint: new THREE.Color(1, 0.8, 0.52), visible: 1, strength: 0.24 };
  time = 0;
  /** colour grade: tint of the shadows and highlights, colour strength (LightingRig.grade) */
  tone = { lo: new THREE.Vector3(1.02, 0.95, 0.86), hi: new THREE.Vector3(1.12, 1, 0.8), sat: 1.24 };
  /** 0..1 lens flare of the sun, film grain, and how far red and blue drift apart (only during time travel) */
  flare = 0; grain = 0; split = 0;
  /** shimmer of hot air above the nearest lantern: place on the picture (0..1), size as a share of its height, strength; w = 0 is off */
  readonly haze = new THREE.Vector4(); hazeTime = 0;
  /** 0 .. 1: looking into a bright daytime sky; its glow then lies over the whole picture like fog, so the bloom is held back */
  veil = 0;
  /** the sun shafts are drawn at 1/n of the resolution (quality tier) */
  private raysDiv = 2; private size: [number, number] = [1, 1];
  setRays(on: boolean, div: number): void { this.rays = on; if (div !== this.raysDiv) { this.raysDiv = div; this.shafts.setSize(Math.max(1, Math.floor(this.size[0] / div)), Math.max(1, Math.floor(this.size[1] / div))); } }
  private quad = new FullScreenQuad();
  private shafts = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private levels = KERNELS.map(() => [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })));
  private glow = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private blur = KERNELS.map(blurMaterial);
  private ldr = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private smaa = new SMAAPass();
  private black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private shaftMat = raw(/* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 uSunUV; uniform float uStrength, uTime; uniform vec3 uTint;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 delta = (vUv - uSunUV) * (0.92 / 40.0), c = vUv - delta * hash(vUv * 913.0 + uTime);
      float w = 1.0; vec3 acc = vec3(0.0);
      for (int i = 0; i < 40; i++) {
        c -= delta;
        vec3 s = min(texture2D(tDiffuse, clamp(c, 0.001, 0.999)).rgb, vec3(3.0));
        acc += s * smoothstep(1.7, 3.3, dot(s, vec3(0.2126, 0.7152, 0.0722))) * w;
        w *= 0.965;
      }
      float fall = 1.0 - smoothstep(0.35, 1.5, distance(vUv, uSunUV)) * 0.55;   // strongest around the sun
      gl_FragColor = vec4(acc / 40.0 * uTint * uStrength * fall, 1.0);
    }`, { tDiffuse: { value: null }, uSunUV: { value: this.sun.uv }, uTint: { value: this.sun.tint }, uStrength: { value: 0 }, uTime: { value: 0 } });
  private bright = raw(/* glsl */`
    uniform sampler2D tDiffuse, tShafts; uniform float uCap, uFrom; uniform vec2 uTexel;
    vec3 bright(vec2 o) {
      vec3 c = min(texture2D(tDiffuse, vUv + o * uTexel).rgb + texture2D(tShafts, vUv + o * uTexel).rgb, vec3(uCap));
      return c * smoothstep(uFrom, uFrom + 0.01, dot(c, vec3(0.2126, 0.7152, 0.0722)));
    }
    void main() { gl_FragColor = vec4((bright(vec2(-1.0)) + bright(vec2(1.0)) + bright(vec2(-1.0, 1.0)) + bright(vec2(1.0, -1.0))) * 0.25, 1.0); }`,
    { tDiffuse: { value: null }, tShafts: { value: null }, uCap: { value: 3.2 }, uFrom: { value: 2 }, uTexel: { value: new THREE.Vector2() } });
  private combine = raw(/* glsl */`
    uniform sampler2D tDiffuse, tShafts, tGlow, tB0, tB1, tB2, tB3; uniform float uCap, uBloom, uGrade, uSat, uGrain, uSplit, uTime; uniform vec2 uSoft; uniform vec3 uLo, uHi, uTint; uniform vec4 uFlare, uHaze; uniform float uHazeT;
    float disc(vec2 p, vec2 at, float r, float soft) { return smoothstep(r, r * soft, length(p - at)); }
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    void main() {
      vec2 at = vUv;
      if (uHaze.w > 0.0) {
        vec2 q = (vUv - uHaze.xy) * vec2(uFlare.z, 1.0) / uHaze.z; float m = smoothstep(1.0, 0.2, abs(q.x)) * smoothstep(0.0, 0.5, q.y) * smoothstep(3.4, 0.8, q.y) * uHaze.w * uHaze.z;
        if (m > 0.0) at += vec2(sin(q.y * 9.0 - uHazeT * 6.0 + sin(q.x * 5.0)), 0.6 * cos(q.y * 7.0 - uHazeT * 5.0 + q.x * 4.0)) * m * 0.028;
      }
      vec4 t = texture2D(tDiffuse, at);
      if (uSplit > 0.0) { vec2 o = (vUv - 0.5) * uSplit; t.r = texture2D(tDiffuse, vUv + o).r; t.b = texture2D(tDiffuse, vUv - o).b; }
      vec3 c = min(t.rgb + texture2D(tShafts, vUv).rgb, vec3(uCap));
      c += (texture2D(tGlow, vUv).rgb + texture2D(tB0, vUv).rgb + texture2D(tB1, vUv).rgb + texture2D(tB2, vUv).rgb + texture2D(tB3, vUv).rgb) * uBloom;
      if (uSoft.x > 0.0) c = mix(c, mix(texture2D(tB0, vUv).rgb, texture2D(tB1, vUv).rgb, uSoft.y), uSoft.x);
      if (uFlare.w > 0.0) { // ghosts of the sun on the line through the middle of the picture; the blurred picture tells whether something stands in front of it
        float seen = smoothstep(0.25, 1.6, dot(texture2D(tB1, uFlare.xy).rgb, vec3(0.333))) * uFlare.w;
        if (seen > 0.0) {
          vec2 asp = vec2(uFlare.z, 1.0), p = (vUv - 0.5) * asp, s = (uFlare.xy - 0.5) * asp; float ring = length(p - s);
          vec3 f = vec3(1.0, 0.55, 0.25) * disc(p, -0.35 * s, 0.07, 0.5) * 0.5 + vec3(0.5, 0.8, 0.45) * disc(p, -0.72 * s, 0.035, 0.6) * 0.7 + vec3(0.45, 0.6, 1.0) * disc(p, -1.25 * s, 0.12, 0.75) * 0.35;
          f += vec3(1.0, 0.7, 0.4) * smoothstep(0.03, 0.0, abs(ring - 0.34)) * 0.12;
          c += f * uTint * seen * 0.09;
        }
      }
      c = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.0)).rgb;
      // warm golden-hour grade: teal-green shadows, golden highlights, saturation, soft highlight knee, vignette
      vec3 g = c; float l = dot(g, vec3(0.299, 0.587, 0.114));
      g = mix(vec3(l), g, uSat);
      g = min(g, vec3(0.8)) + (1.0 - exp(-(max(g, vec3(0.8)) - 0.8) * 5.0)) * 0.2;
      g *= mix(uLo, uHi, smoothstep(0.15, 0.8, l));              // warm throughout (brown-amber shadows, golden highlights): the benchmark photos glow orange, not green
      g *= 1.0 - 0.34 * smoothstep(0.35, 1.05, distance(vUv, vec2(0.5)));
      c = mix(c, g, uGrade);
      if (uGrain > 0.0) c += (fract(sin(dot(floor(gl_FragCoord.xy * 0.75), vec2(12.9898, 78.233)) + uTime * 61.0) * 43758.5453) - 0.5) * uGrain * (0.075 - 0.045 * l);
      gl_FragColor = vec4(c, t.a);
    }`, {
    tDiffuse: { value: null }, tShafts: { value: null }, tGlow: { value: null }, tB0: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null },
    uCap: { value: 3.2 }, uBloom: { value: 0 }, uSoft: { value: new THREE.Vector2() }, uGrade: { value: 1 }, toneMappingExposure: { value: 1 },
    uSat: { value: 1.24 }, uLo: { value: this.tone.lo }, uHi: { value: this.tone.hi }, uGrain: { value: 0 }, uSplit: { value: 0 }, uTime: { value: 0 }, uTint: { value: this.sun.tint }, uFlare: { value: new THREE.Vector4() }, uHaze: { value: this.haze }, uHazeT: { value: 0 },
  });

  constructor() {
    super(); this.black.needsUpdate = true;
    const { _edgesRT, _weightsRT } = this.smaa as unknown as Record<'_edgesRT' | '_weightsRT', THREE.WebGLRenderTarget>;
    _edgesRT.texture.type = _weightsRT.texture.type = THREE.UnsignedByteType;
  }

  /** `w`, `h` are drawing-buffer pixels (the composer already applies the pixel ratio) */
  override setSize(w: number, h: number): void {
    this.ldr.setSize(w, h); this.smaa.setSize(w, h);
    this.size = [w, h]; this.shafts.setSize(Math.max(1, Math.floor(w / this.raysDiv)), Math.max(1, Math.floor(h / this.raysDiv)));
    this.levels.forEach((pair, i) => { const k = 4 << i; for (const t of pair) t.setSize(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k))); });
    this.glow.setSize(this.levels[0][0].width, this.levels[0][0].height);
    this.bright.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  private draw(r: THREE.WebGLRenderer, mat: THREE.RawShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat; r.setRenderTarget(target); this.quad.render(r);
  }

  override render(r: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, dt: number, mask: boolean): void {
    const amount = this.rays ? this.sun.strength * this.sun.visible : 0, cap = this.rays ? 3.2 : 1e4;
    let shafts: THREE.Texture = this.black;
    if (amount > 1e-3) {
      const u = this.shaftMat.uniforms; u.tDiffuse.value = read.texture; u.uStrength.value = amount; u.uTime.value = this.time;
      this.draw(r, this.shaftMat, this.shafts); shafts = this.shafts.texture;
    }
    const c = this.combine.uniforms;
    const soft = this.soft > 0; c.uSoft.value.set(Math.min(1, this.soft / 6), Math.min(1, Math.max(0, (this.soft - 6) / 14)));
    if (this.bloom || soft) {
      const b = this.bright.uniforms; b.tDiffuse.value = read.texture; b.tShafts.value = shafts; b.uCap.value = soft ? 3.2 : cap; b.uFrom.value = soft ? -1 : 2;
      this.draw(r, this.bright, this.glow); c.tGlow.value = this.glow.texture;
      let src = this.glow;
      this.levels.forEach(([h, v], i) => {
        const m = this.blur[i], u = m.uniforms;
        u.tSrc.value = src.texture; u.uStep.value.set(1 / h.width, 0); this.draw(r, m, h);
        u.tSrc.value = h.texture; u.uStep.value.set(0, 1 / h.height); this.draw(r, m, v);
        src = v; c[`tB${i}`].value = v.texture;
      });
      c.uBloom.value = soft ? 0 : 0.324 * (1 - 0.72 * this.veil);
    } else { c.uBloom.value = 0; c.tGlow.value = c.tB0.value = c.tB1.value = c.tB2.value = c.tB3.value = this.black; }
    c.uHazeT.value = this.hazeTime; c.uSat.value = this.tone.sat; c.uGrain.value = this.grain; c.uSplit.value = this.split; c.uTime.value = this.time;
    const at = this.sun.uv; c.uFlare.value.set(at.x, at.y, this.size[0] / this.size[1], this.bloom && !soft && at.x > 0 && at.x < 1 && at.y > 0 && at.y < 1 ? this.flare * this.sun.visible : 0);
    c.tDiffuse.value = read.texture; c.tShafts.value = shafts; c.uCap.value = cap; c.uGrade.value = this.grade ? 1 : 0; c.toneMappingExposure.value = r.toneMappingExposure;
    this.draw(r, this.combine, this.ldr);
    this.smaa.renderToScreen = this.renderToScreen; this.smaa.render(r, write, this.ldr, dt, mask);
  }

  override dispose(): void {
    this.shafts.dispose(); this.glow.dispose(); this.ldr.dispose(); this.smaa.dispose(); this.black.dispose(); this.quad.dispose();
    for (const t of this.levels.flat()) t.dispose();
    for (const m of [...this.blur, this.shaftMat, this.bright, this.combine]) m.dispose();
  }
}
