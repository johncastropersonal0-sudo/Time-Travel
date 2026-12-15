/**
 * Quality tiers (High / Medium / Low). Chosen automatically at start-up from GPU / device hints, overridable with
 * `?quality=low|medium|high` or the settings panel (stored in localStorage), and stepped DOWN at run time when the
 * frame time stays over budget. Every number a tier controls lives in TIERS so it is easy to tune.
 */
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
  /** frame-time budget (ms) used for dynamic resolution */
  budgetMs: number;
}

export const TIERS: Record<TierName, Tier> = {
  high:   { pixelRatioCap: 1.5, minScale: 0.7,  msaa: 4, shadow: 'medium',   ao: true,  rays: true,  bloom: true,  planar: true,  lod: 1.0,  cover: 1.0,  particles: 1.0,  budgetMs: 16.6 },
  medium: { pixelRatioCap: 1.25, minScale: 0.6, msaa: 2, shadow: 'low', ao: true,  rays: true,  bloom: true,  planar: true,  lod: 0.8,  cover: 0.9,  particles: 0.7,  budgetMs: 20 },
  low:    { pixelRatioCap: 1.0, minScale: 0.5,  msaa: 0, shadow: 'minimal',    ao: false, rays: false, bloom: false, planar: false, lod: 0.6,  cover: 0.75, particles: 0.4,  budgetMs: 30 },
};
export const ORDER: TierName[] = ['high', 'medium', 'low'];

/** `?quality=` wins, then the choice stored in the settings panel; 'auto' means "decide from the device" */
export function requestedTier(stored: string | null): TierName | 'auto' {
  const q = new URLSearchParams(location.search).get('quality') ?? stored;
  return q === 'low' || q === 'medium' || q === 'high' ? q : 'auto';
}

/** Start-up pick from GPU / device hints (no benchmark frames, so there is no start-up hitch). */
export function detectTier(gl: WebGLRenderingContext | WebGL2RenderingContext): { tier: TierName; why: string } {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  if (/SwiftShader|llvmpipe|Software|softpipe/i.test(gpu)) return { tier: 'low', why: `software renderer (${gpu})` };
  if (mobile) return { tier: 'low', why: 'mobile device' };
  if ((nav.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4) return { tier: 'low', why: 'few cores / little memory' };
  if (/NVIDIA|GeForce|RTX|GTX|Radeon RX|Radeon Pro/i.test(gpu)) return { tier: 'high', why: `discrete GPU (${gpu})` };
  return { tier: 'medium', why: `integrated / unknown GPU (${gpu || 'unknown'})` };
}

/**
 * Dynamic-resolution + auto-downgrade controller. Feed it the rolling frame time once per frame.
 *  - frame time above budget for `holdS`   -> render scale one step down (if at the floor, tier one step down)
 *  - well below budget for `calmS`         -> render scale one step up
 * Scale moves in discrete steps with a cool-down, because every change re-allocates the render targets.
 */
export class AdaptiveQuality {
  static readonly STEPS = [1, 0.85, 0.72, 0.6, 0.5];
  stepIdx = 0; over = 0; under = 0; cool = 2;
  constructor(public enabled = true) {}
  get scale(): number { return AdaptiveQuality.STEPS[this.stepIdx]; }
  /** returns 'scale' | 'tier' when something should change */
  update(dt: number, avgMs: number, budgetMs: number, minScale: number): 'scale' | 'tier' | null {
    if (!this.enabled) return null;
    this.cool = Math.max(0, this.cool - dt);
    if (avgMs > budgetMs * 1.15) { this.over += dt; this.under = 0; } else if (avgMs < budgetMs * 0.7) { this.under += dt; this.over = 0; } else { this.over = 0; this.under = 0; }
    if (this.cool > 0) return null;
    if (this.over > 2.5) {
      this.over = 0; this.cool = 3;
      const next = AdaptiveQuality.STEPS[this.stepIdx + 1];
      if (next !== undefined && next >= minScale - 1e-6) { this.stepIdx++; return 'scale'; }
      return 'tier';
    }
    if (this.under > 8 && this.stepIdx > 0) { this.under = 0; this.cool = 3; this.stepIdx--; return 'scale'; }
    return null;
  }
  reset(): void { this.stepIdx = 0; this.over = this.under = 0; this.cool = 3; }
}
