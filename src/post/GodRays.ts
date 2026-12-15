import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Crepuscular rays: a 56-tap radial blur of the bright (sky / sunlit) parts of the HDR frame towards the sun's
 * screen position. Occluders (trunks, canopy, roofs) are dark in that buffer, so shafts appear exactly where
 * sunlight leaks through the forest. Runs in linear HDR before bloom/tone mapping.
 */
export function makeGodRaysPass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uSunUV: { value: new THREE.Vector2(0.5, 0.7) },
      uVis: { value: 1 },
      uTint: { value: new THREE.Color(1.0, 0.8, 0.52) },
      uStrength: { value: 0.24 },
      uDensity: { value: 0.92 },
      uDecay: { value: 0.965 },
      uThreshold: { value: 1.7 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse; uniform vec2 uSunUV; uniform float uVis, uStrength, uDensity, uDecay, uThreshold, uTime;
      uniform vec3 uTint; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec4 base = texture2D(tDiffuse, vUv);
        vec2 delta = (vUv - uSunUV) * (uDensity / 40.0);
        vec2 c = vUv - delta * hash(vUv * 913.0 + uTime);
        float w = 1.0; vec3 acc = vec3(0.0);
        for (int i = 0; i < 40; i++) {
          c -= delta;
          vec3 s = min(texture2D(tDiffuse, clamp(c, 0.001, 0.999)).rgb, vec3(3.0)); // clamp: the sky disc is far above display range
          float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
          acc += s * smoothstep(uThreshold, uThreshold + 1.6, l) * w;
          w *= uDecay;
        }
        float fall = 1.0 - smoothstep(0.35, 1.5, distance(vUv, uSunUV)) * 0.55; // strongest around the sun
        vec3 shafts = acc / 40.0 * uTint * uStrength * uVis * fall;
        gl_FragColor = vec4(min(base.rgb + shafts, vec3(3.2)), base.a); // cap: the sky disc is far above display range
      }`,
  });
}

/** Warm golden-hour grade applied after tone mapping: teal-green shadows, golden highlights, saturation, vignette. */
export function makeGradePass(): ShaderPass {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uAspect: { value: 1 } },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse; uniform float uAspect; varying vec2 vUv;
      void main(){
        vec4 t = texture2D(tDiffuse, vUv);
        vec3 c = t.rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l), c, 1.1);
        c = min(c, vec3(0.8)) + (1.0 - exp(-(max(c, vec3(0.8)) - 0.8) * 5.0)) * 0.2; // soft highlight knee, no hard clip
        c *= mix(vec3(0.93, 1.01, 0.97), vec3(1.07, 1.0, 0.9), smoothstep(0.18, 0.85, l));
        vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
        c *= 1.0 - 0.34 * smoothstep(0.35, 1.05, length(q));
        gl_FragColor = vec4(c, t.a);
      }`,
  });
}

/** Caps HDR radiance (the sky disc is orders of magnitude above display range) so bloom doesn't flood the frame. */
export function makeClampPass(max: number): ShaderPass {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uMax: { value: max } },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform sampler2D tDiffuse; uniform float uMax; varying vec2 vUv;
      void main(){ vec4 t = texture2D(tDiffuse, vUv); gl_FragColor = vec4(min(t.rgb, vec3(uMax)), t.a); }`,
  });
}
