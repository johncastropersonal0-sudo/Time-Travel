import { ShaderChunk } from 'three';

/**
 * Height fog for the Reclaimed Future, shared by every fogged material.
 *
 * Built-in materials only receive `fogColor` and `fogDensity`, so the height-fog amount travels in the integer part of the density
 * (a real density is always far below 1). Amount 0 leaves the density untouched and takes three.js' original code path, so the
 * other eras render exactly as before.
 *
 * With the amount above 0 the flat exponential-squared fog (which turned everything past ~300 m into one solid colour) is replaced by
 *  - aerial perspective: a thin haze that grows steadily with distance and cools in colour, and
 *  - ground mist: density falls off exponentially with height above the valley floor, integrated analytically along the view ray,
 *    so it pools in the valley and between the buildings while towers, ridges and the viewpoints stand clear of it.
 */
const STEPS = 64;
export const packFogDensity = (density: number, heightAmount: number): number =>
  heightAmount > 0 ? Math.round(heightAmount * STEPS) + Math.min(density, 0.99) : density;

// lit materials rebuild the view ray (world axes) and view depth from the view position they already pass; the rest share one varying
ShaderChunk.fog_pars_vertex = /* glsl */`
#if defined(STANDARD) || defined(LAMBERT) || defined(PHONG) || defined(TOON)
  #define FOG_FROM_VIEW
#endif
#if defined(USE_FOG) && !defined(FOG_FROM_VIEW)
  varying vec4 vFogRay;
#endif`;
ShaderChunk.fog_vertex = /* glsl */`
#if defined(USE_FOG) && !defined(FOG_FROM_VIEW)
  vFogRay = vec4(transpose(mat3(viewMatrix)) * mvPosition.xyz, -mvPosition.z);
#endif`;
ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  #if defined(STANDARD) || defined(LAMBERT) || defined(PHONG) || defined(TOON)
    #define vFogRay vec4(-(vec4(vViewPosition, 0.0) * viewMatrix).xyz, vViewPosition.z)
  #else
    varying vec4 vFogRay;
  #endif
  #ifdef FOG_EXP2
    uniform float fogDensity;
    // share of a surface that shows through the air: thick fog as before up to about 160 m, then a long clear tail, so far hills keep a trace of their colour; gone in fog and heavy rain
    float farAir(float dens, float d) { return max(exp(-dens * dens * d * d), 0.72 * smoothstep(0.0085, 0.0045, dens) * exp(-0.13 * dens * d)); }
    const float HF_FLOOR = -14.0, HF_SCALE = 1.0 / 17.0;
    void heightFog(inout vec3 col, vec4 ray) {
      float amt = floor(fogDensity) / ${STEPS}.0, dens = fract(fogDensity);
      float flatFog = 1.0 - exp(-dens * dens * ray.w * ray.w);
      float dist = length(ray.xyz), dy = clamp(ray.y * HF_SCALE, -40.0, 40.0);
      float along = abs(dy) < 1e-3 ? 1.0 : (1.0 - exp(-dy)) / dy;
      float mist = exp(-max(cameraPosition.y - HF_FLOOR, 0.0) * HF_SCALE) * along;
      vec2 wp = cameraPosition.xz + ray.xz;
      mist *= 1.0 + 0.45 * sin(wp.x * 0.013 + 1.3) * sin(wp.y * 0.011) + 0.25 * sin(wp.x * 0.031 - wp.y * 0.024);   // banks of mist, not an even sheet
      float f = 1.0 - exp(-dens * (dist * (0.095 + 0.38 * mist) + 20.0 * (1.0 - exp(-dist / 90.0))));                   // the last term keeps the soft air inside the forest
      vec3 air = fogColor * mix(vec3(0.90, 0.93, 0.93), vec3(0.90, 0.88, 1.02), smoothstep(150.0, 1500.0, dist));
      col = mix(col, mix(fogColor, air, amt), mix(flatFog, f, amt));
    }
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    if (fogDensity < 1.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(vec3(1.0), vec3(0.93, 0.97, 1.07), smoothstep(140.0, 1100.0, vFogRay.w)), 1.0 - farAir(fogDensity, vFogRay.w));   // far hills turn a little bluer
    else heightFog(gl_FragColor.rgb, vFogRay);
  #else
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogRay.w));
  #endif
#endif`;
