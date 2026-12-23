import type { EraId } from '../materials/Weathering';
import { ERA_DATA } from '../era/EraData';
import { JOURNEY } from '../packs/registry';
import { MOODS, type Mood } from '../packs/schema';
import { WEATHER, type WeatherId } from '../world/Weather';
import type { DevContext } from './DevPanel';

/**
 * The fire guardian as the owner's assistant while the developer panel is open. It understands requests typed in plain English, carries
 * them out, answers through the guardian's own speech panel, and speaks up by itself when the game gets slow or reports an error.
 * Without a key it matches words against the rules below: quick, free, and it sends nothing anywhere. With ANTHROPIC_API_KEY in .env.local
 * (read by the dev server only, see vite.config.ts) `chat()` asks Claude instead: it understands anything, answers in its own words, and
 * does what was asked by naming commands, which the rules below then carry out. It is sent the typed request and a short description of the game.
 */
export interface Reply { mood: Mood; en: string }
interface Note { text: string; where: string; when: string }

const NOTES = 'fushimi.devnotes', SLOW_MS = 22;                     // 45 frames a second
const ok = (en: string): Reply => ({ mood: 'happy', en }), hm = (en: string): Reply => ({ mood: 'worried', en }), tell = (en: string): Reply => ({ mood: 'calm', en });
const pick = (...l: string[]): string => l[Math.floor(Math.random() * l.length)];

const PLACES: [RegExp, string][] = [
  [/inner shrine|okusha/, 'okusha'], [/entrance|start|beginning|great gate/, 'entrance'], [/romon|big gate|two ?storey/, 'romon'], [/honden|main hall|courtyard|worship|shrine/, 'honden'], [/senbon|thousand|tunnel|gates/, 'senbon'],
  [/yotsu\w*|crossing/, 'yotsutsuji'], [/summit|top|peak/, 'summit'], [/koi|garden|pond|fish/, 'koi'], [/lookout|view\w*|valley/, 'lookout'],
];
const ERAS: [RegExp, EraId][] = [[/\b(edo|1700)\b/, 1], [/\b(meiji|1879)\b/, 2], [/\b(modern|today|present|2026)\b/, 0], [/\b(future|2126|ruins?)\b/, 3]];
const SKIES: [RegExp, WeatherId][] = [[/\b(sunset|evening)\b/, 'sunset'], [/\b(golden|sunny|sun|clear)\b/, 'golden'], [/\b(morning|dawn)\b/, 'morning'], [/\b(twilight|night|dark|dusk)\b/, 'twilight'], [/\b(overcast|cloudy?|clouds|grey|gray)\b/, 'overcast'], [/\brain\w*\b/, 'rain']];
/** words worth correcting a typing mistake for */
const WORDS = 'entrance romon honden shrine courtyard senbon tunnel gates okusha inner yotsutsuji crossing summit garden lookout valley meiji modern today present future sunset evening golden sunny morning twilight night overcast cloudy rain main hall weather stage puzzle solve clues flying faster slower normal speed size giant tiny bigger smaller shrink remove hide show text quality medium high status report frame errors notes copy delete note restart opening skip hint next where position help calm happy worried angry take bring make turn back'.split(' ');

/** letters to change, add, remove or swap to get from one word to the other */
function distance(a: string, b: string): number {
  let two: number[] = [], one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) { row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1); }
    two = one; one = row;
  }
  return one[b.length];
}
const correct = (s: string): string => s.replace(/[a-z]{4,}/g, (w) => {
  if (WORDS.includes(w)) return w;
  let best = w, bd = w.length < 7 ? 1 : 2; for (const k of WORDS) { const d = distance(w, k); if (d <= bd) { if (d < bd || best === w) best = k; bd = d; } }
  return best;
});

export class Assistant {
  /** what went wrong since the page was opened */
  private errors: string[] = []; private told = 0; private slow = 0; private quiet = 0;

  /** `say`: the guardian speaks */
  constructor(private c: DevContext, private say: (r: Reply[]) => void) {
    const add = (m: string): void => { if (!this.errors.includes(m)) this.errors.push(m.slice(0, 160)); };
    addEventListener('error', (e) => add(e.message)); addEventListener('unhandledrejection', (e) => add(String(e.reason)));
    const old = console.error; console.error = (...a: unknown[]) => { add(a.map(String).join(' ')); old.apply(console, a); };
  }

  private get fps(): number { return Math.round(1000 / this.c.hud.avgMs); }
  private get place(): string {
    const p = this.c.controller.pos; let name = '', bd = 1e9;
    for (const l of this.c.world.landmarks) { const d = Math.hypot(l.x - p.x, l.z - p.z); if (d < bd) { bd = d; name = l.en.replace(/ \(.*/, ''); } }
    return bd < 12 ? name : `${Math.round(bd)} m from ${name}`;
  }
  private notes(): Note[] { try { const n = JSON.parse(localStorage.getItem(NOTES) ?? '[]') as Note[]; return Array.isArray(n) ? n : []; } catch { return []; } }
  private keep(n: Note[]): void { localStorage.setItem(NOTES, JSON.stringify(n)); }

  hello(): void {
    this.told = this.errors.length; const n = this.notes().length;
    this.say([ok(`${pick('Hello, boss!', 'Hi, boss! I was hoping you would call.', 'At your service, boss!')} What shall we do?`),
      this.errors.length ? hm(`By the way, the game reported ${this.errors.length === 1 ? 'an error' : this.errors.length + ' errors'}. Type "errors" to see.`)
        : tell(`${this.fps} FPS and no errors.${n ? ` You have ${n} ${n === 1 ? 'note' : 'notes'}.` : ''} Type "help" to see what I can do.`)]);
  }

  /** four times a second while the panel is open */
  watch(dt: number): void {
    this.quiet -= dt;
    if (this.errors.length > this.told) { this.told = this.errors.length; this.say([hm(`Boss, something just went wrong: ${this.errors[this.errors.length - 1]}`)]); return; }
    this.slow = this.c.hud.avgMs > SLOW_MS && !this.c.era.active && !document.hidden ? this.slow + dt : 0;
    if (this.slow > 5 && this.quiet <= 0) { this.slow = 0; this.quiet = 90; this.say([hm(`It is getting slow here: ${this.fps} FPS on ${this.c.tier()}. Shall I lower it? Type "low quality" or "medium quality".`)]); }
  }

  /** one typed request, which may hold several: "go to edo and make it rain" */
  ask(text: string): Reply[] {
    const note = /^\s*(?:note|remember|write down|todo|bug)\b[\s:,-]+(.+)/is.exec(text);
    const out = note && !/^(that|this|it)?\s*$/i.test(note[1]) ? [this.write(note[1].trim())] : [];
    if (!out.length) for (const raw of text.toLowerCase().split(/\s*(?:,|;|\.|!|\band then\b|\bthen\b|\band\b)\s*/)) {
      const s = raw.replace(/[^\w\s×%-]/g, ' ').replace(/\s+/g, ' ').trim(); if (!s) continue;
      const r = this.run(s) ?? this.run(correct(s)); out.push(r ?? hm(`I do not know how to do "${s}" yet. Type "help" to see what I can do.`));
    }
    const replies = out.length ? out : [tell('Yes, boss?')]; this.say(replies);
    return replies;
  }

  private brain: boolean | null = null; private memory: { role: 'user' | 'assistant'; content: string }[] = [];
  /** the dev server has a key for Claude */
  private async smart(): Promise<boolean> {
    if (this.brain === null) { try { this.brain = !!((await (await fetch('/__assistant')).json()) as { enabled?: boolean }).enabled; } catch { this.brain = false; } }
    return this.brain;
  }
  /** what Claude is told about the game right now */
  private brief(): string {
    const { era, journey, controller } = this.c, L = journey?.logic, p = controller.pos;
    return `You are the fire guardian, a small friendly blue flame spirit, and in this developer panel you are the personal assistant of the game's owner, who is building a first-person 3D recreation of Fushimi Inari Taisha in Kyoto with time travel (eras: modern 2026, Edo, Meiji, future 2126) and a journey of five puzzle stages. Speak like a warm, quick, capable assistant, in short plain sentences. You cannot see or change the code; you can only control the running game through commands, and answer questions about it.
Commands you may list in "commands" (each a short English phrase, done in order; use only these forms): "go to <place>" with places entrance, romon, honden, senbon, okusha, yotsutsuji, summit, koi garden, lookout; "<era>" with edo, meiji, modern, future (add "now" to switch instantly); weather: golden, sunset, morning, twilight, overcast, rain, fog; "stage 1" to "stage 5"; "next stage"; "read all clues"; "solve"; "take me to the next clue"; "hint"; "fly", "land"; "faster", "slower", "speed 1/3/8/10/50/100"; "giant <2 to 5000>", "tiny <2 to 1000>", "normal size" (the owner's own body size); "remove the fog", "bring the fog back"; "hide the text", "show the text"; "low quality", "medium quality", "high quality"; "status", "errors", "show notes", "copy notes", "note: <text>"; "be happy/sad/angry/worried/calm"; "play the opening", "skip". Only list commands the owner asked for. If a request cannot be done with these, say so honestly. Never invent results: after commands run, the owner sees what the game did.
Now: ${ERA_DATA[era.era].name.en}, ${this.place}, x ${p.x.toFixed(0)} z ${p.z.toFixed(0)}, ${this.fps} FPS on ${this.c.tier()}, ${this.errors.length} errors${this.errors.length ? ` (latest: ${this.errors[this.errors.length - 1]})` : ''}, ${this.notes().length} notes${L ? `, stage ${L.index + 1} of ${L.pack.stages.length} "${L.stage.title.en}", ${L.found.size} of ${L.stage.clues.length} clues read, next: ${(L.nextClue ?? L.stage.machine).title.en}` : ''}.`;
  }
  /** a typed request, answered by Claude when there is a key, else by the rules */
  async chat(text: string): Promise<Reply[]> {
    if (!(await this.smart())) return this.ask(text);
    try {
      const r = await fetch('/__assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ system: this.brief(), messages: [...this.memory, { role: 'user', content: text }] }) });
      const a = (await r.json()) as { say?: string; mood?: string; commands?: unknown; error?: string };
      if (!r.ok || !a.say) { const out = [hm(`Claude did not answer (${a.error ?? r.status}). I will use my own rules.`), ...this.ask(text)]; return out; }
      const cmds = (Array.isArray(a.commands) ? a.commands : []).map(String).slice(0, 8), failed: string[] = [], done: string[] = [];
      for (const c of cmds) { const s = c.toLowerCase().replace(/[^\w\s×%-]/g, ' ').replace(/\s+/g, ' ').trim(), x = this.run(s) ?? this.run(correct(s)); if (x) done.push(x.en); else failed.push(c); }
      this.memory.push({ role: 'user', content: text }, { role: 'assistant', content: `${a.say}${cmds.length ? ` [did: ${cmds.join('; ')}]` : ''}` }); this.memory = this.memory.slice(-12);
      const out = [{ mood: (MOODS as readonly string[]).includes(a.mood ?? '') ? a.mood as Mood : 'calm', en: a.say }, ...(failed.length ? [hm(`I could not do: ${failed.join(', ')}.`)] : [])];
      this.say(out); return out;
    } catch { return [hm('Claude could not be reached. I will use my own rules.'), ...this.ask(text)]; }
  }

  private write(text: string): Reply {
    const { controller: { pos: p }, era } = this.c, all = this.notes();
    all.push({ text, where: `${this.place}, ${ERA_DATA[era.era].name.en}, x ${p.x.toFixed(1)} z ${p.z.toFixed(1)}`, when: new Date().toLocaleString() }); this.keep(all);
    return ok(`Noted, with the place and the time. That makes ${all.length}.`);
  }

  /** null: not understood */
  private run(s: string): Reply | null {
    const { world, era, controller, camera, journey, rig } = this.c, has = (r: RegExp): boolean => r.test(s);
    // ---- talk
    if (has(/^(hi|hello|hey|yo|good (morning|evening|afternoon))\b/)) return ok(pick('Hello, boss!', 'Hey, boss! Ready when you are.'));
    if (has(/\b(thanks|thank you|thx|good job|well done|love you)\b|^(nice|great|perfect|cool)\b(?! gate)/)) return ok(pick('Happy to help!', 'Any time, boss!', 'You make my flame go higher!'));
    if (has(/\bwho are you\b|\bare you (an? )?(ai|real|human|claude)\b/)) return tell('I am your fire guardian. In this panel I am your assistant too. I follow a list of rules, so I am quick, but I only know the things on it.');
    if (has(/\bhow are you\b/)) return ok('Warm, thank you! And the game runs at ' + this.fps + ' FPS.');
    if (has(/\b(sorry|bye|good night|never ?mind|nothing)\b/)) return tell('All right, boss. I am here.');
    if (has(/\bhelp$|^help\b|what can you do|\bcommands?\b/)) return ok('I can take you to a place, an era or a puzzle, change weather, speed, your size, fog, text and quality, solve a stage, show any mood, tell you the status and the errors, and keep notes. For example: go to edo and make it rain.');
    // ---- how the game is doing, and notes
    if (has(/\berrors?\b|\bwhat went wrong\b/)) return this.errors.length ? hm(this.errors.slice(-3).join('  |  ')) : ok('No errors since the page was opened.');
    if (has(/\bnotes?\b/)) {
      const all = this.notes(); if (!all.length) return tell('There are no notes yet. Type "note" and what you want to remember.');
      if (has(/\b(delete|clear|remove)\b/)) { this.keep([]); return ok(`${all.length} ${all.length === 1 ? 'note' : 'notes'} deleted.`); }
      const list = all.map((n, i) => `${i + 1}. ${n.text} (${n.where}, ${n.when})`).join('\n');
      if (has(/\bcopy\b/)) { void navigator.clipboard?.writeText(list).catch(() => { /* the browser said no; the list can still be read here */ }); return ok(`I copied ${all.length} ${all.length === 1 ? 'note' : 'notes'}. You can paste them anywhere.`); }
      return tell(list);
    }
    if (has(/\b(status|report|fps|frames?|performance|lag\w*|slow)\b|\bhow (is|does) (the game|it|everything)\b/)) {
      const st = journey?.logic, next = st ? (st.nextClue ?? st.stage.machine).title.en : '', fine = this.fps >= 45 && !this.errors.length;
      return (fine ? ok : hm)(`${this.fps} FPS on ${this.c.tier()}. ${ERA_DATA[era.active ? era.target : era.era].name.en}, ${WEATHER[this.c.weather()].en}, ${this.place}.${st ? ` Stage ${st.index + 1} of ${st.pack.stages.length}, next: ${next}.` : ''} ${this.errors.length || 'No'} ${this.errors.length === 1 ? 'error' : 'errors'}.`);
    }
    if (has(/\bwhere am i\b|\bposition\b/)) { const p = controller.pos; return tell(`${this.place}. x ${p.x.toFixed(1)}, z ${p.z.toFixed(1)}, height ${p.y.toFixed(1)}.`); }
    // ---- picture
    if (has(/\bquality\b|\bgraphics\b|^(low|medium|high)$/)) { const q = /\b(low|medium|high|auto)/.exec(s)?.[1]; if (!q) return tell(`It is on ${this.c.tier()}. Low, medium, high or auto?`); this.c.setQuality(q as 'low'); return ok(`Quality is on ${this.c.tier()} now.`); }
    if (has(/\bsun\b/) && has(/\b(no|remove|hide|off|without|delete|back|return|restore|show)\b/)) { rig.noSun = !has(/\b(back|return|restore|show)\b/); rig.reapply(); return ok(rig.noSun ? 'The sun is gone.' : 'The sun is back.'); }
    if (has(/\bfog\b/)) { rig.noFog = has(/\b(no|remove|hide|off|without|delete|clear)\b/); rig.reapply(); return ok(rig.noFog ? 'The fog is gone.' : 'The fog is back.'); }
    if (has(/\b(text|ui|hud)\b/)) { const off = has(/\b(no|remove|hide|off|without)\b/); document.body.classList.toggle('bare', off); return ok(off ? 'All text is hidden. I can still talk to you here.' : 'The text is back.'); }
    const mood = MOODS.find((m) => new RegExp(`\\b${m}\\b`).test(s)); if (mood) { journey?.guardian.feel(mood); return { mood, en: mood === 'happy' ? 'Happy as always, boss!' : `This is ${mood}. Type "be happy" when you have seen enough.` }; }
    // ---- moving
    if (has(/\b(stop|don t|no) fly\w*|\bland\b|^walk$/)) { controller.fly = false; return ok('Back on your feet.'); }
    if (has(/\bfly\w*\b/)) { this.wake(); controller.fly = true; return ok('You can fly. Space is up, C is down.'); }
    if (has(/\b(size|giant|gigantic|huge|bigger|taller|tiny|smaller|shrink|ant)\b/)) {
      const small = has(/\b(tiny|smaller|shrink|ant)\b|(minus|-|−)\s?\d/), n = /(\d+)/.exec(s), k = Math.min(small ? 1000 : 5000, Math.max(1, n ? +n[1]! : has(/\bnormal\b|\b(my|back|real)\b.*\bsize\b/) ? 1 : 100)); controller.sizeTo = small ? 1 / k : k;
      return ok(k === 1 ? 'You are your own size again.' : `You are ${k} times ${small ? 'smaller' : 'bigger'}. Type "normal size" to come back.`);
    }
    const x = /\b(\d+)\s?(x|×|times)(\s|$)/.exec(s);
    if (x || has(/\b(fast\w*|slower|speed)\b/)) { const ks = [1, 3, 8, 10, 50, 100, 500, 1000, 5000, 10000], i = ks.findIndex((k) => k >= controller.boost); controller.boost = x ? Math.min(10000, Math.max(1, +x[1])) : has(/\bfast\w*\b/) ? ks[Math.min(9, i + 1)] : 1; return ok(controller.boost === 1 ? 'Normal speed.' : `You are ${controller.boost} times as fast.`); }
    // ---- the journey
    if (journey && JOURNEY) {
      if (has(/\bskip\b/)) { const on = journey.opening.active; this.wake(); return on ? ok('Opening skipped.') : tell('There is nothing to skip just now.'); }
      if (has(/\b(restart|new game|opening|cutscene)\b/)) { journey.restart(); return ok('A new game. Click into the picture to wake up.'); }
      const L = journey.logic, st = /\b(?:stage|puzzle)\s?(\d)\b/.exec(s), n = st ? +st[1] - 1 : has(/\bnext (stage|puzzle)\b/) ? L.nextIndex : has(/\b(last|previous) (stage|puzzle)\b/) ? Math.max(0, L.index - 1) : -1;
      if (n >= 0) { if (n >= JOURNEY.stages.length) return hm(`There are only ${JOURNEY.stages.length} stages.`); this.wake(); journey.jump(n); return ok(`Stage ${n + 1}: ${JOURNEY.stages[n].title.en}.`); }
      if (has(/\bclues?\b/) && has(/\b(read|find|all|give|get|collect)\b/)) { this.wake(); journey.readAll(); return ok('All clues of this stage are read.'); }
      if (has(/\b(solve|finish|complete)\b/)) { this.wake(); if (journey.busy) return hm('Not now, the machine is already running.'); journey.solve(); return ok('Solved. Hold on tight!'); }
      const what = L.nextClue ?? L.stage.machine;
      if (has(/\b(take|bring|go|get|put|teleport)\b.*\b(clue|machine|puzzle|next)\b/)) { const t = journey.stands().find((z) => z.id === what.id); if (!t) return null; this.wake(); controller.place(t.at[0] + Math.sin(t.yaw) * 2.2, t.at[2] + Math.cos(t.yaw) * 2.2, t.yaw); return ok(`Here it is: ${what.title.en}.`); }
      if (has(/\b(hint|answer|stuck|what now|what next|next)\b|\bwhat (do|should) i do\b/)) return tell(`${what.hint.en}. ${what.help[what.help.length - 1].en}`);
    }
    // ---- time, weather, places: "in edo" also works without a verb
    const sky = SKIES.find(([r]) => r.test(s)), e = ERAS.find(([r]) => r.test(s)), to = PLACES.find(([r]) => r.test(s));
    if (sky) { const id = sky[1] === 'rain' && has(/\b(no|stop|without|end)\b/) ? 'golden' : sky[1]; this.c.setWeather(id); return ok(id === 'rain' ? 'Rain it is. Not my favourite, I am a flame!' : `${WEATHER[id].en}.`); }
    if (e) { if (e[1] === era.era && !era.active) return tell(`We are in ${ERA_DATA[e[1]].name.en} already.`); this.wake(); if (has(/\b(quick\w*|instant\w*|now|skip)\b/)) era.setImmediate(e[1]); else era.travelTo(e[1], camera.position); return ok(`${ERA_DATA[e[1]].name.en}, ${ERA_DATA[e[1]].yearLabel}. Here we go!`); }
    const l = to && world.landmarks.find((z) => z.id === to[1]); if (l) { this.wake(); controller.place(l.x, l.z, l.yaw); return ok(`${l.en.replace(/ \(.*/, '')}. There we are.`); }
    return null;
  }
  /** nothing can be moved while the opening holds the camera */
  private wake(): void { this.c.journey?.opening.end(); }
}
