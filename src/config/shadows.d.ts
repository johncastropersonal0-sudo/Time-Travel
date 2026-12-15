export interface ShadowPreset { mapSize: number; frustum: number; radius: number; blurSamples: number; bias: number; normalBias: number; lanternShadowCasters: number; canopyShadows: boolean }
export const shadowPresets: Record<'minimal' | 'low' | 'medium' | 'high', ShadowPreset>;
export interface EraShadow { radius: number; sunElevation: number; canopyStrength: number; cloudShadows: boolean; cloudSpeed?: number }
export const shadows: {
  preset: 'low' | 'medium' | 'high'; mapType: string; sunFollowsPlayer: boolean; sunDistance: number; near: number; far: number;
  casters: Record<string, { cast: boolean; receive: boolean }>;
  contactBlobs: { kitsune: BlobCfg; lantern: BlobCfg; gatePillar: BlobCfg; light: BlobCfg; yOffset: number };
  perEra: Record<'modern' | 'edo' | 'meiji' | 'future', EraShadow>;
  interior: { maxShadowCasters: number; mapSize: number; shaftStrength: number };
};
export interface BlobCfg { texture: string; radius: number; opacity: number }
export default shadows;
