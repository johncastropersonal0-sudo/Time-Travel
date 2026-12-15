import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import manifestJson from '../assets/manifest.json';
import { generatePBRSet, PBRSet, type SurfaceKind } from '../materials/ProceduralPBR';

type Channel = 'map' | 'normalMap' | 'roughnessMap' | 'aoMap';
interface Manifest {
  models: Record<string, string>;
  textures: Record<string, Partial<Record<Channel, string>>>;
  environment?: string;
}

/** Vite resolves these at build time; nothing scans directories at runtime. */
const files = import.meta.glob<string>('/src/assets/**/*.{glb,ktx2,png,jpg,hdr}', { query: '?url', import: 'default' });

/**
 * Central asset registry. External assets (listed in manifest.json and present on disk) win;
 * otherwise the deterministic procedural fallback registered for that name is built.
 */
export class AssetManager {
  private manifest = manifestJson as unknown as Manifest;
  private fallbacks = new Map<string, () => THREE.Object3D>();
  private sets = new Map<SurfaceKind, PBRSet>();
  private modelCache = new Map<string, THREE.Object3D>();
  private gltf?: GLTFLoader;
  private ktx2?: KTX2Loader;
  private texLoader = new THREE.TextureLoader();

  constructor(private renderer: THREE.WebGLRenderer) {}

  private async urlFor(rel: string | undefined): Promise<string | null> {
    if (!rel) return null;
    const loader = files[`/src/assets/${rel}`];
    return loader ? loader() : null;
  }

  private getGLTF(): GLTFLoader {
    if (!this.gltf) {
      const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
      this.gltf = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(this.getKTX2());
    }
    return this.gltf;
  }

  private getKTX2(): KTX2Loader {
    if (!this.ktx2) {
      this.ktx2 = new KTX2Loader()
        .setTranscoderPath(`https://cdn.jsdelivr.net/npm/three@${THREE.REVISION}.0/examples/jsm/libs/basis/`)
        .detectSupport(this.renderer);
    }
    return this.ktx2;
  }

  /** Equirectangular HDR sky -> PMREM environment (IBL). Returns null when no HDR is registered. */
  async loadEnvironment(): Promise<THREE.Texture | null> {
    const url = await this.urlFor(this.manifest.environment);
    if (!url) return null;
    try {
      const hdr = await new HDRLoader().loadAsync(url);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(this.renderer);
      const rt = pm.fromEquirectangular(hdr);
      hdr.dispose(); pm.dispose();
      return rt.texture;
    } catch (e) {
      console.warn('[AssetManager] HDR environment failed, using procedural sky', e);
      return null;
    }
  }

  hasExternalModel(name: string): boolean {
    const rel = this.manifest.models[name];
    return !!rel && !!files[`/src/assets/${rel}`];
  }

  registerFallback(name: string, factory: () => THREE.Object3D): void {
    this.fallbacks.set(name, factory);
  }

  /** Returns a clone-safe model: external .glb if registered and loadable, else procedural fallback. */
  async getModel(name: string): Promise<THREE.Object3D> {
    const cached = this.modelCache.get(name);
    if (cached) return cached.clone(true);
    let obj: THREE.Object3D | null = null;
    const url = await this.urlFor(this.manifest.models[name]);
    if (url) {
      try {
        obj = (await this.getGLTF().loadAsync(url)).scene;
      } catch (e) {
        console.warn(`[AssetManager] external model "${name}" failed, using procedural fallback`, e);
      }
    }
    if (!obj) {
      const f = this.fallbacks.get(name);
      if (!f) throw new Error(`[AssetManager] no asset or fallback registered for model "${name}"`);
      obj = f();
    }
    this.modelCache.set(name, obj);
    return obj.clone(true);
  }

  private async loadTexture(url: string, srgb: boolean): Promise<THREE.Texture> {
    const t = url.endsWith('.ktx2') || url.includes('.ktx2?')
      ? await this.getKTX2().loadAsync(url)
      : await this.texLoader.loadAsync(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 16;
    return t;
  }

  /** PBR channel set for a surface kind; any channel not supplied externally is generated procedurally. */
  async getTextureSet(kind: SurfaceKind): Promise<PBRSet> {
    const hit = this.sets.get(kind);
    if (hit) return hit;
    const ext = this.manifest.textures[kind] ?? {};
    const urls: Partial<Record<Channel, string | null>> = {};
    for (const c of ['map', 'normalMap', 'roughnessMap', 'aoMap'] as Channel[]) urls[c] = await this.urlFor(ext[c]);
    const proc = generatePBRSet(kind);
    const pick = async (c: Channel, srgb: boolean): Promise<THREE.Texture> => {
      const u = urls[c];
      if (!u) return proc[c];
      try {
        const t = await this.loadTexture(u, srgb);
        proc[c].dispose();
        return t;
      } catch (e) {
        console.warn(`[AssetManager] texture ${kind}.${c} failed, using procedural`, e);
        return proc[c];
      }
    };
    const set = new PBRSet(await pick('map', true), await pick('roughnessMap', false), await pick('normalMap', false), await pick('aoMap', false));
    this.sets.set(kind, set);
    return set;
  }

  dispose(): void {
    this.sets.forEach((s) => s.dispose());
    this.sets.clear();
    this.modelCache.clear();
    this.gltf?.dracoLoader?.dispose();
    this.ktx2?.dispose();
  }
}
