#!/usr/bin/env node
/**
 * npm run test:packs
 * Checks every data pack without a browser: the built-in packs must open with nothing to repair, every reference in them (era, landmark,
 * stage, texture) must exist, every puzzle must be solvable from its clues, the journey must play through, and broken packs must be repaired or refused, never crash.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = (f) => vite.ssrLoadModule(`/src/packs/${f}.ts`);
let n = 0; const bad = [];
const quiet = (f) => { try { return f(); } catch (e) { bad.push(`threw: ${e.message}`); return {}; } };
const ok = (cond, what) => { n++; if (!cond) bad.push(what); };

try {
  const S = await load('schema'), V = await load('validator'), R = await load('registry');
  const raw = { modern: (await load('modern.pack')).modernPack, edo: (await load('edo.pack')).edoPack, meiji: (await load('meiji.pack')).meijiPack, future: (await load('future.pack')).futurePack };

  // ---- era packs ----
  ok(R.ERA_ORDER.join() === Object.keys(raw).join(), 'era slots and pack files differ');
  for (const [id, p] of Object.entries(raw)) {
    const v = V.validatePack(p);
    ok(v.usable && v.issues.length === 0, `${id}: ${v.issues.join('; ')}`);
    ok(JSON.stringify(v.pack) === JSON.stringify(R.packAt(R.eraSlot(id))), `${id}: the opened pack differs from its file`);
    ok(p.anchorYear >= p.range[0] && p.anchorYear <= p.range[1], `${id}: anchorYear lies outside its range`);
    for (const k of ['far', 'near']) ok(existsSync(`public/textures/${p.backdrop[k].texture}`), `${id}: texture ${p.backdrop[k].texture} is missing`);
    const known = (a, b, at) => { for (const k of Object.keys(a)) { ok(k in b, `${id}: unknown field ${at}${k}`); if (k in b && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) known(a[k], b[k], `${at}${k}.`); } };
    known(p, S.SAFE_DEFAULTS, '');
  }
  // gate counts: forward in time gates are only ever added, so building and taking down are exact opposites
  const stands = { all: () => true, every3rd: (i) => i % 3 === 0, skipSecondOfThree: (i) => i % 3 !== 1 };
  const byYear = Object.values(raw).sort((a, b) => a.anchorYear - b.anchorYear);
  for (let k = 1; k < byYear.length; k++) for (let i = 0; i < 3; i++) ok(!stands[byYear[k - 1].gates.keep](i) || stands[byYear[k].gates.keep](i), `gate ${i} of 3 stands in ${byYear[k - 1].id} but not later in ${byYear[k].id}`);
  ok(Object.values(raw).filter((p) => p.gates.ruined).length === 1 && raw.future.gates.ruined, 'exactly the future has ruined gates (GateRuins.ts draws one ruined era)');
  const g = JSON.parse(readFileSync('src/data/gates.json', 'utf8'));
  ok(Object.keys(g.variants).length === 13 && Object.values(g.variants).every((v) => v.weight > 0), 'gates.json: 13 variants with a weight');

  // ---- journey ----
  const J = (await load('journey.pack')).journeyPack, j = V.validateJourney(J, R.ERA_ORDER);
  ok(j.pack && j.issues.length === 0, `journey: ${j.issues.join('; ')}`);
  ok(new Set(J.stages.map((s) => s.era)).size === R.ERA_ORDER.length, 'journey: an era has no stage');
  for (const s of J.stages) {
    const z = s.machine.puzzle;
    if (z.kind === 'dials' || z.kind === 'sequence') {
      ok(z.answer.length === s.clues.length, `${s.id}: ${s.clues.length} clues for ${z.answer.length} steps`);
      z.answer.forEach((a, i) => ok(s.clues[i] && s.clues[i].mark.includes(z.options[a]), `${s.id}: clue ${i + 1} does not give "${z.options[a]}"`));
    }
    if (z.kind === 'parts') s.clues.forEach((c, i) => ok(c.mark.includes(z.options[i]), `${s.id}: piece ${i + 1} is not "${z.options[i]}"`));
    // the guardian's hints: three different steps, and the last one of a machine gives the whole answer in order
    for (const x of [...s.clues, s.machine]) ok(x.help.length === S.HELP_STEPS && new Set(x.help.map((h) => h.en)).size === S.HELP_STEPS && new Set(x.help.map((h) => h.ja)).size === S.HELP_STEPS, `${x.id}: needs ${S.HELP_STEPS} different hints`);
    // the last hint of a machine gives the whole answer in order: the faces to show, or how many times to turn each piece
    const give = z.kind === 'gate' ? z.rounds.map((v) => (v ? 'back' : 'forward')) : z.kind === 'parts' ? z.options : z.kind === 'restore' ? z.pieces.map((q) => q.en.split(' ').pop()) : z.kind === 'telegraph' ? z.pattern.map((v) => (v ? 'long' : 'short')) : z.kind === 'sluice' ? S.solveSluice(z.links, z.start).map((i) => String(i + 1)) : z.kind === 'tiles' ? z.answer.map((a, i) => String((a - z.start[i] + z.turns) % z.turns)) : z.answer?.map((a) => z.options[a]) ?? []; let at = -1;
    ok(give.every((a) => (at = s.machine.help.at(-1).en.indexOf(a, at + 1)) >= 0), `${s.machine.id}: the last hint does not give the answer`);
  }
  for (const [k, l] of Object.entries({ ...J.guardian.opening, back: J.guardian.back, wrong: J.guardian.wrong })) ok(l.length > 0 && l.every((x) => S.MOODS.includes(x.mood)), `guardian: nothing to say for "${k}"`);
  {                                                                              // the ending: every line is there, the mother says the name of the last gate, the five lanterns match the five memories
    const E = J.ending, name = J.stages.at(-1).machine.puzzle.name;
    ok(E.wake.length > 0 && E.mom.length > 0 && E.mom.every((x) => x.mom && S.MOODS.includes(x.mood)), 'ending: the mother has nothing to say');
    const NP = J.name, fill = (l) => S.fillName(l, NP, ''), has = (l) => l.en.includes('{name}') && l.ja.includes('{name}');
    ok(E.mom.some(has) && E.mom.some((x) => fill(x).en.includes(name.en)), `ending: the mother does not say the name`);
    ok(E.memories.length === S.ENDING_MEMORIES && E.memories.every((m) => m.en && m.ja), 'ending: the five lanterns need a line each');
    ok(has(E.memories[4]) && fill(E.memories[4]).en.includes(name.en), 'ending: the last lantern does not say the name');
    ok(NP.fallback.en === name.en && NP.mark === name.ja, 'name: the fallback and the mark must be the name of the last gate');
    ok(NP.slip.length > 0 && NP.slip.every((x) => x.you && has(x)) && NP.none.length > 0 && NP.none.every((x) => x.you && !has(x)), 'name: slip lines must use {name}, none lines must not');
    ok(J.guardian.opening.risen[2].en === NP.none[0].en, 'name: the "none" line must be the opening line it replaces');
    ok((JSON.stringify(J.stages) + JSON.stringify(E)).match(/\{[A-Za-z]+\}/g)?.every((m) => m === '{name}' || m === '{mark}') ?? true, 'name: an unknown {placeholder} in the story text');
    for (const [raw, want] of [['  Aoi  ', 'Aoi'], ['Ma\u202Era', 'Mara'], ['line\nbreak', 'line break'], ['   ', ''], ['x'.repeat(40), 'x'.repeat(NP.maxLength)], ['<b>Kai</b>', '<b>Kai</b>'], ['👩‍👩‍👧 Mia', '👩‍👩‍👧 Mia']]) ok(S.cleanName(raw, NP.maxLength) === want, `name: cleanName(${JSON.stringify(raw)})`);
    ok(S.fillName({ en: 'Hi {name} {mark}', ja: '{name}、{mark}' }, NP, 'Aoi').en === 'Hi Aoi 光' && fill({ en: '{name}', ja: '{name}' }).en === name.en, 'name: fillName');
    ok(E.write.en && E.write.ja && E.title.en && E.closing.ja && E.credits.length > 0 && E.walk.en && E.again.en, 'ending: text missing');
  }
  const b = R.GATE_BUILD; ok(b.duration + b.spread + b.jitter <= 0.98, 'gateBuild: the last gate is not finished in time');

  // ---- the journey played through by its rules (src/story/StageLogic.ts), once round and back to the start ----
  const { StageLogic } = await vite.ssrLoadModule('/src/story/StageLogic.ts'), L = new StageLogic(J);
  const steps = (z) => (z.kind === 'gate' ? z.rounds.map((v) => (v ? 1 : 0)) : z.kind === 'restore' ? z.answer.flatMap((a, i) => [i, z.pieces.length + a]) : z.kind === 'telegraph' ? z.pattern : z.kind === 'sluice' ? S.solveSluice(z.links, z.start) : z.kind === 'tiles' ? z.answer.flatMap((a, i) => Array((a - z.start[i] + z.turns) % z.turns).fill(i)) : z.kind === 'dials' ? z.answer.flatMap((a, i) => Array((a - z.start[i] + z.options.length) % z.options.length).fill(i)) : z.kind === 'sequence' ? z.answer : z.kind === 'parts' ? z.options.map((_, i) => i) : [0]);
  for (const s of J.stages) {
    ok(L.stage === s && !L.solved, `play: expected ${s.id}`);
    const z = s.machine.puzzle;
    s.clues.forEach((c, i) => {
      ok(L.sealed && L.use(0) === 'sealed' && !L.solved, `${s.id}: the machine moves with ${i} of ${s.clues.length} clues`);
      ok(L.nextClue === c && L.read(c.id) && !L.read(c.id), `${s.id}: clue ${c.id} is not found exactly once`);
      const again = new StageLogic(J, L.save()); ok(again.stage === s && again.found.size === i + 1, `${s.id}: progress is not restored after clue ${i + 1}`);
    });
    ok(!L.read('no-such-clue') && L.use(-1) === 'nothing' && L.use(99) === 'nothing', `${s.id}: accepted a clue or part that does not exist`);
    if (z.kind === 'sequence') { for (let i = 0; i < z.options.length; i++) if (i !== z.answer[0]) ok(L.use(i) === 'wrong' && !L.state.length, `${s.id}: bell ${i} is not a wrong start`); L.use(z.answer[0]); ok(L.use(z.answer[0]) === 'ring' && L.state.length === 1, `${s.id}: the first bell struck twice does not start over`); L.state = []; }
    if (z.kind === 'tiles') { const was = L.state.join(); for (let k = 0; k < z.turns; k++) L.use(0); ok(L.state.join() === was && !L.solved, `${s.id}: turning a piece ${z.turns} times does not bring it back`); }
    if (z.kind === 'restore') {                                                  // a piece in the wrong place goes back down; one piece at a time is carried
      const n = z.pieces.length, i = 0, bad = (z.answer[i] + 1) % n;
      ok(L.use(n) === 'nothing', `${s.id}: a place accepted nothing`); ok(L.use(i) === 'take' && L.state[i] === 1, `${s.id}: a piece cannot be taken`);
      ok(L.use(n + bad) === 'wrong' && L.state[i] === 0, `${s.id}: a piece in the wrong place stays in the hands`);
      L.use(i); L.use(1); ok(L.state[i] === 0 && L.state[1] === 1, `${s.id}: two pieces are carried at once`); L.use(1); ok(L.state.every((v) => v === 0), `${s.id}: putting a piece down does not work`);
    }
    if (z.kind === 'gate') {                                                   // a wrong choice starts over; every right one counts; the name is the one in the memory
      const first = z.rounds[0] ? 1 : 0; L.use(first); ok(L.state[0] === 1, `${s.id}: a right choice is not counted`);
      ok(L.use(L.state[0] < z.rounds.length && z.rounds[1] ? 0 : 1) === 'wrong' && L.state[0] === 0, `${s.id}: a wrong choice does not start over`);
      ok(s.memory.some((m) => m.en.includes('{name}') && m.ja.includes('{name}') && S.fillName(m, J.name, '').en.includes(z.name.en)), `${s.id}: the memory does not say the name "${z.name.en}"`);
    }
    if (z.kind === 'telegraph') {                                              // nothing is judged before the last tap; a wrong message is wiped; listening wipes the taps too
      const wrong = z.pattern.map((v) => 1 - v); wrong.forEach((k, i) => ok(L.use(k) === (i === wrong.length - 1 ? 'wrong' : 'ring'), `${s.id}: wrong tap ${i + 1} is judged too early or too late`)); ok(!L.state.length && !L.solved, `${s.id}: a wrong message is not wiped`);
      L.use(z.pattern[0]); ok(L.use(2) === 'listen' && !L.state.length, `${s.id}: listening does not wipe the taps`);
    }
    if (z.kind === 'sluice') { const sol = S.solveSluice(z.links, z.start); ok(sol.length >= 3, `${s.id}: solved with ${sol.length} pulls`); ok(new Set(z.links.map((l) => l.join())).size === z.links.length, `${s.id}: two levers do the same`); const was = L.state.join(); L.use(0); L.use(0); ok(L.state.join() === was, `${s.id}: pulling a lever twice does not undo it`); }
    const todo = steps(z); todo.forEach((k, i) => { const r = L.use(k); ok((r === 'solved') === (i === todo.length - 1), `${s.id}: solved at step ${i + 1} of ${todo.length}`); });
    ok(L.solved && L.use(0) === 'nothing' && new StageLogic(J, L.save()).stage.id === s.next, `${s.id}: a solved stage does not lead to ${s.next}`);
    L.enter(L.nextIndex);
  }
  ok(L.index === 0 && L.sealed, 'play: the last stage does not lead back to the first');
  for (const junk of ['', '{', '7', 'null', '{"journey":"other","stage":"stage-edo"}', '{"journey":"closed-circle","stage":"gone"}', '{"journey":"closed-circle","stage":"stage-edo","found":[3,"no-such-clue"]}']) ok(quiet(() => new StageLogic(J, junk)).found?.size === 0, `a damaged save is not handled: ${junk}`);

  // ---- broken input ----
  for (const junk of [null, 7, 'x', [], {}, { id: '' }]) ok(quiet(() => V.validatePack(junk)).usable === false, `accepted ${JSON.stringify(junk)} as a pack`);
  const part = quiet(() => V.validatePack({ id: 'x', atmosphere: { sunIntensity: NaN, fogDensity: 9 }, gates: { keep: 'most' }, ambience: { motes: { kind: 'bees' } } }));
  ok(part.usable && part.issues.length > 20 && part.pack.atmosphere.sunIntensity === S.SAFE_DEFAULTS.atmosphere.sunIntensity && part.pack.atmosphere.fogDensity === 0.05 && part.pack.gates.keep === 'all' && part.pack.ambience.motes.kind === 'none', 'a partial pack is not repaired field by field');
  const breakJ = (f) => { const c = structuredClone(J); f(c); return quiet(() => V.validateJourney(c, R.ERA_ORDER)).pack; };
  ok(breakJ((c) => { c.stages[1].next = 'nowhere'; }) === null, 'accepted a stage that leads nowhere');
  ok(breakJ((c) => { c.stages[2].era = 'taisho'; }) === null, 'accepted an unknown era');
  ok(breakJ((c) => { c.stages[0].clues[0].place.landmark = 'moon'; }) === null, 'accepted an unknown landmark');
  ok(breakJ((c) => { c.stages[0].machine.puzzle.answer = [9, 0, 0]; }) === null, 'accepted a turn outside the pieces\' turns');
  ok(breakJ((c) => { c.stages[0].machine.puzzle.start = [...c.stages[0].machine.puzzle.answer]; }) === null, 'accepted a puzzle that starts solved');
  ok(breakJ((c) => { c.stages[4].machine.puzzle.rounds = [0, 0, 0]; }) === null, 'accepted a gate with nothing to turn back for');
  ok(breakJ((c) => { c.stages[4].machine.puzzle.rounds = [1, 5, 0]; }) === null, 'accepted a gate with an odd thing it cannot show');
  ok(breakJ((c) => { c.stages[3].machine.puzzle.answer.pop(); }) === null, 'accepted fewer places than pieces');
  ok(breakJ((c) => { c.stages[1].clues[1].id = c.stages[1].clues[0].id; }) === null, 'accepted the same id twice');
  ok(breakJ((c) => { c.stages[3].next = 'stage-modern'; }) === null, 'accepted a stage that is never reached');
  ok(breakJ((c) => { c.gateBuild.spread = 0.8; })?.gateBuild.spread < 0.7, 'a too long gate build is not shortened');
  const o = await R.openDataPack('no-such-era'); ok(o.state === 'fallback' && o.pack.id, 'an unknown era does not fall back');
} catch (e) { bad.push(e.stack ?? String(e)); }
await vite.close();
if (bad.length) { console.error(`FAILED ${bad.length} of ${n} checks:`); for (const b of bad) console.error('  - ' + b); process.exit(1); }
console.log(`PASS: ${n} checks on 4 era packs and the journey pack`);
