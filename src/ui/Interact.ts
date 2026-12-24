import type * as THREE from 'three';
import type { World } from '../world/World';
import { ERA_DATA } from '../era/EraData';
import { packAt } from '../packs/registry';
import type { LandmarkId, Text } from '../packs/schema';
import type { EraId } from '../materials/Weathering';
import { keys } from '../core/Keys';

const LANTERN_REACH = 3.4;   // metres
const LANTERN_AIM = 0.72;    // cos of aim cone
const NOTE_REACH = 16;
const NOTE_LEAVE = 24;
const STORY = '*';            // the note panel holds a text of the journey

/** something that wants to be asked first what the player is looking at (the journey's clues and machines) */
export interface Aimable { /** nothing can be used just now: no prompts, no notes */ readonly busy: boolean; aim(cam: THREE.Vector3, fwd: THREE.Vector3): Text | null; use(): void }

/**
 * Minimal exploration prompts: E (or click while locked) uses what the journey has under the crosshair, else lights / snuffs an aimed
 * stone lantern, else reads a short era-aware note at a landmark. Allocation-free per frame; DOM touched only when the text changes.
 */
export class Interactor {
  private prompt = document.getElementById('prompt')!;
  private note = document.getElementById('note')!;
  private lastPrompt = '';
  private action: 'none' | 'lantern' | 'note' | 'story' | 'home' | 'charm' = 'none';
  /** a note opens: whatever is said at the same place has to stop */
  onNote: (() => void) | null = null;
  /** a lantern has been lit (or put out) */
  onLantern: ((lit: boolean) => void) | null = null;
  /** seconds the note of this place has been on offer: the prompt goes away by itself, E still works */ private offered = 0; private offeredAt = '';
  /** asked before lanterns and notes */
  story: Aimable | null = null;
  /** the playable house: asked after the journey, when the journey has nothing under the crosshair */
  home: Aimable | null = null;
  /** small things to find on the mountain (the hidden foxes): asked last */
  charm: Aimable | null = null;
  private asked: Text | null = null; private askedBi = false; private askedText = '';
  private target = -1; private landmark = '';
  private noteFor = ''; private noteTimer = 0; private noteAt = { x: 0, z: 0 }; private cam = { x: 0, z: 0 };
  private era: EraId = 0;

  constructor(private world: World, private bilingual: () => boolean) {}

  private setPrompt(t: string): void {
    if (t === this.lastPrompt) return;
    this.lastPrompt = t; this.prompt.textContent = t; this.prompt.style.opacity = t ? '1' : '0';
  }

  update(dt: number, cam: THREE.Vector3, fwd: THREE.Vector3, era: EraId): void {
    if (era !== this.era) { this.era = era; if (this.noteFor && this.noteFor !== STORY) this.showNote(this.noteFor); }
    this.cam.x = cam.x; this.cam.z = cam.z;
    if (this.story?.busy) { this.action = 'none'; this.setPrompt(''); this.hideNote(); return; }
    let ask = this.story?.aim(cam, fwd) ?? null, home = false;
    if (!ask) { ask = this.home?.aim(cam, fwd) ?? null; home = !!ask; }
    let charm = false; if (!ask) { ask = this.charm?.aim(cam, fwd) ?? null; charm = !!ask; }
    if (ask) {
      if (ask !== this.asked || this.askedBi !== this.bilingual()) { this.asked = ask; this.askedBi = this.bilingual(); this.askedText = this.askedBi ? `${keys.label('interact')} · ${ask.en}  /  ${ask.ja}` : `${keys.label('interact')} · ${ask.en}`; }
      this.action = charm ? 'charm' : home ? 'home' : 'story'; this.setPrompt(this.askedText); this.fadeNote(dt, cam);
      return;
    }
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
      this.setPrompt(lit ? (bi ? `${keys.label('interact')} · Snuff the lantern  /  火を消す` : `${keys.label('interact')} · Snuff the lantern`) : (bi ? `${keys.label('interact')} · Light the lantern  /  火を灯す` : `${keys.label('interact')} · Light the lantern`));
    } else if (lm) {
      this.action = 'note'; this.landmark = lm;
      if (this.offeredAt !== lm) { this.offeredAt = lm; this.offered = 0; } this.offered += dt;
      this.setPrompt(this.noteFor === lm || this.offered > 9 ? '' : (bi ? `${keys.label('interact')} · Read the note  /  案内を読む` : `${keys.label('interact')} · Read the note`));
    } else { this.action = 'none'; this.offeredAt = ''; this.setPrompt(''); }
    this.fadeNote(dt, cam);
  }
  private fadeNote(dt: number, cam: THREE.Vector3): void {
    if (!this.noteFor) return;
    this.noteTimer -= dt;
    if (this.noteTimer <= 0 || (this.noteAt.x - cam.x) ** 2 + (this.noteAt.z - cam.z) ** 2 > NOTE_LEAVE * NOTE_LEAVE) this.hideNote();
  }

  /** E key or click while pointer-locked */
  activate(): void {
    if (this.action === 'story') this.story?.use();
    else if (this.action === 'home') this.home?.use();
    else if (this.action === 'charm') this.charm?.use();
    else if (this.action === 'lantern' && this.target >= 0) {
      const a = this.world.lanternOff, v = a.array as Float32Array;
      v[this.target] = v[this.target] > 0.5 ? 0 : 1; a.needsUpdate = true; this.onLantern?.(v[this.target] < 0.5);
    } else if (this.action === 'note') {
      if (this.noteFor === this.landmark) this.hideNote(); else this.showNote(this.landmark);
    }
  }

  private showNote(id: string): void {
    const lm = this.world.landmarks.find((l) => l.id === id)!;
    const e = ERA_DATA[this.era];
    this.noteFor = id; this.noteTimer = 14; this.noteAt.x = lm.x; this.noteAt.z = lm.z;
    this.write(lm, this.bilingual() ? `${e.yearLabel} · ${e.name.en} · ${e.name.ja}` : `${e.yearLabel} · ${e.name.en}`, packAt(this.era).notes[id as LandmarkId]);
  }
  /** a text of the journey in the same panel; stays while the player is near and has had time to read it */
  read(title: Text, sub: string, text: Text): void {
    this.noteFor = STORY; this.noteTimer = 8 + text.en.length * 0.07; this.noteAt.x = this.cam.x; this.noteAt.z = this.cam.z;
    this.write(title, sub, text);
  }
  private write(title: Text, sub: string, t: Text): void {
    const bi = this.bilingual(); this.onNote?.();
    this.note.innerHTML = '';
    const h = document.createElement('div'); h.className = 'nh'; h.textContent = bi ? `${title.en} · ${title.ja}` : title.en;
    const s = document.createElement('div'); s.className = 'ns'; s.textContent = sub;
    const p = document.createElement('div'); p.textContent = t.en;
    this.note.append(h, s, p);
    if (bi) { const j = document.createElement('div'); j.className = 'nj'; j.textContent = t.ja; this.note.append(j); }
    this.note.style.opacity = '1';
  }

  hideNote(): void { if (this.noteFor) { this.noteFor = ''; this.note.style.opacity = '0'; } }
}
