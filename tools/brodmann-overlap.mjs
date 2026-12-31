// How much of each Desikan-Killiany region belongs to each Brodmann area, in two atlases of Brodmann's map
// drawn on the average brain of FreeSurfer (fsaverage). It checks the areas listed in src/regions.js and
// writes nothing: the app does not use these files. Needs only Node (18 or later).
//
// Usage: node tools/brodmann-overlap.mjs <folder with the files>
//
// The folder must have, for lh and rh:
//   from the subject fsaverage of FreeSurfer: ?h.aparc.annot (Desikan-Killiany), ?h.PALS_B12_Brodmann.annot
//     (Van Essen 2005) and ?h.white
//   ?h.fsaverage_Brodmann.label.gii, of Pijnenburg et al. 2021 (doi:10.1016/j.neuroimage.2021.118274;
//     CC BY-NC-SA 4.0; package of the authors at www.dutchconnectomelab.nl)
//
// Neither atlas was drawn from histology of the brain on which it lies: both carry Brodmann's drawing over
// by the folds. That is why an area enters the list of a region only when it is in both.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2];
if (!dir) { console.error('usage: node tools/brodmann-overlap.mjs <folder with the files>'); process.exit(1); }
const MIN = 10, MEAN = 15;   // % of the region: in each atlas, and on average

// FreeSurfer annotation: the name of the label of each vertex
function readAnnot(file) {
  const b = fs.readFileSync(path.join(dir, file));
  let o = 0;
  const int = () => { o += 4; return b.readInt32BE(o - 4); };
  const code = new Int32Array(int());
  for (let k = 0; k < code.length; k++) { const v = int(); code[v] = int(); }
  const names = {};
  int(); int(); int();   // there is a colour table; version 2; its size
  const skip = int();    // the name of its file
  o += skip;
  for (let k = int(); k > 0; k--) {
    int();
    const len = int(), name = b.toString('latin1', o, o + len).replace(/\0/g, '');
    o += len;
    names[int() + (int() << 8) + (int() << 16)] = name;
    int();
  }
  return Array.from(code, (c) => names[c] ?? '');
}

// GIFTI with one array of labels (base64, compressed)
function readGifti(file) {
  const s = fs.readFileSync(path.join(dir, file), 'utf8'), names = {};
  for (const m of s.matchAll(/<Label\s+Key="(-?\d+)"[^>]*><!\[CDATA\[([^\]]*)/g)) names[m[1]] = m[2];
  const b = zlib.inflateSync(Buffer.from(s.match(/<Data>([\s\S]*?)<\/Data>/)[1].trim(), 'base64'));
  return Array.from({ length: b.length / 4 }, (_, k) => names[b.readInt32LE(k * 4)] ?? '');
}

// FreeSurfer surface: the area (mm²) around each vertex
function readAreas(file) {
  const b = fs.readFileSync(path.join(dir, file));
  let o = b.indexOf('\n\n') + 2;
  const nv = b.readInt32BE(o), nf = b.readInt32BE(o + 4), area = new Float64Array(nv);
  o += 8;
  const p = Float64Array.from({ length: nv * 3 }, (_, k) => b.readFloatBE(o + k * 4));
  o += nv * 12;
  for (let t = 0; t < nf; t++) {
    const [i, j, k] = [0, 1, 2].map((c) => b.readInt32BE(o + (t * 3 + c) * 4));
    const u = [0, 1, 2].map((c) => p[j * 3 + c] - p[i * 3 + c]), w = [0, 1, 2].map((c) => p[k * 3 + c] - p[i * 3 + c]);
    const a = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 6;
    area[i] += a; area[j] += a; area[k] += a;
  }
  return area;
}

// the second atlas joins some areas: both are compared by the same groups
const GROUPS = { 1: '1+3', 3: '1+3', '1_3': '1+3', 26: '26+29+30', 29: '26+29+30', 30: '26+29+30', '26_29_30': '26+29+30',
  35: '35+36', 36: '35+36', '35_36': '35+36', 41: '41+42', 42: '41+42', '41_42_52': '41+42' };
const areaOf = (label) => { const n = label.replace(/^.*(Brodmann\.|BA)/, ''); return /^\d/.test(n) ? GROUPS[n] ?? n : 'none'; };

const share = [{}, {}];   // atlas -> region -> area -> mm²
for (const h of ['lh', 'rh']) {
  const region = readAnnot(`${h}.aparc.annot`), area = readAreas(`${h}.white`);
  [readAnnot(`${h}.PALS_B12_Brodmann.annot`), readGifti(`${h}.fsaverage_Brodmann.label.gii`)].forEach((atlas, n) => {
    if (atlas.length !== region.length) throw new Error(`${h}: the files are of different surfaces`);
    region.forEach((r, k) => { const o = (share[n][r] ??= {}), a = areaOf(atlas[k]); o[a] = (o[a] ?? 0) + area[k]; });
  });
}

const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'regions.js'), 'utf8');
let missing = 0;
for (const [, key, ba] of src.matchAll(/^ {2}(\w+): \{ pt: .*?ba: '([^']*)'/gm)) {
  const pct = share.map((s) => { const t = Object.values(s[key]).reduce((a, b) => a + b); return (a) => 100 * (s[key][a] ?? 0) / t; });
  const areas = [...new Set(share.flatMap((s) => Object.keys(s[key])))].filter((a) => a !== 'none')
    .map((a) => ({ a, p: pct.map((f) => f(a)) })).sort((x, y) => y.p[0] + y.p[1] - x.p[0] - x.p[1]);
  const listed = new Set(ba.match(/\d+/g).flatMap((n) => [n, GROUPS[n] ?? n]));
  const lacks = areas.filter(({ a, p }) => Math.min(...p) >= MIN && p[0] + p[1] >= 2 * MEAN && !listed.has(a)).map((x) => x.a);
  missing += lacks.length;
  console.log(key.padEnd(25), ba.padEnd(30), areas.filter(({ p }) => p[0] + p[1] >= 10).map(({ a, p }) => `${a}: ${p.map(Math.round).join('/')}%`).join(', ')
    + (lacks.length ? '   MISSING: ' + lacks.join(', ') : ''));
}
console.log(missing ? `${missing} areas missing in src/regions.js` : 'no area missing in src/regions.js');
process.exitCode = missing ? 1 : 0;
