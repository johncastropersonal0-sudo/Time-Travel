/**
 * Quality tiers (High / Medium / Low). Chosen automatically at start-up from GPU / device hints, overridable with
 * `?quality=low|medium|high` or the settings panel (stored in localStorage), and stepped DOWN at run time when the
 * frame time stays over budget. Every number a tier controls lives in TIERS so it is easy to tune.
 */
import type { Material, Mesh, MeshPhysicalMaterial, Object3D } from 'three';

export type TierName = 'low' | 'medium' | 'high';

export interface Tier {
  /** upper bound for devicePixelRatio */
  pixelRatioCap: number;
  /** lowest render-scale the dynamic-resolution controller may use (fraction of the capped pixel ratio) */
  minScale: number;
  /** MSAA samples on the HDR target (SMAA runs at the end in every tier) */
  msaa: 0 | 2 | 4;
  /** sun shadow preset from src/config/shadows.js */
  shadow: 'minimal' | 'low' | 'medium' | 'high';
  ao: boolean; rays: boolean; bloom: boolean;
  /** real-time planar water reflection allowed (otherwise the environment map is used) */
  planar: boolean;
  /** tree LOD distance multiplier (every tree is always drawn, only its detail level changes) */
  lod: number;
  /** ground-cover (ferns, grass, moss, vines) draw-distance multiplier on top of the lossless culling at the fade-out distance */
  cover: number;
  /** particle / leaf budget multiplier */
  particles: number;
  /** pooled lamp lights that shade the scene (each one is paid for in every pixel) */
  lamps: 2 | 4;
  /** lacquer clear coat and cloth sheen: a second highlight per light */
  coats: boolean;
  /** how much earlier the coarser copies of far-away things are used (StaticDetail.ts) */
  coarse: number;
  /** the sun shafts are drawn at 1/n of the resolution (they are soft by nature) */
  raysDiv: 2 | 3 | 4;
  /** seconds after which the sun's shadow map is redrawn even when nothing seems to have changed */
  shadowEvery: number;
  /** frame time (ms) above which, with the render scale already at its lowest, the next lower tier takes over */
  budgetMs: number;
}

export const TIERS: Record<TierName, Tier> = {
  high:   { pixelRatioCap: 1.5, minScale: 0.7,  msaa: 4, shadow: 'medium',   ao: true,  rays: true,  bloom: true,  planar: true,  lod: 1.0,  cover: 1.0,  particles: 1.0,  lamps: 4, coats: true,  coarse: 1,   raysDiv: 2, shadowEvery: 0.6, budgetMs: 16.6 },
  medium: { pixelRatioCap: 1.0, minScale: 0.6, msaa: 2, shadow: 'low', ao: true,  rays: true,  bloom: true,  planar: true,  lod: 0.8,  cover: 0.9,  particles: 0.7,  lamps: 4, coats: true,  coarse: 1,   raysDiv: 3, shadowEvery: 0.6, budgetMs: 20 },
  low:    { pixelRatioCap: 1.0, minScale: 0.5,  msaa: 0, shadow: 'minimal',    ao: false, rays: false, bloom: false, planar: false, lod: 0.6,  cover: 0.75, particles: 0.4,  lamps: 2, coats: false, coarse: 1.8, raysDiv: 4, shadowEvery: 1.5, budgetMs: 30 },
};
export const ORDER: TierName[] = ['high', 'medium', 'low'];

/** phones and tablets: small dense screens, a weak and easily heated GPU */
export const isMobile = (): boolean => /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
/** the pixel ratio a tier starts from; lower on phones, whose pixels are too small to see one by one */
export const pixelRatio = (t: Tier): number => Math.min(window.devicePixelRatio || 1, isMobile() ? Math.min(t.pixelRatioCap * 0.85, 1.2) : t.pixelRatioCap);

/** `?quality=` wins, then the choice stored in the settings panel; 'auto' means "decide from the device" */
export function requestedTier(stored: string | null): TierName | 'auto' {
  const q = new URLSearchParams(location.search).get('quality') ?? stored;
  return q === 'low' || q === 'medium' || q === 'high' ? q : 'auto';
}

/** A device that had to be stepped down starts there next time instead of stuttering its way down again; forgotten after three days, in case it was only busy. */
const SEEN = 'fushimi.autoTier', SEEN_MS = 3 * 864e5;
export function rememberTier(tier: TierName | null): void {
  try { if (tier) localStorage.setItem(SEEN, JSON.stringify({ tier, at: Date.now() })); else localStorage.removeItem(SEEN); } catch { /* storage may be unavailable */ }
}
function steppedDownTo(): TierName | null {
  try { const s = JSON.parse(localStorage.getItem(SEEN) ?? 'null') as { tier?: TierName; at?: number } | null; return s?.tier && ORDER.includes(s.tier) && Date.now() - (s.at ?? 0) < SEEN_MS ? s.tier : null; } catch { return null; }
}

/** Start-up pick from GPU / device hints (no benchmark frames, so there is no start-up hitch). */
export function detectTier(gl: WebGLRenderingContext | WebGL2RenderingContext): { tier: TierName; why: string } {
  const d = fromDevice(gl), seen = steppedDownTo();
  return seen && ORDER.indexOf(seen) > ORDER.indexOf(d.tier) ? { tier: seen, why: 'too slow at a higher setting last time' } : d;
}
function fromDevice(gl: WebGLRenderingContext | WebGL2RenderingContext): { tier: TierName; why: string } {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (/SwiftShader|llvmpipe|Software|softpipe/i.test(gpu)) return { tier: 'low', why: `software renderer (${gpu})` };
  if (isMobile()) return { tier: 'low', why: 'mobile device' };
  if ((nav.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4) return { tier: 'low', why: 'few cores / little memory' };
  if (/NVIDIA|GeForce|RTX|GTX|Radeon RX|Radeon Pro/i.test(gpu)) return { tier: 'high', why: `discrete GPU (${gpu})` };
  return { tier: 'medium', why: `integrated / unknown GPU (${gpu || 'unknown'})` };
}

/** switch clear coat and sheen of every material under `root` off or back on (their shaders are rebuilt, so only while loading or when the player picks a tier) */
export function setCoats(root: Object3D, on: boolean): void {
  const done = new Set<Material>();
  root.traverse((o) => {
    const m = (o as Mesh).material as MeshPhysicalMaterial | undefined;
    if (!m?.isMeshPhysicalMaterial || done.has(m)) return;
    done.add(m);
    const was = (m.userData.coats ??= [m.clearcoat, m.sheen]) as [number, number], cc = on ? was[0] : 0, sh = on ? was[1] : 0;
    if (m.clearcoat !== cc || m.sheen !== sh) { m.clearcoat = cc; m.sheen = sh; m.needsUpdate = true; }
  });
}

/**
 * Dynamic-resolution + auto-downgrade controller. Feed it the rolling frame time once per frame.
 *  - aims for 70 FPS, or for the display's own rate when that is lower (a 60 Hz screen never shows more than 60)
 *  - slower than that for 2.5 s  -> render scale one step down (at the floor and over the tier's budget: next lower tier)
 *  - on target for a while       -> try one step up; each failed try doubles the wait, so it does not swing back and forth
 * Scale moves in discrete steps with a cool-down, because every change re-allocates the render targets.
 */
export class AdaptiveQuality {
  static readonly STEPS = [1, 0.85, 0.72, 0.6, 0.5];
  static readonly TARGET_MS = 1000 / 70;
  stepIdx = 0; over = 0; under = 0; cool = 2;
  /** frame interval of the display (ms), measured while loading */
  refreshMs = 1000 / 60;
  private wait = 12; private tried = false;
  /** seconds left of the quick start: right after loading it reacts within a second */
  private early = 8;
  constructor(public enabled = true) {}
  get scale(): number { return AdaptiveQuality.STEPS[this.stepIdx]; }
  /** returns 'scale' | 'tier' when something should change */
  update(dt: number, avgMs: number, budgetMs: number, minScale: number): 'scale' | 'tier' | null {
    if (!this.enabled) return null;
    this.cool = Math.max(0, this.cool - dt); this.early = Math.max(0, this.early - dt);
    const goal = Math.max(AdaptiveQuality.TARGET_MS, this.refreshMs * 1.02);
    if (avgMs > goal * 1.08) { this.over += dt; this.under = 0; } else { this.over = 0; this.under = avgMs < goal * 1.03 ? this.under + dt : 0; }
    if (this.cool > 0) return null;
    if (this.over > (this.early > 0 ? 1 : 2.5)) {
      this.over = 0; this.cool = this.early > 0 ? 1.2 : 3;
      if (this.tried) { this.wait = Math.min(this.wait * 2, 300); this.tried = false; }
      const next = AdaptiveQuality.STEPS[this.stepIdx + 1];
      if (next !== undefined && next >= minScale - 1e-6) { this.stepIdx++; return 'scale'; }
      return avgMs > budgetMs * 1.15 ? 'tier' : null;
    }
    if (this.under > this.wait && this.stepIdx > 0) { this.under = 0; this.cool = 3; this.stepIdx--; this.tried = true; return 'scale'; }
    return null;
  }
  /** what one frame costs here (ms, measured while loading) decides where to start: the largest step that should reach the goal, 'lower' when even the smallest is too slow for this tier, 'higher' when there is a lot of room */
  startFrom(ms: number, budgetMs: number, minScale: number): 'lower' | 'higher' | 'ok' {
    if (!this.enabled) return 'ok';
    const goal = Math.max(AdaptiveQuality.TARGET_MS, this.refreshMs), at = (s: number): number => ms * (0.3 + 0.7 * s * s);      // about 70 % of a frame grows with the number of pixels
    if (ms < goal * 0.42) return 'higher';
    const steps = AdaptiveQuality.STEPS.filter((s) => s >= minScale - 1e-6), i = steps.findIndex((s) => at(s) <= goal * 0.95);
    this.stepIdx = i < 0 ? steps.length - 1 : i; this.cool = 1; this.early = 8;
    return i < 0 && at(steps[steps.length - 1]) > budgetMs * 1.4 ? 'lower' : 'ok';                  // clearly too slow; a close call is left to the control while playing
  }
  reset(): void { this.stepIdx = 0; this.wait = 12; this.tried = false; this.over = this.under = 0; this.cool = 3; }
}
