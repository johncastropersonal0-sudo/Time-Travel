import * as THREE from 'three';

/**
 * The red lacquered shrine lantern (assets-src/lantern/JLantern.fbx, baked by scripts/bake-lantern.mjs): one `stone` part with the PBR
 * maps (base colour, normal, roughness, metallic, AO) and a `glow` part, the four lit window panes with their own paper texture.
 * Standing on y = 0, centred on x/z, `height` metres tall.
 */
export interface LanternModel {
  stone: THREE.BufferGeometry; glow: THREE.BufferGeometry; height: number;
  maps: { base: THREE.Texture; normal: THREE.Texture; rough: THREE.Texture; metal: THREE.Texture; ao: THREE.Texture; faceDiffuse: THREE.Texture; faceNormal: THREE.Texture };
}

export async function loadLanternModel(base: string): Promise<LanternModel> {
  const meta = await (await fetch(`${base}lantern.json`)).json() as { height: number; parts: Record<'stone' | 'glow', { verts: number; position: number; normal: number; uv: number }> };
  const bin = await (await fetch(`${base}lantern.bin`)).arrayBuffer();
  const geo = (k: 'stone' | 'glow'): THREE.BufferGeometry => {
    const p = meta.parts[k], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, p.position, p.verts * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bin, p.normal, p.verts * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, p.uv, p.verts * 2), 2));
    return g;
  };
  const loader = new THREE.TextureLoader();
  const tex = (file: string, srgb: boolean): Promise<THREE.Texture> => new Promise((res, rej) => loader.load(`${base}${file}`, (t) => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; res(t); }, undefined, rej));
  const [b, n, r, m, ao, fd, fn] = await Promise.all([
    tex('JLantern_Lantern_BaseColor.png', true), tex('Lantern_normal.png', false), tex('Lantern_roughness.jpg', false), tex('Lantern_metallic.jpg', false),
    tex('Lantern_AO.jpg', false), tex('Lantern_face_diffuseOriginal.jpg', true), tex('Lantern_face_normal.jpg', false),
  ]);
  return { stone: geo('stone'), glow: geo('glow'), height: meta.height, maps: { base: b, normal: n, rough: r, metal: m, ao, faceDiffuse: fd, faceNormal: fn } };
}
