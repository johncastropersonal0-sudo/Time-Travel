import * as THREE from 'three';

/**
 * Hand-painted canvas textures for the home of the ending (the bedroom and the mother). Each one is painted once, with a seeded random
 * generator so that it looks the same every time, and is thrown away with the room. Sizes are small on purpose; the detail is in the strokes.
 * Every texture that is not a face or a photo tiles.
 */
const rng = (seed: number): (() => number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, seed: number, tile = true): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!, rng(seed));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** speckle: n tiny dots in the colour, for the grain of plaster and paper */
function speckle(g: CanvasRenderingContext2D, r: () => number, w: number, h: number, n: number, col: string, a: number, s = 1.4): void {
  g.fillStyle = col; g.globalAlpha = a; for (let i = 0; i < n; i++) g.fillRect(r() * w, r() * h, s * (0.5 + r()), s * (0.5 + r())); g.globalAlpha = 1;
}

/** the floor of eight tatami mats (four wide, two deep, each 0.9 x 1.8 m) over 3.6 x 3.6 m: rush weave along each mat and black cloth borders */
export function tatami(): THREE.CanvasTexture {
  return paint(1024, 1024, (g, r) => {
    const mw = 256, mh = 512;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = i * mw, y = j * mh, hue = 62 + r() * 8, l = 62 + r() * 5;
      g.fillStyle = `hsl(${hue},28%,${l}%)`; g.fillRect(x, y, mw, mh);
      for (let k = 0; k < mw; k += 3) { g.fillStyle = `hsla(${hue + r() * 6},${24 + r() * 10}%,${l + (r() - 0.5) * 12}%,0.55)`; g.fillRect(x + k, y, 1.6, mh); }       // the rushes
      g.strokeStyle = 'rgba(70,64,30,0.18)'; g.lineWidth = 1; for (let k = 6; k < mh; k += 9 + r() * 12) { g.beginPath(); g.moveTo(x, y + k); g.lineTo(x + mw, y + k + (r() - 0.5) * 2); g.stroke(); }   // the weft
      const sh = g.createLinearGradient(x, 0, x + mw, 0); sh.addColorStop(0, 'rgba(40,36,12,0.22)'); sh.addColorStop(0.07, 'rgba(0,0,0,0)'); sh.addColorStop(0.93, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(40,36,12,0.22)');
      g.fillStyle = sh; g.fillRect(x, y, mw, mh);
      g.fillStyle = '#181a1e'; g.fillRect(x + 1, y, 9, mh); g.fillRect(x + mw - 10, y, 9, mh);                                                        // the heri, a dark cloth border along both long sides
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 10, y, 2, mh);
    }
    g.fillStyle = 'rgba(30,26,10,0.28)'; for (let j = 0; j <= 2; j++) g.fillRect(0, j * mh - 1, 1024, 3);                                            // the seams between rows
    speckle(g, r, 1024, 1024, 9000, '#fff4c8', 0.12, 1.5);
  }, 11);
}

/** warm plaster wall with faint trowel streaks */
export function plaster(): THREE.CanvasTexture {
  return paint(512, 512, (g, r) => {
    g.fillStyle = '#e8dcc2'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${200 + r() * 40},${180 + r() * 40},${140 + r() * 40},0.1)`; const x = r() * 512, y = r() * 512; g.beginPath(); g.ellipse(x, y, 30 + r() * 80, 10 + r() * 30, r() * 0.6 - 0.3, 0, 6.3); g.fill(); }
    speckle(g, r, 512, 512, 7000, '#8a7458', 0.16); speckle(g, r, 512, 512, 4000, '#fffaf0', 0.2);
  }, 12);
}

/** planks with grain, rings and a knot; `tone` is the hue of the wood (30 warm cedar .. 20 dark) and `dark` its lightness */
export function wood(tone = 30, dark = 38, seed = 13): THREE.CanvasTexture {
  return paint(512, 512, (g, r) => {
    for (let p = 0; p < 4; p++) {                                                                                        // four boards side by side
      const x = p * 128, l = dark + (r() - 0.5) * 6; g.fillStyle = `hsl(${tone + r() * 5},42%,${l}%)`; g.fillRect(x, 0, 128, 512);
      for (let k = 0; k < 90; k++) {                                                                                      // grain lines that waver along the board
        const gx = x + r() * 128, a = (r() - 0.5) * 7, f = 0.01 + r() * 0.02, ph = r() * 6; g.strokeStyle = `hsla(${tone},40%,${l + (r() - 0.55) * 18}%,${0.15 + r() * 0.3})`; g.lineWidth = 0.6 + r() * 1.4;
        g.beginPath(); for (let y = 0; y <= 512; y += 16) { const px = gx + Math.sin(y * f + ph) * a; if (y) g.lineTo(px, y); else g.moveTo(px, y); } g.stroke();
      }
      if (r() < 0.6) { const kx = x + 24 + r() * 80, ky = r() * 512; for (let k = 1; k < 7; k++) { g.strokeStyle = `hsla(${tone},44%,${l - 12}%,${0.5 - k * 0.06})`; g.lineWidth = 1.2; g.beginPath(); g.ellipse(kx, ky, 3 + k * 3, 6 + k * 8, 0, 0, 6.3); g.stroke(); } }
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x, 0, 2, 512);
    }
  }, seed);
}

/** shoji: paper with fibres, a lattice of thin wooden bars (a flat painting) and a solid wooden skirt at the bottom */
export function shoji(): THREE.CanvasTexture {
  return paint(512, 512, (g, r) => {
    g.fillStyle = '#f4edd8'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(${150 + r() * 60},${130 + r() * 60},${100 + r() * 60},${0.08 + r() * 0.14})`; g.lineWidth = 0.6 + r(); const x = r() * 512, y = r() * 400; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 50, y + (r() - 0.5) * 20); g.stroke(); }
    g.fillStyle = '#9a6e43'; const bar = (x: number, y: number, w: number, h: number): void => { g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,230,190,0.28)'; g.fillRect(x, y, w > h ? w : 1.5, w > h ? 1.5 : h); g.fillStyle = '#9a6e43'; };
    for (let i = 0; i <= 4; i++) bar(i * 124 + (i === 4 ? -8 : 0), 0, 8, 400);
    for (let j = 0; j <= 6; j++) bar(0, j * 61 - (j === 6 ? 8 : 0) * 0, 512, 7);
    g.fillStyle = '#7e5632'; g.fillRect(0, 400, 512, 112); for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(60,34,16,${0.1 + r() * 0.2})`; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 400 + r() * 112); g.lineTo(512, 400 + r() * 112); g.stroke(); }
    g.fillStyle = '#5b3b20'; g.fillRect(0, 398, 512, 6);
  }, 14);
}

/** fusuma, the papered sliding doors of a cupboard: pale paper with soft ink-wash bamboo */
export function fusuma(): THREE.CanvasTexture {
  return paint(512, 512, (g, r) => {
    g.fillStyle = '#e9e0cb'; g.fillRect(0, 0, 512, 512); speckle(g, r, 512, 512, 5000, '#a99876', 0.14);
    for (let i = 0; i < 5; i++) {                                                                                          // bamboo stems and a few leaves in grey-green wash
      const x = 40 + i * 100 + r() * 30; g.strokeStyle = 'rgba(84,100,78,0.5)'; g.lineWidth = 7 + r() * 3; g.beginPath(); g.moveTo(x, 512); g.lineTo(x + (r() - 0.5) * 16, 0); g.stroke();
      g.lineWidth = 2; g.strokeStyle = 'rgba(60,76,56,0.6)'; for (let k = 60; k < 512; k += 90 + r() * 40) { g.beginPath(); g.moveTo(x - 7, 512 - k); g.lineTo(x + 7, 512 - k); g.stroke(); }
      g.fillStyle = 'rgba(80,98,72,0.4)'; for (let k = 0; k < 4; k++) { const ly = 90 + r() * 360; g.save(); g.translate(x, ly); g.rotate((r() - 0.5) * 2 + (k % 2 ? 0.9 : -0.9)); g.beginPath(); g.ellipse(26, 0, 30, 4.5, 0, 0, 6.3); g.fill(); g.restore(); }
    }
  }, 15);
}

/** futon cover: indigo cotton with seigaiha waves, and the weave */
export function futon(): THREE.CanvasTexture {
  return paint(512, 512, (g, r) => {
    g.fillStyle = '#2b4466'; g.fillRect(0, 0, 512, 512);
    const R = 32;
    for (let row = -1; row < 20; row++) for (let col = -1; col < 9; col++) {                                               // scales of overlapping arcs
      const cx = col * R * 2 + (row % 2 ? R : 0), cy = row * R * 0.5 + 30;
      for (let k = 4; k >= 1; k--) { g.strokeStyle = k % 2 ? '#a9c0d8' : '#456a96'; g.lineWidth = 2.4; g.beginPath(); g.arc(cx, cy, R * k / 4, Math.PI, 0); g.stroke(); }
    }
    speckle(g, r, 512, 512, 9000, '#ffffff', 0.07, 1.2);
    for (let y = 0; y < 512; y += 3) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(0, y, 512, 1); }
  }, 16);
}

/** white cotton (sheet, pillow case) */
export function cotton(): THREE.CanvasTexture {
  return paint(256, 256, (g, r) => { g.fillStyle = '#f1ece0'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 256; y += 2) { g.fillStyle = `rgba(150,140,120,${0.04 + r() * 0.05})`; g.fillRect(0, y, 256, 1); } for (let x = 0; x < 256; x += 2) { g.fillStyle = `rgba(150,140,120,${0.03 + r() * 0.04})`; g.fillRect(x, 0, 1, 256); } speckle(g, r, 256, 256, 1500, '#9d927d', 0.12); }, 17);
}

/** linen curtain: pale threads in vertical stripes */
export function linen(): THREE.CanvasTexture {
  return paint(256, 256, (g, r) => {
    g.fillStyle = '#e3d6b6'; g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 2) { g.fillStyle = `rgba(${190 + r() * 40},${170 + r() * 40},${130 + r() * 40},${0.18 + r() * 0.25})`; g.fillRect(x, 0, 1.5, 256); }
    g.fillStyle = 'rgba(160,100,70,0.25)'; for (const x of [40, 120, 200]) g.fillRect(x, 0, 6, 256);
    for (let y = 0; y < 256; y += 4) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, y, 256, 1); }
  }, 18);
}

/** the kimono: dusky blue-green with a scatter of small cream plum blossoms, thin stripes, and soft vertical fold shading painted in. u = around the body (the front is in the middle), v = hem .. shoulder */
export function kimono(): THREE.CanvasTexture {
  return paint(512, 512, (g, r) => {
    g.fillStyle = '#4d7a86'; g.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 3) { g.fillStyle = `rgba(${20 + r() * 40},${60 + r() * 40},${70 + r() * 40},0.18)`; g.fillRect(x, 0, 1.5, 512); }
    g.fillStyle = 'rgba(255,255,255,0.06)'; for (let x = 12; x < 512; x += 64) g.fillRect(x, 0, 3, 512);
    const bloom = (x: number, y: number, s: number): void => {
      g.fillStyle = '#f2e6cf'; for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 + 0.3; g.beginPath(); g.arc(x + Math.cos(a) * s, y + Math.sin(a) * s, s * 0.8, 0, 6.283); g.fill(); }
      g.fillStyle = '#d9a35c'; g.beginPath(); g.arc(x, y, s * 0.5, 0, 6.283); g.fill();
    };
    for (let j = 0; j < 12; j++) for (let i = 0; i < 9; i++) { const x = i * 60 + (j % 2 ? 30 : 0) + (r() - 0.5) * 8, y = 512 - (j * 46 + 20) + (r() - 0.5) * 8; bloom(x, y, 4.2 + r() * 1.6); }
    for (let i = 0; i < 14; i++) { const x = r() * 512, w = 6 + r() * 26; const sh = g.createLinearGradient(x - w, 0, x + w, 0); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(0.5, `rgba(0,0,0,${0.12 + r() * 0.12})`); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(x - w, 0, w * 2, 512); }   // folds
    const hem = g.createLinearGradient(0, 512, 0, 440); hem.addColorStop(0, 'rgba(240,230,200,0.45)'); hem.addColorStop(1, 'rgba(240,230,200,0)'); g.fillStyle = hem; g.fillRect(0, 440, 512, 72);
    // the collar: two thin cream bands that cross at the chest (the right side over the left), with a soft shadow under them
    g.lineCap = 'round'; for (const [x0, x1, w, c] of [[234, 266, 11, '#efe3c7'], [278, 244, 11, '#f7edd6']] as const) { g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = w + 5; g.beginPath(); g.moveTo(x0, 0); g.lineTo(x1, 190); g.stroke(); g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x0, 0); g.lineTo(x1, 190); g.stroke(); }
  }, 19);
}
/** the obi, a sash of warm ochre with fine gold bands */
export function obi(): THREE.CanvasTexture {
  return paint(256, 128, (g, r) => {
    g.fillStyle = '#b5532f'; g.fillRect(0, 0, 256, 128);
    for (let y = 0; y < 128; y += 16) { g.fillStyle = 'rgba(232,190,96,0.75)'; g.fillRect(0, y + 6, 256, 3); g.fillStyle = 'rgba(232,190,96,0.35)'; g.fillRect(0, y + 11, 256, 1.5); }
    for (let x = 0; x < 256; x += 2) { g.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.08})`; g.fillRect(x, 0, 1, 128); }
  }, 20);
}

/** a face for the head (flat view from the front, painted soft and simple: big calm eyes, thin brows, a small nose, a gentle smile). `blink`: the eyes shut. The head is a sphere projected flat, so x and y are the face */
export function face(blink = false): THREE.CanvasTexture {
  return paint(512, 512, (g) => {
    const skin = g.createRadialGradient(256, 250, 30, 256, 256, 300); skin.addColorStop(0, '#f8dcc4'); skin.addColorStop(0.7, '#efcaae'); skin.addColorStop(1, '#d9ab8e'); g.fillStyle = skin; g.fillRect(0, 0, 512, 512);
    for (const s of [-1, 1]) {                                                                                           // blush, brows, eyes
      const cx = 256 + s * 100;
      const b = g.createRadialGradient(cx, 330, 4, cx, 330, 52); b.addColorStop(0, 'rgba(232,120,110,0.42)'); b.addColorStop(1, 'rgba(232,120,110,0)'); g.fillStyle = b; g.fillRect(cx - 60, 270, 120, 120);
      g.strokeStyle = '#4a3226'; g.lineCap = 'round'; g.lineWidth = 7; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(cx - s * 56, 222); g.quadraticCurveTo(cx - s * 4, 196, cx + s * 42, 214); g.stroke(); g.lineWidth = 3; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(cx - s * 56, 222); g.quadraticCurveTo(cx - s * 4, 200, cx + s * 42, 214); g.stroke(); g.globalAlpha = 1;
      if (blink) {                                                                                                       // shut: a soft curve with short lashes
        g.strokeStyle = '#2e1d16'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx - 42, 262); g.quadraticCurveTo(cx, 284, cx + 42, 262); g.stroke();
        g.lineWidth = 3; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(cx + k * 15, 276 - Math.abs(k) * 2); g.lineTo(cx + k * 18, 288 - Math.abs(k)); g.stroke(); }
      } else {
        g.fillStyle = '#fbf3ea'; g.beginPath(); g.ellipse(cx, 266, 44, 29, 0, 0, 6.283); g.fill();                         // white of the eye, then the dark iris and its light
        const iris = g.createRadialGradient(cx, 268, 4, cx, 268, 28); iris.addColorStop(0, '#1c120e'); iris.addColorStop(0.6, '#4a2c1c'); iris.addColorStop(1, '#2a1912'); g.fillStyle = iris; g.beginPath(); g.ellipse(cx, 268, 25, 27, 0, 0, 6.283); g.fill();
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx - 9, 257, 7, 0, 6.283); g.fill(); g.globalAlpha = 0.6; g.beginPath(); g.arc(cx + 10, 279, 3.5, 0, 6.283); g.fill(); g.globalAlpha = 1;
        g.save(); g.beginPath(); g.ellipse(cx, 266, 44, 29, 0, 0, 6.283); g.clip(); g.fillStyle = 'rgba(120,70,50,0.28)'; g.fillRect(cx - 50, 232, 100, 16); g.restore();   // the lid's shadow
        g.strokeStyle = '#2e1d16'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx - s * 46, 272); g.quadraticCurveTo(cx - s * 14, 232, cx + s * 44, 258); g.stroke();   // the upper lid and a flick of lash at the outer corner
        g.lineWidth = 4; g.beginPath(); g.moveTo(cx + s * 44, 258); g.lineTo(cx + s * 56, 250); g.stroke();
        g.strokeStyle = 'rgba(150,90,70,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 34, 292); g.quadraticCurveTo(cx, 302, cx + 34, 292); g.stroke();
      }
    }
    g.strokeStyle = 'rgba(160,100,80,0.65)'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(250, 290); g.quadraticCurveTo(244, 330, 238, 344); g.quadraticCurveTo(250, 354, 268, 346); g.stroke();   // the nose
    g.fillStyle = 'rgba(150,90,70,0.4)'; g.beginPath(); g.ellipse(244, 350, 5, 3, 0, 0, 6.283); g.ellipse(262, 350, 5, 3, 0, 0, 6.283); g.fill();
    g.fillStyle = '#c9695f'; g.beginPath(); g.moveTo(222, 396); g.quadraticCurveTo(256, 424, 290, 396); g.quadraticCurveTo(256, 410, 222, 396); g.fill();                                     // the smile: lips, soft corners, dimples
    g.fillStyle = '#d98578'; g.beginPath(); g.moveTo(224, 398); g.quadraticCurveTo(256, 438, 288, 398); g.quadraticCurveTo(256, 420, 224, 398); g.fill();
    g.strokeStyle = 'rgba(120,50,44,0.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(218, 394); g.quadraticCurveTo(256, 418, 294, 394); g.stroke();
    g.strokeStyle = 'rgba(160,100,80,0.4)'; g.lineWidth = 3; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 46, 384); g.quadraticCurveTo(256 + s * 52, 396, 256 + s * 44, 408); g.stroke(); }
  }, blink ? 22 : 21, false);
}

/** hair: dark strands with a soft highlight; the hole in the front (alpha 0) is the face, with a parted fringe and two locks at the sides. Projected flat like the face */
export function hair(): THREE.CanvasTexture {
  return paint(512, 512, (g, r) => {
    g.fillStyle = '#231915'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 700; i++) { const x = r() * 512, y = r() * 512, l = 30 + r() * 90; g.strokeStyle = `hsla(${18 + r() * 10},${20 + r() * 20}%,${8 + r() * 24}%,${0.25 + r() * 0.4})`; g.lineWidth = 0.8 + r() * 1.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (r() - 0.5) * 20 + (x < 256 ? 8 : -8), y + l / 2, x + (x - 256) * 0.04, y + l); g.stroke(); }
    const hl = g.createLinearGradient(0, 40, 0, 200); hl.addColorStop(0, 'rgba(255,230,200,0)'); hl.addColorStop(0.5, 'rgba(255,230,200,0.22)'); hl.addColorStop(1, 'rgba(255,230,200,0)'); g.fillStyle = hl; g.fillRect(60, 40, 392, 160);   // the sheen
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';                                                // the face opening: from a centre parting, sweeping down at the temples
    g.beginPath(); g.moveTo(256, 152); g.bezierCurveTo(220, 150, 160, 168, 148, 250); g.bezierCurveTo(138, 330, 150, 400, 190, 452); g.bezierCurveTo(215, 480, 300, 480, 326, 452); g.bezierCurveTo(366, 400, 378, 330, 364, 250); g.bezierCurveTo(352, 168, 292, 150, 256, 152); g.fill();
    g.globalCompositeOperation = 'source-over';                                                                           // the fringe: two soft swoops from the parting down to the temples, with strands in them
    for (const k of [-1, 1]) {
      g.fillStyle = '#231915'; g.beginPath(); g.moveTo(256, 150); g.bezierCurveTo(256 + k * 70, 150, 256 + k * 118, 200, 256 + k * 120, 290); g.bezierCurveTo(256 + k * 96, 236, 256 + k * 50, 196, 256, 178); g.closePath(); g.fill();
      g.save(); g.clip(); g.strokeStyle = 'rgba(255,225,190,0.16)'; g.lineWidth = 2; for (let j = 0; j < 9; j++) { g.beginPath(); g.moveTo(256, 150 + j * 3); g.bezierCurveTo(256 + k * (60 + j * 6), 154 + j * 5, 256 + k * (100 + j * 2), 210 + j * 6, 256 + k * (118 - j * 2), 290); g.stroke(); } g.restore();
    }
  }, 23, false);
}

/** a small framed photograph: a small hand in an old, warm hand, with a lantern between them (the first memory) */
export function photo(): THREE.CanvasTexture {
  return paint(256, 192, (g, r) => {
    const sk = g.createLinearGradient(0, 0, 0, 192); sk.addColorStop(0, '#f1d6a4'); sk.addColorStop(1, '#c98b52'); g.fillStyle = sk; g.fillRect(0, 0, 256, 192);
    g.fillStyle = '#5a4a38'; g.beginPath(); g.moveTo(0, 150); g.quadraticCurveTo(90, 110, 256, 140); g.lineTo(256, 192); g.lineTo(0, 192); g.fill();
    g.fillStyle = '#3a2c20'; g.fillRect(40, 20, 8, 80); g.fillRect(208, 10, 8, 90);
    const lamp = g.createRadialGradient(128, 112, 2, 128, 112, 60); lamp.addColorStop(0, 'rgba(255,240,170,1)'); lamp.addColorStop(1, 'rgba(255,200,90,0)'); g.fillStyle = lamp; g.fillRect(60, 50, 140, 130);
    g.fillStyle = '#b0402a'; g.fillRect(120, 98, 16, 24); g.fillStyle = '#ffe9a0'; g.fillRect(123, 102, 10, 16);
    g.fillStyle = '#d9a67e'; g.beginPath(); g.ellipse(168, 150, 38, 18, -0.2, 0, 6.3); g.fill(); g.beginPath(); g.ellipse(94, 154, 20, 12, 0.2, 0, 6.3); g.fill();   // the old hand and the small hand
    speckle(g, r, 256, 192, 800, '#ffffff', 0.12);
  }, 24, false);
}

/** a soft parallelogram of morning sun on the floor, with the cross of the window frame in it; additive */
export function sunPatch(): THREE.CanvasTexture {
  return paint(256, 256, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.filter = 'blur(5px)'; g.fillStyle = '#fff';
    for (const [x, y] of [[26, 26], [136, 26], [26, 136], [136, 136]]) g.fillRect(x, y, 94, 94);
    g.filter = 'none';
  }, 25, false);
}

/** a bamboo-and-paper lampshade glow, warm in the middle */
export function lampGlow(): THREE.CanvasTexture {
  return paint(64, 128, (g) => { const l = g.createLinearGradient(0, 0, 0, 128); l.addColorStop(0, '#ffcf86'); l.addColorStop(0.5, '#ffe7b4'); l.addColorStop(1, '#ffc376'); g.fillStyle = l; g.fillRect(0, 0, 64, 128); g.fillStyle = 'rgba(140,86,40,0.45)'; for (const y of [10, 64, 118]) g.fillRect(0, y, 64, 3); for (const x of [0, 32]) g.fillRect(x, 0, 3, 128); }, 26, false);
}
