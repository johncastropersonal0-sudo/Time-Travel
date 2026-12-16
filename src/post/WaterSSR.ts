import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Screen-space reflections for the pond. A real ray march against the scene depth buffer (supplied by the AO pass, which
 * already renders the opaque scene with a depth texture), not a fake:
 *  1. for every pixel the camera ray is intersected analytically with the water plane (inside the pond circle); pixels
 *     whose scene depth is nearer than the water (bridge, curb, fish-keepers' rocks...) are skipped;
 *  2. the water normal comes from the same sine-wave gradients as the water shader (wind ripples);
 *  3. the mirrored ray is marched in view space for 32 steps (growing step length, ~130 m reach) and refined by 4 bisection
 *     steps; a hit needs the ray to pass behind the depth buffer by less than a thickness that grows with distance;
 *  4. the colour found at the hit pixel is mixed in with a Schlick Fresnel weight and faded near the screen edges.
 * Rays that leave the screen or never hit keep the water's own environment-map reflection. Runs on linear HDR, before bloom.
 * Only enabled near the pond (the caller toggles `enabled`), so it costs nothing elsewhere.
 */
export interface WaterSSR { pass: ShaderPass; update(camera: THREE.PerspectiveCamera, centre: THREE.Vector3, radius: number, time: number, wind: number, depth: THREE.Texture | null): void }

export function makeWaterSSR(): WaterSSR {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, tDepth: { value: null as THREE.Texture | null },
      uProjInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() },
      uView: { value: new THREE.Matrix4() }, uViewInv: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() }, uCenter: { value: new THREE.Vector3() },
      uRadius: { value: 5.5 }, uTime: { value: 0 }, uWind: { value: 0.3 },
    },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse, tDepth; uniform mat4 uProjInv, uProj, uView, uViewInv;
      uniform vec3 uCamPos, uCenter; uniform float uRadius, uTime, uWind; varying vec2 vUv;
      vec3 viewAt(vec2 uv, float d){ vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
      // height-gradient of a few directional sine waves: the same family the water shader uses for its wind ripples
      vec2 waveGrad(vec2 p, float t){
        vec2 g = vec2(0.0);
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          vec2 d = normalize(vec2(sin(fi * 2.1 + 0.6), cos(fi * 1.7 + 0.2)));
          float k = 1.7 + fi * 2.4, a = 0.011 - fi * 0.0024;
          g += d * a * k * cos(dot(d, p) * k + t * (0.8 + 0.35 * fi)) * (0.6 + uWind);
        }
        return g;
      }
      void main(){
        vec4 base = texture2D(tDiffuse, vUv);
        gl_FragColor = base;
        vec3 vp = viewAt(vUv, 1.0);
        vec3 dirW = normalize((uViewInv * vec4(normalize(vp), 0.0)).xyz);
        if (dirW.y > -0.003) return;
        float t = (uCenter.y - uCamPos.y) / dirW.y;
        if (t < 0.0) return;
        vec3 P = uCamPos + dirW * t;
        vec2 dc = P.xz - uCenter.xz;
        if (dot(dc, dc) > uRadius * uRadius) return;
        vec3 pv = (uView * vec4(P, 1.0)).xyz;
        float sceneD = texture2D(tDepth, vUv).x;
        if (-viewAt(vUv, sceneD).z < -pv.z - 0.06) return;          // something solid is in front of the water here
        vec2 gr = waveGrad(P.xz * 1.0, uTime);
        vec3 n = normalize(vec3(-gr.x * 1.6, 1.0, -gr.y * 1.6));
        float cosV = clamp(dot(-dirW, n), 0.0, 1.0);
        float fres = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
        vec3 R = reflect(dirW, n);
        if (R.y < 0.02) return;
        vec3 rv = normalize((uView * vec4(R, 0.0)).xyz);
        vec3 pos = pv + rv * 0.05;
        float stepL = 0.12;
        vec2 hit = vec2(-1.0); float conf = 0.0; vec3 prev = pos;
        for (int i = 0; i < 32; i++) {
          prev = pos; pos += rv * stepL; stepL *= 1.18;
          if (pos.z > -0.12) break;
          vec4 c = uProj * vec4(pos, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
          float sd = -viewAt(uv, texture2D(tDepth, uv).x).z;
          float rd = -pos.z;
          if (rd > sd && rd - sd < 0.5 + 0.07 * rd) {
            vec3 a = prev, b = pos;                                  // bisection refine
            for (int j = 0; j < 4; j++) {
              vec3 m = 0.5 * (a + b); vec4 cm = uProj * vec4(m, 1.0); vec2 um = cm.xy / cm.w * 0.5 + 0.5;
              if (-m.z > -viewAt(um, texture2D(tDepth, um).x).z) b = m; else a = m;
            }
            vec4 ch = uProj * vec4(b, 1.0); hit = ch.xy / ch.w * 0.5 + 0.5;
            vec2 e = min(hit, 1.0 - hit);
            conf = smoothstep(0.0, 0.12, min(e.x, e.y));
            break;
          }
        }
        if (conf <= 0.0) return;
        vec3 rc = texture2D(tDiffuse, hit).rgb;
        float w = clamp(fres * 1.6 + 0.16, 0.0, 0.9) * conf;
        gl_FragColor = vec4(mix(base.rgb, rc * 1.05, w), base.a);
      }`,
  });
  pass.enabled = false;
  const u = pass.uniforms;
  return {
    pass,
    update(camera, centre, radius, time, wind, depth): void {
      camera.updateMatrixWorld();
      (u.uProjInv.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
      (u.uProj.value as THREE.Matrix4).copy(camera.projectionMatrix);
      (u.uView.value as THREE.Matrix4).copy(camera.matrixWorldInverse);
      (u.uViewInv.value as THREE.Matrix4).copy(camera.matrixWorld);
      (u.uCamPos.value as THREE.Vector3).copy(camera.position);
      (u.uCenter.value as THREE.Vector3).copy(centre);
      u.uRadius.value = radius * 0.98; u.uTime.value = time; u.uWind.value = wind; u.tDepth.value = depth;
    },
  };
}
