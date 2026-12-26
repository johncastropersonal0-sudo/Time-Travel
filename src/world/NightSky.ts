import * as THREE from 'three';

/** what the sky dome needs besides three.js' own daylight: cloud grey, dusk floor, and the night (moon, stars, the band of the Milky Way, which is bright over 2126) */
export const skyUniforms = {
  uOvercast: { value: 0 }, uDusk: { value: 0 }, uNight: { value: 0 }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uBand: { value: 0.3 }, uSkyTime: { value: 0 },
};

export function patchSky(mat: THREE.ShaderMaterial): void {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, skyUniforms);
    sh.fragmentShader = /* glsl */`uniform float uOvercast, uDusk, uNight, uBand, uSkyTime; uniform vec3 uMoon;
float nsHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float nsNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(nsHash(i), nsHash(i + vec3(1,0,0)), f.x), mix(nsHash(i + vec3(0,1,0)), nsHash(i + vec3(1,1,0)), f.x), f.y), mix(mix(nsHash(i + vec3(0,0,1)), nsHash(i + vec3(1,0,1)), f.x), mix(nsHash(i + vec3(0,1,1)), nsHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec3 nightSky(vec3 d) {
  float up = smoothstep(-0.02, 0.18, d.y), open = up * (1.0 - 0.92 * uOvercast);
  float b = dot(d, normalize(vec3(0.62, 0.38, -0.68))) + 0.1 * (nsNoise(d * 4.0) - 0.5), band = exp(-b * b * 26.0) * (0.35 + 0.9 * nsNoise(d * 9.0)) * (1.0 - 0.55 * smoothstep(0.45, 0.8, nsNoise(d * 6.0 + 4.0)));
  vec3 q = d * 95.0, id = floor(q); float h = nsHash(id);
  float s = step(0.965 - 0.05 * band * uBand, h) * smoothstep(0.42, 0.0, length(fract(q) - 0.5 - 0.2 * (vec3(h, nsHash(id + 9.0), nsHash(id + 5.0)) - 0.5)));
  s *= (0.25 + 1.6 * pow(nsHash(id + 2.0), 6.0)) * (0.85 + 0.15 * sin(uSkyTime * 2.0 + h * 900.0));
  vec3 c = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.86, 0.7), nsHash(id + 7.0)) * s * 1.7 + vec3(0.11, 0.13, 0.22) * band * uBand + vec3(0.10, 0.05, 0.09) * band * band * uBand;
  float m = dot(d, uMoon), disc = smoothstep(0.99973, 0.99979, m);
  vec3 face = vec3(1.0, 0.97, 0.88) * (1.0 - 0.42 * smoothstep(0.4, 0.75, nsNoise(d * 130.0)));
  c = mix(c, face * 1.75, disc) + vec3(0.55, 0.62, 0.8) * (0.16 * pow(max(m, 0.0), 900.0) + 0.05 * pow(max(m, 0.0), 60.0));
  return c * open;
}
` + sh.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', /* glsl */`float ovL = dot(texColor, vec3(0.3, 0.55, 0.15)); texColor = mix(texColor, vec3(0.6, 0.65, 0.72) * clamp(ovL * 0.8, 0.0, 0.85), uOvercast);
			vec3 skD = normalize(vWorldPosition - cameraPosition); float duH = clamp(skD.y, 0.0, 1.0); texColor = max(texColor, uDusk * mix(vec3(0.16, 0.19, 0.42), vec3(0.03, 0.045, 0.15), sqrt(duH)));
			if (uNight > 0.01) texColor += nightSky(skD) * uNight * uNight;
			gl_FragColor = vec4( texColor, 1.0 );`);
  };
}
