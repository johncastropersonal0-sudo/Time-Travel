import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Depth of field for photo mode: what is in the middle of the picture is sharp, the rest blurs with its distance from there. Reads the depth the AO pass
 * has drawn; 32 taps on a golden spiral, on the linear picture, so lamps open into discs. The pass exists only while photo mode asks for it.
 */
export function makeDepthBlur(): { pass: ShaderPass; update(camera: THREE.PerspectiveCamera, depth: THREE.Texture | null, aspect: number): void } {
  const pass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, tDepth: { value: null as THREE.Texture | null }, uNF: { value: new THREE.Vector2() }, uAspect: { value: 1 }, uMax: { value: 0.013 } },
    vertexShader: `uniform sampler2D tDepth; uniform vec2 uNF; varying vec2 vUv; flat out float vFocus; float lin(float d) { return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
void main() { vUv = uv; float f = 0.0; for (int i = 0; i < 5; i++) { vec2 o = i == 0 ? vec2(0.0) : 0.02 * vec2(float(i % 2 * 2 - 1), float(i / 3 * 2 - 1)); f += 1.0 / lin(texture2D(tDepth, vec2(0.5) + o).x); } vFocus = 5.0 / f; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform vec2 uNF; uniform float uAspect, uMax; varying vec2 vUv; flat in float vFocus; float lin(float d) { return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
float coc(float z) { return clamp(abs(1.0 - vFocus / z) * (z < vFocus ? 0.8 : 1.15) - 0.06, 0.0, 1.0); }
void main() { float z0 = lin(texture2D(tDepth, vUv).x), c0 = coc(z0); vec3 sum = texture2D(tDiffuse, vUv).rgb; float w = 1.0; float n = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
  for (int i = 1; i <= 32; i++) { float r = sqrt((float(i) - 0.5) / 32.0), a = float(i) * 2.39996 + n * 6.283; vec2 uv = vUv + vec2(cos(a) / uAspect, sin(a)) * r * uMax; float z = lin(texture2D(tDepth, uv).x), c = coc(z); if (z > z0 + 0.4) c = min(c, c0); float k = smoothstep(r - 0.12, r + 0.02, c); sum += min(texture2D(tDiffuse, uv).rgb, vec3(12.0)) * k; w += k; }
  gl_FragColor = vec4(sum / w, 1.0); }`,
  }); pass.enabled = false;
  return { pass, update: (camera, depth, aspect) => { const u = pass.uniforms; u.tDepth.value = depth; u.uNF.value.set(camera.near, camera.far); u.uAspect.value = aspect; } };
}
