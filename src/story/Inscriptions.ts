import * as THREE from 'three';

const W = 1024, H = 1280, PAD = 4;
export const INK = '#1b130d', PAPER = '#e9dfc4', BOARD = '#c9a877';
export const SERIF = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP","MS Mincho",serif';

/** Everything written or painted on the journey's props, packed into one canvas texture (one material, one upload). */
export class Inscriptions {
  readonly material: THREE.MeshStandardMaterial;
  private g: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private x = PAD; private y = PAD; private row = 0;
  private seen = new Map<string, [number, number, number, number]>();

  constructor() {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    this.g = c.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.material = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.85, side: THREE.DoubleSide });
  }

  /** flat plate of w x h metres (facing +z, centred) showing a picture of pw x ph pixels; the same key is drawn only once */
  plate(key: string, w: number, h: number, pw: number, ph: number, draw: (g: CanvasRenderingContext2D) => void): THREE.PlaneGeometry {
    let r = this.seen.get(key);
    if (!r) {
      if (this.x + pw + PAD > W) { this.x = PAD; this.y += this.row + PAD; this.row = 0; }
      if (this.y + ph + PAD > H) console.warn('[journey] inscription texture is full:', key);
      r = [this.x, this.y, pw, ph]; this.seen.set(key, r);
      this.g.save(); this.g.beginPath(); this.g.rect(this.x, this.y, pw, ph); this.g.clip(); this.g.translate(this.x, this.y); draw(this.g); this.g.restore();
      this.x += pw + PAD; this.row = Math.max(this.row, ph); this.tex.needsUpdate = true;
    }
    const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv, [x, y, a, b] = r;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * a) / W, 1 - (y + (1 - uv.getY(i)) * b) / H);
    return geo;
  }

  /** one sign on a plain ground (drum faces, bell tags) */
  sign(text: string, w: number, h: number, ground = PAPER, ink = INK): THREE.PlaneGeometry {
    return this.plate(`${text}|${ground}`, w, h, 96, 96, (g) => {
      g.fillStyle = ground; g.fillRect(0, 0, 96, 96);
      g.strokeStyle = ink; g.globalAlpha = 0.35; g.lineWidth = 2; g.strokeRect(5, 5, 86, 86); g.globalAlpha = 1;
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${text.length > 1 ? 40 : 62}px ${SERIF}`; g.fillText(text, 48, 52);
    });
  }
  dispose(): void { this.tex.dispose(); this.material.dispose(); }
}

/** writes `text` in vertical columns from the right, `size` px per character */
export function vertical(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, rows: number, ink = INK): void {
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${size}px ${SERIF}`;
  [...text].forEach((c, i) => g.fillText(c, x - Math.floor(i / rows) * size * 1.35, y + (i % rows) * size * 1.08));
}
