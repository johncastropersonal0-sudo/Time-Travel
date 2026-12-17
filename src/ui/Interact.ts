import type * as THREE from 'three';
import type { World } from '../world/World';
import { ERA_DATA } from '../era/EraData';
import { packAt } from '../packs/registry';
import type { LandmarkId } from '../packs/schema';
import type { EraId } from '../materials/Weathering';

const LANTERN_REACH = 3.4;   // metres
const LANTERN_AIM = 0.72;    // cos of aim cone
const NOTE_REACH = 16;
const NOTE_LEAVE = 24;

/**
 * Minimal exploration prompts: E (or click while locked) lights/snuffs an aimed stone lantern, or reads a short
 * era-aware note at a landmark. Allocation-free per frame; DOM touched only when the text changes.
 */
export class Interactor {
  private prompt = document.getElementById('prompt')!;
  private note = document.getElementById('note')!;
  private lastPrompt = '';
  private action: 'none' | 'lantern' | 'note' = 'none';
  private target = -1; private landmark = '';
  private noteFor = ''; private noteTimer = 0;
  private era: EraId = 0;

  constructor(private world: World, private bilingual: () => boolean) {}

  private setPrompt(t: string): void {
    if (t === this.lastPrompt) return;
    this.lastPrompt = t; this.prompt.textContent = t; this.prompt.style.opacity = t ? '1' : '0';
  }

  update(dt: number, cam: THREE.Vector3, fwd: THREE.Vector3, era: EraId): void {
    if (era !== this.era) { this.era = era; if (this.noteFor) this.showNote(this.noteFor); }
    const L = this.world.lanterns, off = this.world.lanternOff.array as Float32Array;
    let best = -1, bd = LANTERN_REACH * LANTERN_REACH;
    for (let i = 0; i < (era === 3 ? 0 : L.length); i++) { // in the Reclaimed Future the lanterns are cold, leaning or fallen: nothing to light
      const p = L[i], dx = p.x - cam.x, dy = p.y - cam.y, dz = p.z - cam.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > bd) continue;
      if ((dx * fwd.x + dy * fwd.y + dz * fwd.z) / Math.sqrt(d2) < LANTERN_AIM) continue;
      bd = d2; best = i;
    }
    let lm = '', ld = NOTE_REACH * NOTE_REACH;
    for (const l of this.world.landmarks) {
      const dx = l.x - cam.x, dz = l.z - cam.z, d2 = dx * dx + dz * dz;
      if (d2 < ld) { ld = d2; lm = l.id; }
    }
    const bi = this.bilingual();
    if (best >= 0) {
      this.action = 'lantern'; this.target = best;
      const lit = off[best] < 0.5;
      this.setPrompt(lit ? (bi ? 'E · Snuff the lantern  /  火を消す' : 'E · Snuff the lantern') : (bi ? 'E · Light the lantern  /  火を灯す' : 'E · Light the lantern'));
    } else if (lm) {
      this.action = 'note'; this.landmark = lm;
      this.setPrompt(this.noteFor === lm ? '' : (bi ? 'E · Read the note  /  案内を読む' : 'E · Read the note'));
    } else { this.action = 'none'; this.setPrompt(''); }
    if (this.noteFor) {
      this.noteTimer -= dt;
      const l = this.world.landmarks.find((x) => x.id === this.noteFor);
      const far = l ? (l.x - cam.x) ** 2 + (l.z - cam.z) ** 2 > NOTE_LEAVE * NOTE_LEAVE : true;
      if (this.noteTimer <= 0 || far) this.hideNote();
    }
  }

  /** E key or click while pointer-locked */
  activate(): void {
    if (this.action === 'lantern' && this.target >= 0) {
      const a = this.world.lanternOff, v = a.array as Float32Array;
      v[this.target] = v[this.target] > 0.5 ? 0 : 1; a.needsUpdate = true;
    } else if (this.action === 'note') {
      if (this.noteFor === this.landmark) this.hideNote(); else this.showNote(this.landmark);
    }
  }

  private showNote(id: string): void {
    const lm = this.world.landmarks.find((l) => l.id === id)!;
    const e = ERA_DATA[this.era], t = packAt(this.era).notes[id as LandmarkId], bi = this.bilingual();
    this.noteFor = id; this.noteTimer = 14;
    this.note.innerHTML = '';
    const h = document.createElement('div'); h.className = 'nh'; h.textContent = bi ? `${lm.en} · ${lm.ja}` : lm.en;
    const s = document.createElement('div'); s.className = 'ns'; s.textContent = bi ? `${e.yearLabel} · ${e.name.en} · ${e.name.ja}` : `${e.yearLabel} · ${e.name.en}`;
    const p = document.createElement('div'); p.textContent = t.en;
    this.note.append(h, s, p);
    if (bi) { const j = document.createElement('div'); j.className = 'nj'; j.textContent = t.ja; this.note.append(j); }
    this.note.style.opacity = '1';
  }

  private hideNote(): void { this.noteFor = ''; this.note.style.opacity = '0'; }
}
