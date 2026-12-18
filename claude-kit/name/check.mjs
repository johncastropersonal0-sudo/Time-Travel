#!/usr/bin/env node
/**
 * node claude-kit/name/check.mjs      (run from the project folder; no browser)
 * Checks the staged name pack before it is moved into src/: it typechecks against the real schema, the name cleaning handles the
 * hard cases, every line that will be replaced really exists in journey.pack.ts today, and every new line uses {name} in both languages.
 */
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';

let n = 0; const bad = [];
const ok = (cond, what) => { n++; if (!cond) bad.push(what); };

try { execFileSync('npx', ['tsc', '--noEmit', '-p', 'claude-kit/name/tsconfig.json'], { stdio: 'pipe' }); ok(true, ''); }
catch (e) { ok(false, `typecheck failed:\n${e.stdout}${e.stderr}`); }

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const K = await vite.ssrLoadModule('/claude-kit/name/name.pack.ts');
  const J = (await vite.ssrLoadModule('/src/packs/journey.pack.ts'));
  const journey = Object.values(J).find((v) => v && typeof v === 'object' && 'stages' in v);
  const P = K.namePack, M = P.maxLength;

  // ---- cleaning: what the player types -> what is kept
  const cases = [
    ['  Aoi  ', 'Aoi'], ['　山田　太郎　', '山田 太郎'], ['Ma‮ra', 'Mara'], ['Ren​', 'Ren'], ['line\nbreak', 'line break'],
    ['', ''], ['   ', ''], ['ＡＢＣ', 'ＡＢＣ'], ['émile', 'émile'], ['<b>Kai</b>', '<b>Kai</b>'],
    ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'ABCDEFGHIJKLMNOP'], ['👩‍👩‍👧 Mia', '👩‍👩‍👧 Mia'], ['光', '光'], ['ひかり', 'ひかり'], ['محمد', 'محمد'],
  ];
  for (const [raw, want] of cases) { const got = K.cleanName(raw, M); ok(got === want, `cleanName(${JSON.stringify(raw)}) = ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); }
  ok(K.nameLength('👩‍👩‍👧') === 1 && K.nameLength('山田') === 2, 'nameLength counts user-perceived characters');
  ok(K.cleanName('x'.repeat(40), M).length === M, 'a long name is cut to maxLength');

  // ---- filling: {name} and {mark}, and the fallback when no name was given
  const line = { mood: 'happy', en: 'Hi {name} {mark}', ja: '{name}、{mark}' };
  const a = K.fillName(line, P, 'Aoi'), b = K.fillName(line, P, '');
  ok(a.en === 'Hi Aoi 光' && a.ja === 'Aoi、光' && a.mood === 'happy', 'fillName fills a name');
  ok(b.en === `Hi ${P.fallback.en} 光` && b.ja === `${P.fallback.ja}、光`, 'fillName uses the fallback for an empty name');
  ok(K.fillName({ en: '{name}{name}', ja: '{name}' }, P, 'A').en === 'AA', 'fillName replaces every {name}');

  // ---- the pack itself
  for (const [k, t] of Object.entries(P.box)) ok(t.en.trim() && t.ja.trim(), `box.${k} is empty`);
  for (const [k, t] of Object.entries(P.errors)) ok(t.en.trim() && t.ja.trim(), `errors.${k} is empty`);
  ok(P.errors.long.en.includes(String(M)) && P.errors.long.ja.includes(String(M)), 'errors.long does not say the real maxLength');
  ok(M >= 8 && M <= 24, 'maxLength should be between 8 and 24 (the carving and the plaque must fit)');
  ok(P.key.startsWith('fushimi.'), 'storage key should start with fushimi. like the others');
  ok(P.slip.every((s) => s.you && s.en.includes('{name}') && s.ja.includes('{name}')), 'slip lines must be said by the player and use {name} in both languages');
  ok(P.none.length > 0 && P.none.every((s) => s.you && !s.en.includes('{name}')), 'none lines must be said by the player and not use {name}');
  ok(P.fallback.en === journey.stages.at(-1).machine.puzzle.name.en, 'fallback.en differs from the name in the journey pack today');

  // ---- every replaced line exists today, and the new one uses {name} in both languages
  const all = JSON.stringify(journey);
  for (const r of K.NAME_LINES) {
    ok(all.includes(JSON.stringify(r.was).slice(1, -1)), `not found in journey.pack.ts: "${r.was}" (${r.where})`);
    ok(r.now.en.includes('{name}') && r.now.ja.includes('{name}'), `new line does not use {name} in both languages: ${r.where}`);
  }
  ok(all.includes(JSON.stringify(P.none[0].en).slice(1, -1)), 'the "none" line is not the opening line of today');
} catch (e) { bad.push(`threw: ${e.stack ?? e.message}`); }
await vite.close();

if (bad.length) { console.error(`FAILED ${bad.length} of ${n} checks:`); for (const b of bad) console.error('  - ' + b); process.exit(1); }
console.log(`PASS: ${n} checks on the staged name pack`);
