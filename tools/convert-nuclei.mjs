// Nuclei of the brainstem and of the ventral diencephalon, which the FreeSurfer meshes do not separate:
// takes them from two atlases in MNI152 space, brings them into this brain and writes
// data/nuclei.mesh.gz and the entry "nuclei" of data/brain.json. Needs only Node (18 or later).
//
// Usage: node tools/convert-nuclei.mjs <folder with the atlas files> [--fit]
//
// The folder must have, with these names (all in MNI152 space, 1 mm):
//   CIT168 v1.1.0 (Pauli, Nili and Tyszka 2018; https://osf.io/jkzwp/; CC BY 4.0)
//     CIT168toMNI152-FSL_det.nii.gz, CIT168toMNI152-FSL_T1w_brain_1mm.nii.gz (only for --fit)
//   Harvard Ascending Arousal Network Atlas v2.0 (Edlow and others; doi:10.5061/dryad.zw3r228d2; CC0)
//     AAN_<nucleus>_MNI152_1mm_v2p0.nii.gz
//
// How the atlases are brought into this brain: by an affine transform (FIT below), found by --fit in two
// steps. First, the centroids of the putamen, caudate, accumbens and pallidum of CIT168 against those of
// this brain. Then the surface of the brainstem and of the fourth ventricle of this brain is laid on the
// T1 image of the atlas, and moved until the image is brighter inside the brainstem than outside it all
// around (boundary-based registration, Greve and Fischl 2009). The nuclei are therefore placed by the
// shape of the brainstem, not seen in this brain: MRI at 1 mm does not show them.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const dir = process.argv[2], doFit = process.argv.includes('--fit');
if (!dir) { console.error('usage: node tools/convert-nuclei.mjs <folder with the atlas files> [--fit]'); process.exit(1); }

// this brain (mm) -> MNI152 (mm): three rows of a 4 × 4 matrix. The result of --fit.
let FIT = [1.03104, -0.0118, -0.03826, 0.6026, 0.00107, 1.00882, -0.20606, -0.3821, 0.03778, 0.19728, 1.04492, 13.83107];

const H = 0.5;          // mm: grid on which the nuclei are redrawn
const SIGMA = 0.8;      // mm: smoothing of the 1 mm labels
const MARGIN = 0.35;    // mm: the nuclei stay this far inside the brainstem
const LR = (n) => [['Left-' + n, -1], ['Right-' + n, 1]];
// name of the mesh -> labels of CIT168 (numbers of the det file), or files of the Harvard atlas
const NUCLEI = [
  ...LR('Substantia-nigra-compacta').map(([n, s]) => ({ n, s, cit: [7] })),
  ...LR('Substantia-nigra-reticulata').map(([n, s]) => ({ n, s, cit: [9] })),
  ...LR('Ventral-tegmental-area').map(([n, s]) => ({ n, s, cit: [10, 11] })),   // parabrachial pigmented nucleus and VTA proper
  ...LR('Red-nucleus').map(([n, s]) => ({ n, s, cit: [8] })),
  ...LR('Subthalamic-nucleus').map(([n, s]) => ({ n, s, cit: [16] })),
  { n: 'Periaqueductal-gray', aan: ['PAG'] },
  { n: 'Dorsal-raphe', aan: ['DR'] },
  { n: 'Median-raphe', aan: ['MnR'] },
  ...LR('Locus-coeruleus').map(([n, s]) => ({ n, s, aan: [s < 0 ? 'LC_L' : 'LC_R'] })),
  ...LR('Laterodorsal-tegmental').map(([n, s]) => ({ n, s, aan: [s < 0 ? 'LDTg_L' : 'LDTg_R'] })),
  ...LR('Pedunculotegmental').map(([n, s]) => ({ n, s, aan: [s < 0 ? 'PTg_L' : 'PTg_R'] })),   // (the file of the left one also holds the right one)
  ...LR('Parabrachial-complex').map(([n, s]) => ({ n, s, aan: [s < 0 ? 'PBC_L' : 'PBC_R'] })),
  ...LR('Pontis-oralis').map(([n, s]) => ({ n, s, aan: [s < 0 ? 'PnO_L' : 'PnO_R'] })),
  ...LR('Midbrain-reticular-formation').map(([n, s]) => ({ n, s, aan: [s < 0 ? 'mRt_L' : 'mRt_R'] })),
];

// ---------------------------------------------------------------- reading
function nifti(name) {
  let b = fs.readFileSync(path.join(dir, name));
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  if (b.readInt32LE(0) !== 348) throw new Error(name + ': not a little-endian NIfTI-1 file');
  const [X, Y, Z] = [42, 44, 46].map(o => b.readInt16LE(o)), type = b.readInt16LE(70), off = b.readFloatLE(108);
  const T = { 2: Uint8Array, 4: Int16Array, 8: Int32Array, 16: Float32Array, 64: Float64Array }[type];
  if (!T) throw new Error(`${name}: data type ${type}`);
  const at = b.byteOffset + off, d = new T(b.buffer.slice(at, at + X * Y * Z * T.BYTES_PER_ELEMENT));
  let M = [280, 296, 312].map(o => [0, 4, 8, 12].map(k => b.readFloatLE(o + k)));
  if (b.readInt16LE(254) <= 0) {   // no matrix (sform): the quaternion (qform) tells the same
    const [q1, q2, q3, ...t] = [256, 260, 264, 268, 272, 276].map(o => b.readFloatLE(o)), q0 = Math.sqrt(Math.max(0, 1 - q1 * q1 - q2 * q2 - q3 * q3)), sz = [80, 84, 88].map(o => b.readFloatLE(o));
    if (b.readFloatLE(76) < 0) sz[2] *= -1;
    M = [[q0 * q0 + q1 * q1 - q2 * q2 - q3 * q3, 2 * (q1 * q2 - q0 * q3), 2 * (q1 * q3 + q0 * q2)], [2 * (q1 * q2 + q0 * q3), q0 * q0 + q2 * q2 - q1 * q1 - q3 * q3, 2 * (q2 * q3 - q0 * q1)], [2 * (q1 * q3 - q0 * q2), 2 * (q2 * q3 + q0 * q1), q0 * q0 + q3 * q3 - q2 * q2 - q1 * q1]].map((r, i) => [...r.map((v, k) => v * sz[k]), t[i]]);
  }
  if (M[0][0] !== -1 || M[1][1] !== 1 || M[2][2] !== 1 || M[0][3] !== 90 || M[1][3] !== -126 || M[2][3] !== -72) throw new Error(name + ': not on the 1 mm grid of MNI152');
  return { X, Y, Z, d };
}
// value of an image at a point in MNI152 mm, trilinear
function sample({ X, Y, Z, d }, q) {
  const x = 90 - q[0], y = q[1] + 126, z = q[2] + 72, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  if (i < 0 || j < 0 || k < 0 || i > X - 2 || j > Y - 2 || k > Z - 2) return 0;
  const f = x - i, g = y - j, h = z - k, o = (k * Y + j) * X + i, XY = X * Y;
  const row = (p) => d[p] + (d[p + 1] - d[p]) * f, face = (p) => row(p) + (row(p + X) - row(p)) * g;
  return face(o) + (face(o + XY) - face(o)) * h;
}
const apply = (M, p) => [0, 4, 8].map(r => M[r] * p[0] + M[r + 1] * p[1] + M[r + 2] * p[2] + M[r + 3]);

function readBrain() {   // format: tools/compress-brain.ps1
  const J = JSON.parse(fs.readFileSync(path.join(DATA, 'brain.json'), 'utf8')), u = zlib.gunzipSync(fs.readFileSync(path.join(DATA, J.file)));
  const out = {};
  let o = 0;
  for (const m of J.meshes) {
    const n = m.vcount, len = n * 3, pos = new Float64Array(len), idx = new Uint32Array(m.icount);
    for (let c = 0; c < 3; c++) for (let i = 0, v = 0; i < n; i++) { const k = o + c * n + i, z = u[k] | (u[k + len] << 8); v += (z >>> 1) ^ -(z & 1); pos[i * 3 + c] = v * J.scale; }
    o += len * 2;
    for (let i = 0, v = 0; i < m.icount; i++) { const z = u[o + i] | (u[o + m.icount + i] << 8); v += (z >>> 1) ^ -(z & 1); idx[i] = v; }
    o += m.icount * 2;
    out[m.name] = { pos, idx };
  }
  return out;
}
// volume, centroid and outward normals of the vertices of a closed mesh
function solid({ pos, idx }) {
  let V = 0;
  const c = [0, 0, 0], nr = new Float64Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, d] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], u = [0, 1, 2].map(i => pos[b + i] - pos[a + i]), w = [0, 1, 2].map(i => pos[d + i] - pos[a + i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], v = (pos[a] * n[0] + pos[a + 1] * n[1] + pos[a + 2] * n[2]) / 6;
    V += v;
    for (let i = 0; i < 3; i++) { c[i] += v * (pos[a + i] + pos[b + i] + pos[d + i]) / 4; for (const q of [a, b, d]) nr[q + i] += n[i]; }
  }
  for (let i = 0; i < nr.length; i += 3) { const l = Math.hypot(nr[i], nr[i + 1], nr[i + 2]) * Math.sign(V) || 1; for (let k = 0; k < 3; k++) nr[i + k] /= l; }
  return { V: Math.abs(V), c: c.map(x => x / V), nr };
}

const brain = readBrain(), det = nifti('CIT168toMNI152-FSL_det.nii.gz');

// ---------------------------------------------------------------- registration
function fit() {
  const t1 = nifti('CIT168toMNI152-FSL_T1w_brain_1mm.nii.gz');
  const centre = (labels, side) => {
    const c = [0, 0, 0];
    let n = 0;
    for (let k = 0; k < det.Z; k++) for (let j = 0; j < det.Y; j++) for (let i = 0; i < det.X; i++) {
      const x = 90 - i;
      if ((side < 0 ? x < 0.5 : x >= 0.5) && labels.includes(det.d[(k * det.Y + j) * det.X + i])) { c[0] += x; c[1] += j - 126; c[2] += k - 72; n++; }
    }
    return c.map(v => v / n);
  };
  const pairs = [];
  for (const [side, h] of [[-1, 'Left'], [1, 'Right']]) for (const [labels, n, w] of [[[1], 'Putamen', 1], [[2], 'Caudate', 0.6], [[3], 'Accumbens-area', 0.6], [[5, 6], 'Pallidum', 1.5]]) pairs.push({ q: centre(labels, side), p: solid(brain[`sub.${h}-${n}`]).c, w });
  const wsum = pairs.reduce((s, e) => s + e.w, 0);
  // translation, rotation, scale (logarithm) and shear, around the middle of the brainstem
  const C = [-1.5, -36, -30];
  const matrix = ([tx, ty, tz, a, b, g, sx, sy, sz, h1, h2, h3]) => {
    const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)], t = [tx, ty, tz];
    const R = [[cg * cb, cg * sb * sa - sg * ca, cg * sb * ca + sg * sa], [sg * cb, sg * sb * sa + cg * ca, sg * sb * ca - cg * sa], [-sb, cb * sa, cb * ca]];
    const S = [[Math.exp(sx), h1, h2], [0, Math.exp(sy), h3], [0, 0, Math.exp(sz)]];
    return R.flatMap((r, i) => { const m = [0, 1, 2].map(c => r[0] * S[0][c] + r[1] * S[1][c] + r[2] * S[2][c]); return [...m, t[i] + C[i] - m[0] * C[0] - m[1] * C[1] - m[2] * C[2]]; });
  };
  const centres = (M) => pairs.reduce((s, e) => { const q = apply(M, e.p); return s + e.w * q.reduce((t, x, i) => t + (x - e.q[i]) ** 2, 0); }, 0) / wsum;
  const stiff = (v) => 40 * (v[9] ** 2 + v[10] ** 2 + v[11] ** 2) + 8 * ((v[6] - v[7]) ** 2 + (v[7] - v[8]) ** 2 + (v[6] - v[8]) ** 2);
  const minimise = (f, v, step) => {
    const s = step.slice();
    let best = f(v);
    for (let it = 0; it < 400 && s[0] >= 0.005; it++) {
      let moved = false;
      for (let k = 0; k < v.length; k++) for (const d of [1, -1]) { const w = v.slice(); w[k] += d * s[k]; const c = f(w); if (c < best - 1e-7) { best = c; v = w; moved = true; s[k] *= 1.3; break; } }
      if (!moved) for (let k = 0; k < s.length; k++) s[k] *= 0.5;
    }
    return { v, best };
  };
  // points of the surface with the side that must be the brighter one. Not where the mesh of the brainstem
  // ends without a real border (above, against the diencephalon; below, at the spinal cord).
  const edge = [], bs = brain['sub.Brain-Stem'], v4 = brain['sub.4th-Ventricle'], nb = solid(bs).nr, nv = solid(v4).nr;
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < bs.pos.length; i += 3) { lo = Math.min(lo, bs.pos[i]); hi = Math.max(hi, bs.pos[i]); }
  for (let i = 0; i < bs.pos.length; i += 9) { const z = bs.pos[i + 2]; if ((z > hi - 4 && nb[i + 2] > 0.6) || z < lo + 4) continue; edge.push({ p: [...bs.pos.slice(i, i + 3)], n: [...nb.slice(i, i + 3)], s: 1 }); }
  for (let i = 0; i < v4.pos.length; i += 9) if (v4.pos[i + 1] >= -56) edge.push({ p: [...v4.pos.slice(i, i + 3)], n: [...nv.slice(i, i + 3)], s: -1 });
  const value = (M, { p, n }, t) => {
    const x = p[0] + t * n[0], y = p[1] + t * n[1], z = p[2] + t * n[2];
    return sample(t1, [M[0] * x + M[1] * y + M[2] * z + M[3], M[4] * x + M[5] * y + M[6] * z + M[7], M[8] * x + M[9] * y + M[10] * z + M[11]]);
  };
  const contrast = (M, e) => { const a = value(M, e, -1.4), b = value(M, e, 1.4); return e.s * (a - b) / (0.5 * (a + b) + 1e-3); };
  const bbr = (M, every) => { let s = 0, n = 0; for (let i = 0; i < edge.length; i += every, n++) s += 1 - Math.tanh(3 * (contrast(M, edge[i]) - 0.05)); return s / n; };
  const cost = (every) => (v) => { const M = matrix(v); return bbr(M, every) + 0.004 * centres(M) + 0.5 * stiff(v); };

  const step = [2, 2, 2, 0.05, 0.05, 0.05, 0.04, 0.04, 0.04, 0.02, 0.02, 0.02];
  const start = minimise(v => centres(matrix(v)) + 20 * stiff(v), [0, 8, 15, 0.1, 0, 0, 0, 0, 0, 0, 0, 0], step).v;
  // from a few places, so as not to stay in a local minimum, with one point in seven; then the best one with all
  const runs = [];
  for (const dy of [0, -3, 3]) for (const dz of [0, 4]) { const w = start.slice(); w[1] += dy; w[2] -= dz; runs.push(minimise(cost(7), w, step.map(x => x * 0.6))); }
  runs.sort((a, b) => a.best - b.best);
  console.log('fit: cost of the', runs.length, 'runs', runs.map(r => r.best.toFixed(3)).join(' '));
  const M = matrix(minimise(cost(1), runs[0].v, step.map(x => x * 0.1)).v);

  // how good it is: along the normal of each point, the way from the surface to the steepest change of the image
  const miss = edge.filter((_, i) => i % 2 === 0).map((e) => {
    let best = -Infinity, at = 0;
    for (let t = -4; t <= 4; t += 0.25) { const g = e.s * (value(M, e, t - 0.5) - value(M, e, t + 0.5)); if (g > best) { best = g; at = t; } }
    return Math.abs(at);
  }).sort((a, b) => a - b);
  console.log(`     surface of the brainstem to the edge in the image: median ${miss[miss.length >> 1]} mm, 75% within ${miss[Math.floor(miss.length * 0.75)]} mm`);
  console.log(`     right contrast in ${(edge.filter(e => contrast(M, e) > 0.05).length / edge.length * 100).toFixed(0)}% of the ${edge.length} points`);
  console.log('     FIT = [' + M.map(x => +x.toFixed(5)).join(', ') + ']');
  return M;
}
if (doFit) FIT = fit();
if (FIT.length !== 12) throw new Error('no transform: run with --fit');
const A = FIT, detA = Math.abs(A[0] * (A[5] * A[10] - A[6] * A[9]) - A[1] * (A[4] * A[10] - A[6] * A[8]) + A[2] * (A[4] * A[9] - A[5] * A[8]));

// ---------------------------------------------------------------- where the nuclei may lie
// Grid over the brainstem and the ventral diencephalon of this brain.
const HOSTS = ['sub.Brain-Stem', 'sub.Left-VentralDC', 'sub.Right-VentralDC'], HOLES = ['sub.4th-Ventricle', 'sub.3rd-Ventricle'];
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (const h of HOSTS) { const { pos } = brain[h]; for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i] - 2); hi[i % 3] = Math.max(hi[i % 3], pos[i] + 2); } }
const [NX, NY, NZ] = lo.map((l, i) => Math.ceil((hi[i] - l) / H) + 1), N = NX * NY * NZ, id = (i, j, k) => (k * NY + j) * NX + i;
const at = (i, j, k) => [lo[0] + i * H, lo[1] + j * H, lo[2] + k * H];

// inside of a closed mesh: crossings of the lines parallel to x
function voxels({ pos, idx }) {
  const out = new Uint8Array(N), cross = Array.from({ length: NY * NZ }, () => null);
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], E = 1e-4;   // (moved a little, so that no line meets a vertex)
    const Y = [a, b, c].map(o => (pos[o + 1] - lo[1]) / H + E), Zz = [a, b, c].map(o => (pos[o + 2] - lo[2]) / H + E * 1.7);
    const D = (Y[1] - Y[0]) * (Zz[2] - Zz[0]) - (Y[2] - Y[0]) * (Zz[1] - Zz[0]);
    if (!D) continue;
    for (let k = Math.max(0, Math.ceil(Math.min(...Zz))); k <= Math.min(NZ - 1, Math.floor(Math.max(...Zz))); k++) for (let j = Math.max(0, Math.ceil(Math.min(...Y))); j <= Math.min(NY - 1, Math.floor(Math.max(...Y))); j++) {
      const u = ((j - Y[0]) * (Zz[2] - Zz[0]) - (Y[2] - Y[0]) * (k - Zz[0])) / D, v = ((Y[1] - Y[0]) * (k - Zz[0]) - (j - Y[0]) * (Zz[1] - Zz[0])) / D;
      if (u < 0 || v < 0 || u + v > 1) continue;
      (cross[k * NY + j] ??= []).push((pos[a] + u * (pos[b] - pos[a]) + v * (pos[c] - pos[a]) - lo[0]) / H);
    }
  }
  cross.forEach((x, l) => { if (!x) return; x.sort((p, q) => p - q); for (let n = 0; n + 1 < x.length; n += 2) for (let i = Math.ceil(x[n]); i <= Math.floor(x[n + 1]); i++) if (i >= 0 && i < NX) out[l * NX + i] = 1; });
  return out;
}
// distance (mm) from each point of the grid to the nearest one of a set (Felzenszwalb and Huttenlocher)
function distance(set) {
  const f = Float64Array.from(set, v => (v ? 0 : 1e12));
  const pass = (n, stride, starts) => {
    const g = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (const s of starts) {
      for (let q = 0; q < n; q++) g[q] = f[s + q * stride];
      let k = 0;
      v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (let q = 1; q < n; q++) {
        let x;
        for (;;) { const p = v[k]; x = ((g[q] + q * q) - (g[p] + p * p)) / (2 * q - 2 * p); if (x > z[k] || k === 0) break; k--; }
        if (x <= z[k]) { v[k] = q; z[k + 1] = Infinity; continue; }
        k++; v[k] = q; z[k] = x; z[k + 1] = Infinity;
      }
      for (let q = 0, m = 0; q < n; q++) { while (z[m + 1] < q) m++; f[s + q * stride] = (q - v[m]) ** 2 + g[v[m]]; }
    }
  };
  const list = (n, m, a, b) => { const o = []; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) o.push(i * a + j * b); return o; };
  pass(NX, 1, list(NZ, NY, NX * NY, NX)); pass(NY, NX, list(NZ, NX, NX * NY, 1)); pass(NZ, NX * NY, list(NY, NX, NX, 1));
  return f.map(v => Math.sqrt(Math.min(v, 1e6)) * H);
}
const host = new Uint8Array(N);
for (const h of HOSTS) voxels(brain[h]).forEach((v, i) => { if (v) host[i] = 1; });
// the brainstem and the ventral diencephalon are separate meshes: the thin gap between them is filled (closing by 1 mm)
{ const near = distance(host).map(d => (d <= 1 ? 1 : 0)), out = distance(Uint8Array.from(near, v => 1 - v)); for (let i = 0; i < N; i++) if (out[i] > 1) host[i] = 1; }
for (const h of HOLES) voxels(brain[h]).forEach((v, i) => { if (v) host[i] = 0; });
const depth = distance(Uint8Array.from(host, v => 1 - v));   // mm inside

// ---------------------------------------------------------------- the nuclei on that grid
function blurred(mask, V) {   // Gaussian, separable, only around the label
  const R = 3, w = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * SIGMA * SIGMA))), s = w.reduce((a, b) => a + b), { X, Y } = V;
  let f = Float32Array.from(mask);
  const on = [];
  for (let i = 0; i < f.length; i++) if (f[i]) on.push(i);
  const box = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
  for (const i of on) [i % X, Math.floor(i / X) % Y, Math.floor(i / X / Y)].forEach((c, a) => { box[a][0] = Math.min(box[a][0], c - R); box[a][1] = Math.max(box[a][1], c + R); });
  for (const st of [1, X, X * Y]) {
    const g = new Float32Array(f.length);
    for (let k = box[2][0]; k <= box[2][1]; k++) for (let j = box[1][0]; j <= box[1][1]; j++) for (let i = box[0][0]; i <= box[0][1]; i++) { const o = (k * Y + j) * X + i; let a = 0; for (let n = -R; n <= R; n++) a += w[n + R] * f[o + n * st]; g[o] = a / s; }
    f = g;
  }
  return { ...V, d: f };
}
const fields = NUCLEI.map((e) => {
  let V, mask;
  if (e.cit) { V = det; mask = Uint8Array.from(det.d, v => (e.cit.includes(v) ? 1 : 0)); }
  else {
    const L = e.aan.map(a => nifti(`AAN_${a}_MNI152_1mm_v2p0.nii.gz`));
    V = L[0]; mask = Uint8Array.from(V.d, (_, i) => (L.some(l => l.d[i]) ? 1 : 0));
  }
  if (e.s) for (let i = 0; i < mask.length; i++) if (mask[i] && (90 - i % V.X >= 0.5 ? 1 : -1) !== e.s) mask[i] = 0;
  const target = mask.reduce((a, b) => a + b, 0) / detA, B = blurred(mask, V), g = new Float32Array(N), on = [];
  for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const v = sample(B, apply(A, at(i, j, k))); if (v > 1e-3) { const o = id(i, j, k); g[o] = v; on.push(v); } }
  // the level at which the smoothed nucleus keeps the volume it has in the atlas
  on.sort((a, b) => b - a);
  const level = on[Math.min(on.length - 1, Math.round(target / H ** 3))];
  for (let i = 0; i < N; i++) g[i] /= level;
  return { ...e, target, g };
});
// each point belongs to the nucleus that is strongest there; a hair of space is left between neighbours
const top1 = new Float32Array(N), top2 = new Float32Array(N), who = new Int16Array(N).fill(-1);
fields.forEach(({ g }, n) => { for (let i = 0; i < N; i++) if (g[i] > top1[i]) { top2[i] = top1[i]; top1[i] = g[i]; who[i] = n; } else if (g[i] > top2[i]) top2[i] = g[i]; });

// Surface of the zero level of a field on the grid: one vertex per cell that the surface crosses, at the
// mean of the crossings of its edges (naive surface nets, Gibson 1998), then smoothed without shrinking (Taubin 1995).
function surface(phi) {
  const vid = new Map(), pos = [], idx = [], E = [];
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  const val = (i, j, k, c) => phi(id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)));
  for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const v = [0, 1, 2, 3, 4, 5, 6, 7].map(c => val(i, j, k, c)), s = v.reduce((m, x, c) => m | (x > 0 ? 1 << c : 0), 0);
    if (s === 0 || s === 255) continue;
    const p = [0, 0, 0];
    let n = 0;
    for (const [a, b] of E) if ((v[a] > 0) !== (v[b] > 0)) { const t = v[a] / (v[a] - v[b]); for (let c = 0; c < 3; c++) { const x = (a >> c) & 1, y = (b >> c) & 1; p[c] += x + (y - x) * t; } n++; }
    vid.set(id(i, j, k), pos.length / 3);
    pos.push(lo[0] + (i + p[0] / n) * H, lo[1] + (j + p[1] / n) * H, lo[2] + (k + p[2] / n) * H);
  }
  const step = [1, NX, NX * NY];
  for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) for (let a = 0; a < 3; a++) {
    const o = id(i, j, k), in0 = phi(o) > 0, in1 = phi(o + step[a]) > 0;
    if (in0 === in1) continue;
    const u = step[(a + 1) % 3], w = step[(a + 2) % 3], q = [o - u - w, o - w, o, o - u].map(c => vid.get(c));   // the four cells around the edge
    const [q0, q1, q2, q3] = in0 ? q : [q[0], q[3], q[2], q[1]];   // counter-clockwise from outside
    idx.push(q0, q1, q2, q0, q2, q3);
  }
  const nb = Array.from({ length: pos.length / 3 }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) { nb[idx[t + a]].add(idx[t + (a + 1) % 3]); nb[idx[t + a]].add(idx[t + (a + 2) % 3]); }
  for (let it = 0; it < 12; it++) {
    const f = it % 2 ? -0.53 : 0.5, old = pos.slice();
    nb.forEach((s, v) => { for (let c = 0; c < 3; c++) { let m = 0; for (const n of s) m += old[n * 3 + c]; pos[v * 3 + c] = old[v * 3 + c] + f * (m / s.size - old[v * 3 + c]); } });
  }
  return { pos, idx };
}
// only the largest piece of a mesh (clipping can leave crumbs)
function largest({ pos, idx }) {
  const n = pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), find = (a) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
  for (let t = 0; t < idx.length; t += 3) { up[find(idx[t])] = find(idx[t + 1]); up[find(idx[t + 1])] = find(idx[t + 2]); }
  const size = new Map();
  for (let i = 0; i < n; i++) size.set(find(i), (size.get(find(i)) ?? 0) + 1);
  const keep = [...size].sort((a, b) => b[1] - a[1])[0][0], map = new Map(), p = [], x = [];
  for (let i = 0; i < n; i++) if (find(i) === keep) { map.set(i, p.length / 3); p.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); }
  for (let t = 0; t < idx.length; t += 3) if (find(idx[t]) === keep) x.push(map.get(idx[t]), map.get(idx[t + 1]), map.get(idx[t + 2]));
  return { pos: p, idx: x, pieces: size.size };
}

const SCALE = 0.01, meshes = [];
console.log('nucleus'.padEnd(38), 'atlas mm3, in this brain, share kept, vertices, pieces');
fields.forEach(({ n, g, target }, f) => {
  const phi = (o) => Math.min(g[o] - 1, who[o] === f ? g[o] - top2[o] - 0.05 : top2[o] - top1[o] - 0.05, (depth[o] - MARGIN) * 0.6);
  const m = largest(surface(phi)), q = Int32Array.from(m.pos, v => Math.round(v / SCALE)), p = Float64Array.from(q, v => v * SCALE), s = solid({ pos: p, idx: m.idx });
  console.log(n.padEnd(38), (target * detA).toFixed(0).padStart(6), s.V.toFixed(0).padStart(8), (s.V / target * 100).toFixed(0).padStart(8) + '%', String(q.length / 3).padStart(8), String(m.pieces).padStart(4), ' centre', s.c.map(v => v.toFixed(1)).join(' '));
  if (q.length / 3 > 65535) throw new Error(n + ': too many vertices');
  meshes.push({ name: 'sub.' + n, q, idx: m.idx });
});

// ---------------------------------------------------------------- packing (as in tools/compress-brain.ps1)
const raw = [];
const planes = (list) => {   // zigzag of the differences, low bytes and then high bytes
  const z = list.flatMap((L) => { let last = 0; return L.map((v) => { const d = v - last; last = v; return ((d << 1) ^ (d >> 31)) & 0xffff; }); });
  raw.push(Buffer.from(z.map(v => v & 255)), Buffer.from(z.map(v => v >> 8)));
};
const manifest = meshes.map(({ name, q, idx }) => {
  const c = [0, 1, 2].map(a => Array.from({ length: q.length / 3 }, (_, i) => q[i * 3 + a]));
  planes(c); planes([idx]);
  const mm = (f) => c.map(a => +(f(...a) * SCALE).toFixed(2));
  return { name, vcount: q.length / 3, icount: idx.length, wide: false, min: mm(Math.min), max: mm(Math.max) };
});
const buf = Buffer.concat(raw), gz = zlib.gzipSync(buf, { level: 9 });
fs.writeFileSync(path.join(DATA, 'nuclei.mesh.gz'), gz);
const jsonPath = path.join(DATA, 'brain.json');
let json = fs.readFileSync(jsonPath, 'utf8').replace(/"nuclei":\{[\s\S]*?\n\]\},/, '');
const entry = `"nuclei":{"file":"nuclei.mesh.gz","bytes":${gz.length},"rawBytes":${buf.length},"source":"CIT168 v1.1.0 (CC BY 4.0), Harvard Ascending Arousal Network Atlas v2.0 (CC0)","meshes":[\n${manifest.map(m => JSON.stringify(m)).join(',\n')}\n]},`;
json = json.replace(/^\{/, '{' + entry);
JSON.parse(json);
fs.writeFileSync(jsonPath, json);
console.log(`${meshes.length} nuclei, ${manifest.reduce((s, m) => s + m.vcount, 0)} vertices, ${manifest.reduce((s, m) => s + m.icount, 0) / 3} triangles -> nuclei.mesh.gz ${gz.length} bytes (${buf.length} unpacked)`);
