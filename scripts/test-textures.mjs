// Checks that every generated texture exists, is a valid PNG of the right size, and is not blank.
// Run: npm run test:textures   (regenerate first with: npm run textures)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIR = path.resolve('public/textures');
const sets = ['stone', 'moss', 'paint_peel', 'wood', 'roof_tiles', 'cracked_ground', 'rust', 'stone_path', 'granite_polished', 'bark'];
const expected = {};
for (const s of sets) { expected[`${s}_color.png`] = [512, 512, 2]; expected[`${s}_normal.png`] = [512, 512, 2]; expected[`${s}_rough.png`] = [512, 512, 0]; }
expected['cloth_red_color.png'] = [512, 512, 2]; expected['cloth_red_normal.png'] = [512, 512, 2];
expected['cloth_faded_color.png'] = [512, 512, 2]; expected['cloth_faded_normal.png'] = [512, 512, 2];
expected['wood_splinters.png'] = [256, 256, 6]; expected['dust_puff.png'] = [128, 128, 6];
expected['canopy_dapple_mask.png'] = [256, 256, 0]; expected['cloud_shadow_mask.png'] = [256, 256, 0];
expected['vine_leaf_atlas.png'] = [512, 512, 6]; expected['grass_fern_atlas.png'] = [512, 512, 6];
expected['contact_blob.png'] = [128, 128, 6]; expected['contact_blob_square.png'] = [128, 128, 6];
for (const e of ['edo', 'meiji', 'modern', 'future']) for (const l of ['far', 'near']) expected[`skyline_${e}_${l}.png`] = [1024, 256, 6];

let bad = 0;
const fail = (n, m) => { bad++; console.error('FAIL', n, '-', m); };
for (const [name, [w, h, type]] of Object.entries(expected)) {
  const f = path.join(DIR, name);
  if (!fs.existsSync(f)) { fail(name, 'missing'); continue; }
  const b = fs.readFileSync(f);
  if (b.readUInt32BE(0) !== 0x89504e47) { fail(name, 'not a PNG'); continue; }
  const W = b.readUInt32BE(16), H = b.readUInt32BE(20), T = b[25];
  if (W !== w || H !== h || T !== type) { fail(name, `expected ${w}x${h} type ${type}, got ${W}x${H} type ${T}`); continue; }
  // inflate the pixel data and make sure it is not a single flat value
  let pos = 8, idat = [];
  while (pos < b.length) { const len = b.readUInt32BE(pos), t = b.toString('ascii', pos + 4, pos + 8); if (t === 'IDAT') idat.push(b.subarray(pos + 8, pos + 8 + len)); pos += 12 + len; }
  const raw = zlib.inflateSync(Buffer.concat(idat)); const seen = new Set(); for (let i = 1; i < raw.length && seen.size < 8; i += 97) seen.add(raw[i]);
  if (seen.size < 3) fail(name, 'image looks blank/flat');
  if (type === 6) { // atlases and silhouettes must contain both transparent and opaque pixels
    const ch = 4, stride = W * ch + 1; let lo = false, hi = false;
    for (let y = 0; y < H && !(lo && hi); y += 3) for (let x = 0; x < W; x += 3) { const a = raw[y * stride + 1 + x * ch + 3]; if (a < 8) lo = true; if (a > 247) hi = true; }
    if (!(lo && hi) && !name.startsWith('contact') && name !== 'dust_puff.png') fail(name, 'alpha is not a mix of transparent and opaque');
  }
}
const extra = fs.readdirSync(DIR).filter((f) => f.endsWith('.png') && !(f in expected));
if (extra.length) console.warn('note: unlisted PNGs in public/textures:', extra.join(', '));
console.log(bad ? `${bad} problem(s)` : `OK: ${Object.keys(expected).length} textures present, correct size, not blank`);
process.exit(bad ? 1 : 0);
