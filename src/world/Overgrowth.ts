import * as THREE from 'three';
import type { Mats } from '../materials/Materials';
import type { Overgrowth } from '../packs/schema';
import type { Stem } from './GateRuins';
import { chunked, fernGeometry, grassGeometry, mossGeometry, type Item, type Spot, type UndergrowthHost } from './Undergrowth';


/** Climbing vine: ~18 small leafy sprig cards spiralling up a unit-height stem; unit height 1 (instances scale it). */
export function vineGeometry(rand: () => number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], leaf: number[] = [], idx: number[] = [];
  const N = 18, Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < N; i++) {
    const t = (i + rand() * 0.6) / N, a = t * 10.5 + rand() * 0.8, e = 0.35 + rand() * 0.55, ph = rand();
    const D = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const S = new THREE.Vector3().crossVectors(Y, D).normalize();
    const L = 0.2 + rand() * 0.09, W = L * 1.05;
    const B = new THREE.Vector3(Math.cos(a) * 0.045, t, Math.sin(a) * 0.045);
    const base = pos.length / 3;
    for (const v of [0, 1]) for (const u of [0, 1]) {
      const p = B.clone().addScaledVector(S, (u - 0.5) * W).addScaledVector(D, v * L);
      pos.push(p.x, p.y, p.z); uv.push(u, v);
      const k = 0.55 + 0.45 * t; col.push(k, k, k); leaf.push(ph, v * 0.4);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 2));
  g.setIndex(idx);
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

/** Strand of small blossoms spiralling up a unit-height stem (cards face outward; per-vertex tints: white, pink, violet, yellow). */
function flowerStrandGeometry(rand: () => number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], leaf: number[] = [], idx: number[] = [];
  const N = 16, tints: [number, number, number][] = [[1, 1, 1], [1, 0.72, 0.84], [0.82, 0.74, 1], [1, 0.95, 0.62], [1, 0.8, 0.75]];
  for (let i = 0; i < N; i++) {
    const t = (i + rand() * 0.7) / N, a = t * 11 + rand() * 1.2, S = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), R = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const sz = 0.1 + rand() * 0.07, B = new THREE.Vector3(Math.cos(a) * 0.07, t, Math.sin(a) * 0.07), tint = tints[Math.floor(rand() * tints.length)], ph = rand();
    const base = pos.length / 3;
    for (const v of [0, 1]) for (const u of [0, 1]) {
      const p = B.clone().addScaledVector(S, (u - 0.5) * sz).addScaledVector(new THREE.Vector3(0, 1, 0), (v - 0.5) * sz).addScaledVector(R, 0.01);
      pos.push(p.x, p.y, p.z); uv.push(u, v); const k = 0.8 + 0.2 * t; col.push(tint[0] * k, tint[1] * k, tint[2] * k); leaf.push(ph, v * 0.3);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

/**
 * Reclaimed-Future overgrowth: extra weeds, fern drifts, moss carpets and climbing vines on gate posts, stone lanterns
 * and stair edges. All of it uses `grow` materials whose vertex shader scales each instance from its own origin by the
 * local "future" weight (0 -> 1 as the timelapse reaches it), so layers never pop or overlap coplanar surfaces: they
 * grow out of nothing. Coverage multipliers and scale come from the pack's `overgrowth` block.
 */
export function buildOvergrowth(w: UndergrowthHost, mats: Mats, rand: () => number, og: Overgrowth, stems: Stem[], lanterns: Spot[]): THREE.Group {
  const out = new THREE.Group(); out.name = 'overgrowth';
  const P = w.path, S = og.targetScale;
  const tone = (r: number, g: number, b: number, j = 0.2) => new THREE.Color(r * (1 - j + rand() * 2 * j), g * (1 - j + rand() * 2 * j), b * (1 - j + rand() * 2 * j));
  const Y = new THREE.Vector3(0, 1, 0);
  const tiltAt = (x: number, z: number): THREE.Vector3 => {
    const e = 0.7, dx = w.terrainAt(x + e, z) - w.terrainAt(x - e, z), dz = w.terrainAt(x, z + e) - w.terrainAt(x, z - e);
    return new THREE.Vector3(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
  };
  void Y;

  const scatter = (count: number, hwExtra: [number, number], clump: [number, number], rad: number, make: (x: number, z: number) => Item, onPath = 0): Item[] => {
    const res: Item[] = [];
    for (let i = 0; i < count; i++) {
      const s = rand() * P.total, sg = P.segAt(s), hw = sg.width / 2, side = rand() < 0.5 ? -1 : 1;
      const lat = rand() < onPath ? side * hw * rand() : side * (hw + hwExtra[0] + Math.pow(rand(), 1.5) * (hwExtra[1] - hwExtra[0]));
      const f = w.frame(s, lat), k = clump[0] + Math.floor(rand() * (clump[1] - clump[0] + 1));
      for (let j = 0; j < k; j++) {
        const a = rand() * 6.283, r = Math.sqrt(rand()) * rad, x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r;
        if (w.nearPad(x, z, -1)) continue;
        const it = make(x, z); if (w.trail.distance(x, z, 1) > 0.1) res.push(it);
      }
    }
    return res;
  };

  // weeds: tall grass tufts, thickest along step edges, some sprouting through the treads themselves
  if (og.weeds > 0) {
    const n = Math.round(1900 * og.weeds);
    const items = scatter(n, [0.05, 14], [3, 6], 1.0, (x, z) => { const k = (0.8 + rand() * 1.0) * S; return { x, y: w.groundAt(x, z) - 0.01, z, yaw: rand() * 6.283, sx: k, sy: k * (0.9 + rand() * 0.7), sz: k, c: tone(0.9, 1.0, 0.6, 0.25) }; }, 0.18);
    out.add(chunked(grassGeometry(), mats.grassG, items, 'weeds-future', 144));
  }
  // ferns: dense drifts
  if (og.ferns > 0) {
    const n = Math.round(800 * og.ferns);
    const items = scatter(n, [0.3, 16], [3, 6], 1.5, (x, z) => { const k = (0.8 + rand() * 0.9) * S; return { x, y: w.groundAt(x, z) - 0.01, z, yaw: rand() * 6.283, sx: k, sy: k * (0.85 + rand() * 0.5), sz: k, c: tone(0.85, 1.0, 0.75, 0.2) }; });
    out.add(chunked(fernGeometry(), mats.fernG, items, 'ferns-future', 144));
  }
  // moss carpets over treads edges, lantern feet and the forest floor
  if (og.moss > 0) {
    const items: Item[] = [];
    const patch = (x: number, z: number, size: number): void => { items.push({ x, y: w.groundAt(x, z) + 0.02, z, yaw: rand() * 6.283, sx: size * S, sy: 0.6 + rand() * 0.5, sz: size * S * (0.8 + rand() * 0.4), tilt: tiltAt(x, z), c: tone(0.5, 0.66, 0.45, 0.18) }); };
    const nb = Math.round(700 * og.moss);
    for (let i = 0; i < nb; i++) {
      const s = rand() * P.total, sg = P.segAt(s), side = rand() < 0.5 ? -1 : 1, f = w.frame(s, side * (sg.width / 2 * (rand() < 0.4 ? rand() : 1) + rand() * 5));
      if (w.nearPad(f.x, f.z, -1)) continue;
      patch(f.x, f.z, 1.2 + rand() * 2.0);
    }
    for (const l of lanternsOnly(lanterns)) for (let j = 0; j < 3; j++) { const a = rand() * 6.283, r = 0.2 + rand() * 0.6; patch(l.x + Math.cos(a) * r, l.z + Math.sin(a) * r, 0.7 + rand() * 0.6); }
    out.add(chunked(mossGeometry(), mats.mossG, items, 'moss-future', 144));
  }
  // vines: gate posts, stone lanterns, stair edges
  if (og.vines > 0) {
    const geo = vineGeometry(rand);
    const items: Item[] = [], cover = og.vines, gate = og.vines * og.gateVines;                    // the gates get fewer vines than the lanterns and the stairs
    const flowerItems: Item[] = [], white = () => tone(1, 1, 1, 0.08), dir = new THREE.Vector3();
    // vines and blossoms follow every pillar and beam in its FINAL 2126 pose (leaning, fallen or sunken), so they hug the wood
    for (const st of stems) {
      dir.set(st.bx - st.ax, st.by - st.ay, st.bz - st.az); const len = dir.length(); if (len < 0.2) continue; dir.divideScalar(len);
      const tilt = dir.clone(), off = st.kind === 'pillar' ? 0.17 : 0.13, k = (1.0 + rand() * 0.5) * S;
      for (let j = 0; j < (st.kind === 'pillar' ? 2 : 1); j++) {
        if (rand() > 0.94 * gate) continue;
        const a = rand() * 6.283, ox = Math.cos(a) * off * 0.4, oz = Math.sin(a) * off * 0.4;
        items.push({ x: st.ax + ox, y: st.ay - 0.02, z: st.az + oz, yaw: rand() * 6.283, sx: k, sy: Math.min(len * (0.85 + rand() * 0.2), 4.2) / 1.0, sz: k, tilt, c: tone(0.85, 1.0, 0.7, 0.2) });
      }
      if (rand() < 0.8 * gate) flowerItems.push({ x: st.ax, y: st.ay + 0.05, z: st.az, yaw: rand() * 6.283, sx: S, sy: Math.min(len, 3.6) * (0.7 + rand() * 0.3), sz: S, tilt, c: white() });
      if (st.kind === 'beam' && rand() < 0.8 * gate) { // curtain of vines hanging off the beam
        for (let h = 0; h < 2; h++) { const t = rand(); items.push({ x: st.ax + (st.bx - st.ax) * t, y: st.ay + (st.by - st.ay) * t - 0.08, z: st.az + (st.bz - st.az) * t, yaw: rand() * 6.283, sx: S * 0.8, sy: 0.7 + rand() * 1.1, sz: S * 0.8, tilt: new THREE.Vector3(0, -1, 0), c: tone(0.85, 1.0, 0.7, 0.2) }); }
      }
    }
    for (const l of lanterns) { if (rand() > 0.9 * cover) continue; const k = (1.1 + rand() * 0.5) * S; items.push({ x: l.x + (rand() - 0.5) * 0.2, y: l.y, z: l.z + (rand() - 0.5) * 0.2, yaw: rand() * 6.283, sx: k, sy: (1.4 + rand() * 0.9) * (l.s ?? 1), sz: k, c: tone(0.85, 1.0, 0.7, 0.2) }); }
    const ne = Math.round(260 * cover);
    for (let i = 0; i < ne; i++) {
      const s = rand() * P.total, sg = P.segAt(s), side = rand() < 0.5 ? -1 : 1, f = w.frame(s, side * (sg.width / 2 + 0.12));
      if (w.nearPad(f.x, f.z, -2)) continue;
      const k = (0.9 + rand() * 0.5) * S;
      items.push({ x: f.x, y: w.groundAt(f.x, f.z) - 0.05, z: f.z, yaw: rand() * 6.283, sx: k, sy: 0.6 + rand() * 0.9, sz: k, c: tone(0.85, 1.0, 0.7, 0.2) });
    }
    out.add(chunked(geo, mats.vine, items, 'vines-future', 144));
    if (flowerItems.length) out.add(chunked(flowerStrandGeometry(rand), mats.flowerG, flowerItems, 'flowers-future', 144));
  }
  return out;
}

const lanternsOnly = (l: Spot[]): Spot[] => l;
