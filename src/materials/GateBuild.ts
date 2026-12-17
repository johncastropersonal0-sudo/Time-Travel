import { GATE_BUILD } from '../packs/registry';

/**
 * Building a torii, as one pure function of "how far built" (0..1): pillars rise out of the ground, the tie beam is threaded through them
 * from the side, shimaki and kasagi are lowered on top, and the bare timber is lacquered. A gate that stands in only one of the two eras
 * of a time travel runs this function forward when time runs toward it and backward when time leaves it, so taking down is exactly building
 * in reverse, at any speed, and stopping or turning round half-way can never leave parts behind. Runs in the vertex shader; the CPU copy
 * below only places dust and sound. Timing comes from `gateBuild` in the journey pack.
 */
export const gateBuildUniform = { value: { x: GATE_BUILD.duration, y: GATE_BUILD.spread, z: GATE_BUILD.spreadMeters, w: GATE_BUILD.jitter } };

/** which step of the building a vertex belongs to (attribute aPart) */
export const PART = { none: -1, pillar: 0, nuki: 1, shimaki: 2, kasagi: 3 } as const;
/** [from, to] of each step within the building of one gate */
const STEP = [[0, 0.42], [0.36, 0.6], [0.52, 0.76], [0.66, 0.94]] as const;
/** moments at which something heavy lands: pillars seated, roof beam seated */
export const LANDING = [0.4, 0.92] as const;

const v2 = (i: number): string => `vec2(${STEP[i][0].toFixed(2)}, ${STEP[i][1].toFixed(2)})`;
/** needs uEraA, uEraB, uEraMix, uEraOrigin and the instance attribute aEraMask */
export const GATE_PROGRESS_GLSL = `
uniform vec4 uGateBuild;
float gbBit(float m, float i) { return mod(floor(m / exp2(i) + 0.01), 2.0); }
float gbProgress(float seed) {
  float a = gbBit(aEraMask, uEraA), b = gbBit(aEraMask, uEraB);
  if (a == b) return a;
  vec3 o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float k = b > 0.5 ? uEraMix : 1.0 - uEraMix;
  return clamp((k - min(distance(o.xz, uEraOrigin.xz) / uGateBuild.z, 1.0) * uGateBuild.y - seed * uGateBuild.w) / uGateBuild.x, 0.0, 1.0);
}`;
/** `gbPose(progress, position)`: moves a vertex of a part to where it is at that moment */
export const GATE_POSE_GLSL = `
attribute float aPart;
void gbPose(float p, inout vec3 v) {
  if (p >= 1.0 || aPart < -0.5) return;
  vec2 w = aPart < 0.5 ? ${v2(0)} : aPart < 1.5 ? ${v2(1)} : aPart < 2.5 ? ${v2(2)} : ${v2(3)};
  float t = clamp((p - w.x) / (w.y - w.x), 0.0, 1.0), r = pow(1.0 - t, 3.0);
  if (t <= 0.0) { v = vec3(0.0); return; }
  if (aPart < 0.5) { v.y -= 4.5 * r; return; }
  v.x *= smoothstep(0.0, 0.22, t);
  if (aPart < 1.5) v.x += 3.2 * r; else v.y += 2.8 * r + 0.05 * sin(t * 12.0) * (1.0 - t);
}`;

/** start of one gate's building within the timelapse (0..1); `d` = horizontal distance from where the time travel began */
export function gateStart(d: number, seed: number): number { return Math.min(d / GATE_BUILD.spreadMeters, 1) * GATE_BUILD.spread + seed * GATE_BUILD.jitter; }
/** CPU copy of gbProgress */
export function gateProgress(inA: boolean, inB: boolean, mix: number, d: number, seed: number): number {
  if (inA === inB) return inA ? 1 : 0;
  return Math.min(1, Math.max(0, ((inB ? mix : 1 - mix) - gateStart(d, seed)) / GATE_BUILD.duration));
}
