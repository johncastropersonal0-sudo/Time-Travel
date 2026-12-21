#!/usr/bin/env node
// node scripts/licence-report.mjs : lists the licence of every installed dependency, read from each package.json in node_modules, so the credits page can be checked against facts.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
const top = JSON.parse(readFileSync('package.json', 'utf8')), direct = new Set([...Object.keys(top.dependencies ?? {}), ...Object.keys(top.devDependencies ?? {})]);
const rows = [];
for (const d of readdirSync('node_modules')) {
  const names = d.startsWith('@') ? readdirSync(`node_modules/${d}`).map((x) => `${d}/${x}`) : [d];
  for (const n of names) { const f = `node_modules/${n}/package.json`; if (!existsSync(f)) continue; const j = JSON.parse(readFileSync(f, 'utf8')); rows.push({ name: j.name ?? n, version: j.version, licence: typeof j.license === 'string' ? j.license : j.license?.type ?? (j.licenses?.map((l) => l.type).join(' OR ') ?? 'UNKNOWN'), direct: direct.has(n) }); }
}
rows.sort((a, b) => Number(b.direct) - Number(a.direct) || a.name.localeCompare(b.name));
for (const r of rows) console.log(`${r.direct ? '*' : ' '} ${r.name}@${r.version}  ${r.licence}`);
console.log(`\n${rows.length} packages (* = direct). Unknown: ${rows.filter((r) => r.licence === 'UNKNOWN').map((r) => r.name).join(', ') || 'none'}`);
