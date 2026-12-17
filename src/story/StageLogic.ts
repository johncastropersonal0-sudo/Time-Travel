import type { CluePack, JourneyPack, StagePack } from '../packs/schema';

/** what happened when a part of the machine was used */
export type Used = 'sealed' | 'turn' | 'ring' | 'wrong' | 'place' | 'solved' | 'listen' | 'take' | 'drop' | 'nothing';

/**
 * The rules of the journey, without any graphics: which stage is on, which clues have been read, how the machine stands. Everything
 * comes from the journey pack. A machine stays sealed until every clue of its stage has been read; solving it finishes the stage.
 */
export class StageLogic {
  index = 0;
  readonly found = new Set<string>();
  /** telegraph: the taps entered so far. dials: face showing on each drum; tiles: quarter turns of each piece; sequence: bells struck so far; parts: 1 per piece put back */
  state: number[] = [];
  solved = false;

  constructor(readonly pack: JourneyPack, saved: string | null = null) {
    this.enter(0);
    this.restore(saved);
  }

  get stage(): StagePack { return this.pack.stages[this.index]; }
  get sealed(): boolean { return this.stage.clues.some((c) => !this.found.has(c.id)); }
  get nextIndex(): number { return Math.max(0, this.pack.stages.findIndex((s) => s.id === this.stage.next)); }
  /** first clue that has not been read yet */
  get nextClue(): CluePack | null { return this.stage.clues.find((c) => !this.found.has(c.id)) ?? null; }
  /** how many things there are to use on this machine */
  get parts(): number { const p = this.stage.machine.puzzle; return p.kind === 'dials' || p.kind === 'tiles' ? p.answer.length : p.kind === 'sluice' ? p.links.length : p.kind === 'telegraph' ? 3 : p.kind === 'gate' ? 2 : p.kind === 'restore' ? p.pieces.length * 2 : p.kind === 'sequence' || p.kind === 'parts' ? p.options.length : 1; }

  enter(index: number): void {
    this.index = index; this.found.clear(); this.solved = false;
    const p = this.stage.machine.puzzle;
    this.state = p.kind === 'dials' || p.kind === 'tiles' || p.kind === 'sluice' ? [...p.start] : p.kind === 'restore' ? p.pieces.map(() => 0) : p.kind === 'gate' ? [0] : p.kind === 'parts' ? p.options.map(() => 0) : [];
  }

  /** returns true the first time */
  read(id: string): boolean {
    if (this.found.has(id) || !this.stage.clues.some((c) => c.id === id)) return false;
    this.found.add(id);
    return true;
  }

  use(part: number): Used {
    const p = this.stage.machine.puzzle;
    if (this.solved || part < 0 || part >= this.parts) return 'nothing';
    if (this.sealed) return 'sealed';
    if (p.kind === 'dials') {
      this.state[part] = (this.state[part] + 1) % p.options.length;
      this.solved = p.answer.every((a, i) => a === this.state[i]);
      return this.solved ? 'solved' : 'turn';
    }
    if (p.kind === 'restore') {                                                    // parts: the pieces, then the places. state per piece: 0 lies there, 1 is carried, 2 is back in place
      const n = p.pieces.length, held = this.state.indexOf(1);
      if (part < n) {
        if (this.state[part] === 2) return 'nothing';
        if (held >= 0) this.state[held] = 0;                                       // one at a time: the piece in the hands goes back down
        if (held === part) return 'drop';
        this.state[part] = 1; return 'take';
      }
      if (held < 0 || this.state[p.answer.indexOf(part - n)] === 2) return 'nothing';        // nothing in the hands, or the place is already filled
      if (p.answer[held] !== part - n) { this.state[held] = 0; return 'wrong'; }
      this.state[held] = 2; this.solved = this.state.every((v) => v === 2);
      return this.solved ? 'solved' : 'place';
    }
    if (p.kind === 'gate') {                                                       // parts: 0 go on, 1 turn back. state[0]: views judged right so far; one wrong choice starts over
      const round = this.state[0], right = p.rounds[round] > 0 ? 1 : 0;
      if (part !== right) { this.state = [0]; return 'wrong'; }
      this.state = [round + 1]; this.solved = round + 1 === p.rounds.length;
      return this.solved ? 'solved' : 'place';
    }
    if (p.kind === 'telegraph') {                                                  // parts: 0 short key, 1 long key, 2 listen
      if (part === 2) { this.state = []; return 'listen'; }
      this.state.push(part);
      if (this.state.length < p.pattern.length) return 'ring';
      this.solved = p.pattern.every((v, i) => v === this.state[i]); this.state = [];     // only the whole message is judged; a wrong one is wiped
      return this.solved ? 'solved' : 'wrong';
    }
    if (p.kind === 'sluice') {
      for (const g of p.links[part]) this.state[g] ^= 1;
      this.solved = this.state.every((g) => g === 1);
      return this.solved ? 'solved' : 'turn';
    }
    if (p.kind === 'tiles') {
      this.state[part] = (this.state[part] + 1) % p.turns;
      this.solved = p.answer.every((a, i) => a === this.state[i]);
      return this.solved ? 'solved' : 'turn';
    }
    if (p.kind === 'sequence') {
      if (p.answer[this.state.length] !== part) { const first = p.answer[0] === part; this.state = first ? [part] : []; return first && p.answer.length > 1 ? 'ring' : 'wrong'; }
      this.state.push(part);
      this.solved = this.state.length === p.answer.length;
      return this.solved ? 'solved' : 'ring';
    }
    if (p.kind === 'parts') {
      if (this.state[part]) return 'nothing';
      this.state[part] = 1;
      this.solved = this.state.every((v) => v === 1);
      return this.solved ? 'solved' : 'place';
    }
    this.solved = true;
    return 'solved';
  }

  /** a solved stage is saved as the start of the next one, so a page closed during the time travel continues where it was going */
  save(): string {
    return JSON.stringify(this.solved ? { journey: this.pack.id, stage: this.stage.next, found: [] } : { journey: this.pack.id, stage: this.stage.id, found: [...this.found] });
  }
  private restore(saved: string | null): void {
    if (!saved) return;
    try {
      const s = JSON.parse(saved) as { journey?: string; stage?: string; found?: unknown }, i = this.pack.stages.findIndex((x) => x.id === s.stage);
      if (s.journey !== this.pack.id || i < 0) return;                    // another journey, or a stage that no longer exists: start over
      this.enter(i);
      if (Array.isArray(s.found)) for (const id of s.found) if (typeof id === 'string') this.read(id);
    } catch { /* a corrupt save starts over */ }
  }
}
