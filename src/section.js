// Histological section. When the brain is cut by a plane, the cut face is filled with a
// procedural Nissl stain (cresyl violet) computed from the real contours of this brain:
// the pial surface and the white matter surface give the cortical ribbon, with the thickness that the
// cortex has at each place (depth = part of the way from the pia to the white matter), the subcortical
// surfaces give the nuclei, the layers of the hippocampus (depth = distance to its surface) and
// those of the cerebellum (depth = distance to the pia of its folia, see folia.js). The stain is resolution-independent, so the zoom goes on
// continuously from the grey-matter ribbon to the layers, the cell columns and single cells.
import * as THREE from 'three';
import { PROFILES } from './micro.js';
import { FOLIA, FOLIA_GLSL, FOLIA_DEPTH_GLSL, foliaDepth } from './folia.js';
import { CORTEX_KEYS } from './tissue.js';

const V3 = THREE.Vector3;
const GRID = 96;          // acceleration grid over the cut face
const CHUNK = 256;        // triangles per culling chunk
const TEXW = 2048;
const MAXLAY = 8;

const LAYER_KEYS = [...CORTEX_KEYS, 'hippocampus'];   // tissues with a table of layers in the shader
export const NUC_KEYS = ['striatum', 'thalamus', 'nucleus', 'cerebellum', 'hippocampus', 'whitematter', 'ventricle', 'amygdala', 'pallidum', 'brainstem',
  'nigra', 'nigrar', 'vta', 'ruber', 'subthalamic', 'pag', 'raphe', 'coeruleus', 'tegmental', 'reticular'];

// soma diameter (µm; width, in pyramidal cells) of each cell type: the mean of the ones in the tissue block (GEN in micro.js)
const SOMA = {
  pyr23: 15, pyr4: 12, pyr5: 24, pyr6: 17, stellate: 12, stellate_ec: 16, basket: 14, chandelier: 12, martinotti: 12, vip: 10, ngf: 9,
  purkinje: 28, granule_cb: 6, golgi_cb: 16, stellate_cb: 9, ca1: 19, olm: 12, msn: 13, cholinergic: 30,
  relay: 20, multipolar: 22, pyr_bla: 17, pallidal: 26, interneuron: 12,
};   // (the types of the nuclei are not needed here: see NUC)

/** Thickness of the grey matter (mm) of a tissue profile (a mean; the real one is that of the surfaces). */
export function grayThickness(key) {
  const P = PROFILES[key];
  if (!P) return 2.5;
  return P.layers.filter(l => !l.white).reduce((s, l) => s + l.t, 0) / 1000;
}

function layerParams(l) {
  let n = 0, size = 0, pyr = 0;
  for (const [t, c] of l.cells) {
    if (!(t in SOMA)) continue;   // glia is drawn on its own, and so are the Betz cells (GIANT)
    n += c; size += SOMA[t] * c;
    if (t.startsWith('pyr') || t === 'ca1') pyr += c;
  }
  return {
    occ: Math.min(0.92, Math.max(0.04, l.dots * 0.75)),
    size: n ? size / n : 10,
    pyr: n ? pyr / n : 0,
  };
}

function layerTables() {
  const A = [], B = [], thick = [], count = [];
  for (const k of LAYER_KEYS) {
    // the cortex ends at the white matter (drawn on its own); the white layer of the hippocampus is the outermost
    const gray = PROFILES[k].layers.filter(l => !l.white || k === 'hippocampus');
    const tot = gray.reduce((s, l) => s + l.t, 0);
    thick.push(tot / 1000); count.push(gray.length);
    let acc = 0;
    for (let i = 0; i < MAXLAY; i++) {
      const l = gray[i];
      if (!l) { A.push(new THREE.Vector4(1, 0, 10, 0)); B.push(new THREE.Vector4(0, 0, 0, 0)); continue; }
      acc += l.t;
      const p = layerParams(l);
      A.push(new THREE.Vector4(acc / tot, p.occ, p.size, p.pyr));
      B.push(new THREE.Vector4(l.islands ? 1 : 0, 0, l.gennari ? 1 : 0, l.white ? 1 : 0));
    }
  }
  return { A, B, thick, count };
}

// Betz cells: the part of the depth where they lie (layer Vb of the primary motor cortex)
const GIANT = (() => {
  const L = PROFILES.motor.layers.filter(l => !l.white), tot = L.reduce((s, l) => s + l.t, 0), i = L.findIndex(l => l.cells.some(([t]) => t === 'betz'));
  const top = L.slice(0, i).reduce((s, l) => s + l.t, 0);
  return { p: LAYER_KEYS.indexOf('motor'), f0: top / tot, f1: (top + L[i].t) / tot };
})();

// Subfields of the hippocampus, by the side of its long axis on which they lie, in a coronal plane
// (degrees: 0 lateral, 90 up, 180 medial, -90 down). Schematic, for the body of the hippocampus: CA1 at
// the side of the ventricle and below, CA2 and CA3 above, the subiculum below and medially, and on the
// medial side the dentate gyrus and the fimbria. The mesh is a single piece: MRI at 1 mm does not
// separate them.
const HIPPO = [[-150, 'DG'], [-95, 'SUB'], [50, 'CA1'], [70, 'CA2'], [125, 'CA3'], [181, 'DG']];   // upper limit of each one
const hippoField = (lateral, up) => { const a = Math.atan2(up, lateral) * 180 / Math.PI; return HIPPO.find(([to]) => a <= to)[1]; };

// The long axis of a hippocampus: x and z of its middle as cubic functions of y (all in mm, mesh
// coordinates: x right, y front, z up), fitted to the mean of the vertices in 20 slices.
const T01 = (y, [y0, h]) => Math.min(1, Math.max(-1, (y - y0) / h));
const cubic = (c, t) => c[0] + t * (c[1] + t * (c[2] + t * c[3]));
function longAxisOf(pos) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
  const N = 20, bins = Array.from({ length: N }, () => [0, 0, 0]), range = [(lo + hi) / 2, (hi - lo) / 2, 0, 0];
  for (let i = 0; i < pos.length; i += 3) { const b = bins[Math.min(N - 1, Math.floor((pos[i + 1] - lo) / (hi - lo) * N))]; b[0]++; b[1] += pos[i]; b[2] += pos[i + 2]; }
  const fit = (k) => {   // least squares, by Gauss-Jordan on the normal equations
    const A = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]);
    bins.forEach((b, n) => { if (!b[0]) return; const t = (n + 0.5) / N * 2 - 1, p = [1, t, t * t, t ** 3]; for (let r = 0; r < 4; r++) { for (let c = 0; c < 4; c++) A[r][c] += p[r] * p[c]; A[r][4] += p[r] * b[k] / b[0]; } });
    for (let c = 0; c < 4; c++) { const d = A[c][c]; for (let j = 0; j < 5; j++) A[c][j] /= d; for (let r = 0; r < 4; r++) if (r !== c) { const f = A[r][c]; for (let j = 0; j < 5; j++) A[r][j] -= f * A[c][j]; } }
    return A.map(r => r[4]);
  };
  return { range, x: fit(1), z: fit(2) };
}

// occupancy, soma diameter (µm), pyramidal fraction (negative: fraction with neuromelanin), fibre bundles (0 to 1: part of the tissue)
const NUC = [
  [0.42, 13, 0, 0.3],   // striatum: medium spiny neurons + pale fascicles (pencil fibres of Wilson)
  [0.38, 19, 0, 0],   // thalamus
  [0.28, 20, 0, 0],   // generic nucleus
  [0, 0, 0, 0],       // cerebellum (layers: cerebTissue)
  [0, 0, 0, 0],       // hippocampus (layers: hippoTissue)
  [0, 0, 0, 0],       // white matter
  [0, 0, 0, 0],       // ventricle (hole)
  [0.34, 17, 0.6, 0], // amygdala: principal cells like pyramids
  [0.13, 26, 0, 0.5], // pallidum: few large cells between bundles of myelinated fibres
  [0.2, 22, 0, 0.55], // brainstem: nuclei and tracts, mixed
  // Nuclei of the brainstem. Occupancy from the density of neurons where it is known (Alho et al. 2016,
  // Bokulić et al. 2021) and otherwise by the look of the nucleus in Nissl atlases: approximate.
  [0.26, 27, -0.75, 0.15], // substantia nigra, pars compacta
  [0.12, 24, 0, 0.4],      // substantia nigra, pars reticulata
  [0.2, 22, -0.4, 0.3],    // ventral tegmental area
  [0.13, 28, 0, 0.45],     // red nucleus: crossed by the superior cerebellar peduncle
  [0.18, 21, 0, 0.15],     // subthalamic nucleus
  [0.3, 14, 0, 0],         // periaqueductal grey: small cells, packed
  [0.24, 22, 0, 0.3],      // raphe nuclei
  [0.34, 30, -0.9, 0.1],   // locus coeruleus: large cells, packed
  [0.18, 24, 0, 0.4],      // pedunculopontine and laterodorsal tegmental nuclei
  [0.14, 24, 0, 0.5],      // reticular formation and parabrachial complex
].map(v => new THREE.Vector4(...v));

// Giant cholinergic interneurons of the human striatum: 361 per mm³ on average (Bernácer et al. 2007). A cut
// of ~20 µm holds the ones whose centre is in it or up to half a cell away: d (µm), diameter; n, cells per mm²;
// grey, the part of the striatum outside the fascicles that the shader draws (bundleAt, with the 0.3 of NUC).
const LARGE = { d: SOMA.cholinergic, n: 361 * (20 + SOMA.cholinergic) / 1000, grey: 0.67 };

// depth (µm) at which each layer of the cerebellar cortex ends: molecular, Purkinje, granular
const CB = PROFILES.cerebellum.layers.filter(l => !l.white).map(((s) => (l) => (s += l.t))(0));

const vertexShader = /* glsl */`
  uniform float uR;
  varying vec2 vP;
  void main() {
    vP = position.xy * uR;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * uR, 0.0, 1.0);
  }`;

const fragmentShader = /* glsl */`
  precision highp float;
  precision highp int;
  precision highp sampler2D;
  uniform sampler2D segTex;
  uniform sampler2D listTex;
  uniform sampler2D cellTex;
  uniform float uR;
  uniform float uGrid;
  uniform float uArc0;
  uniform float uAlpha;
  uniform vec4 layA[${LAYER_KEYS.length * MAXLAY}];
  uniform vec4 layB[${LAYER_KEYS.length * MAXLAY}];
  uniform float thick[${LAYER_KEYS.length}];
  uniform float layN[${LAYER_KEYS.length}];
  uniform vec4 uHip[6];                      // long axis of each hippocampus, left and right (see longAxisOf): range of y, x, z
  uniform vec3 uCutO, uCutX, uCutY, uCutM;   // the cut in mesh coordinates: centre, axes and normal
  uniform vec4 nuc[${NUC_KEYS.length}];
  uniform float uWhite; uniform int uNest;   // 1: the white matter surface is in the cut
  varying vec2 vP;

  const vec3 GM = vec3(0.90, 0.84, 0.93);      // stained neuropil
  const vec3 NISSL = vec3(0.34, 0.15, 0.50);   // Nissl substance (cresyl violet)
  const vec3 WHITE = vec3(0.965, 0.955, 0.975); // white matter: almost unstained
  const vec3 NUCPALE = vec3(0.70, 0.58, 0.80);  // neuronal nucleus (pale, lightly stained chromatin)
  const vec3 GLIA = vec3(0.28, 0.12, 0.42);

  ${FOLIA_GLSL}
  ${FOLIA_DEPTH_GLSL}
  float h1(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  vec4 h4(vec2 p) { vec4 p4 = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); p4 += dot(p4, p4.wzxy + 33.33); return fract((p4.xxyz + p4.yzzw) * p4.zywx); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y);
  }
  ivec2 at(int i) { return ivec2(i % ${TEXW}, i / ${TEXW}); }

  int layerOf(int p, float f) {
    int n = int(layN[p] + 0.5);
    for (int i = 0; i < ${MAXLAY}; i++) {
      if (i >= n - 1 || f <= layA[p * ${MAXLAY} + i].x) return p * ${MAXLAY} + i;
    }
    return p * ${MAXLAY};
  }

  // One neuron body. q: position in units of the soma radius, +y toward the pia.
  vec3 drawCell(vec3 col, vec2 q, float aa, float pyr, float shade, float granule) {
    float body, nucl;
    if (pyr > 0.5) {
      float y = q.y;
      float taper = 1.0 - 0.62 * smoothstep(-0.4, 1.35, y);
      float e = length(vec2(q.x / (0.78 * taper), (y - 0.1) / 1.2));
      body = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, e);
      float w = 0.11 * max(0.25, 1.0 - (y - 1.2) * 0.3);
      float ap = (1.0 - smoothstep(w - aa, w + aa, abs(q.x))) * step(1.0, y) * (1.0 - smoothstep(1.4, 3.4, y));
      body = max(body, ap * 0.8);
      nucl = 1.0 - smoothstep(0.42 - aa, 0.42 + aa, length(q - vec2(0.0, -0.08)));
    } else {
      body = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, length(q * vec2(1.0, 1.08)));
      nucl = 1.0 - smoothstep(0.56 - aa, 0.56 + aa, length(q));
    }
    float nucleolus = 1.0 - smoothstep(0.09 - aa, 0.09 + aa, length(q - vec2(0.1, -0.06)));
    float k = (1.0 - granule) * (1.0 - smoothstep(0.08, 0.3, aa));   // nucleus visible only when resolved
    float grain = 0.8 + 0.4 * vnoise(q * 6.0) * vnoise(q * 2.3 + 4.0); // clumped Nissl bodies
    float rim = smoothstep(0.55, 1.0, length(q * vec2(1.0, 0.8)));   // cytoplasm darker at the edge
    col = mix(col, NISSL * shade * mix(1.0, grain * (0.92 + 0.16 * rim), k), body * 0.95);
    col = mix(col, mix(NUCPALE, NISSL * shade, 0.15), nucl * body * k);
    col = mix(col, NISSL * 0.45, nucleolus * body * k);
    return col;
  }

  vec3 glia(vec3 col, vec2 p, float prob, float px) {
    const float G = 22.0;
    vec2 b0 = floor(p / G);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 b = b0 + vec2(i, j);
      vec4 h = h4(b + 91.7);
      if (h.x > prob) continue;
      vec2 c = (b + 0.15 + 0.7 * h.yz) * G;
      float r = 2.2 + 1.3 * h.w;
      float e = length((p - c) / r);
      float a = 1.0 - smoothstep(1.0 - px / r, 1.0 + px / r, e);
      col = mix(col, GLIA * (0.85 + 0.3 * h.w), a * 0.95);
    }
    return col;
  }

  // capillaries and small vessels cut across: empty lumens with an endothelial nucleus on the rim
  vec3 vessels(vec3 col, vec2 p, float prob, float px) {
    const float G = 120.0;
    vec2 b0 = floor(p / G);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 b = b0 + vec2(i, j);
      vec4 h = h4(b + 5.3);
      if (h.x > prob) continue;
      vec2 c = (b + 0.2 + 0.6 * h.yz) * G;
      float r = 3.0 + 4.0 * h.w;
      float ang = h1(b + 2.0) * 6.2832, el = 1.0 + 2.5 * h1(b + 7.0);
      vec2 v = p - c; v = vec2(cos(ang) * v.x + sin(ang) * v.y, -sin(ang) * v.x + cos(ang) * v.y); v.x /= el;
      float e = length(v) / r, aa = px / r;
      if (e > 1.6) continue;
      float lumen = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, e);
      float wall = smoothstep(0.82, 1.0, e) * (1.0 - smoothstep(1.0, 1.3, e));
      col = mix(col, vec3(0.985, 0.975, 0.99), lumen);
      col = mix(col, NISSL * 1.4, wall * 0.35);
      float en = 1.0 - smoothstep(1.0 - aa * 3.0, 1.0 + aa * 3.0, length((v - vec2(0.0, r * 0.98)) / vec2(r * 0.5, r * 0.22)));
      col = mix(col, GLIA, en * 0.9);
    }
    return col;
  }

  // Cells of the cortex. f: depth as a part (0 to 1) of the thickness th (µm) that the cortex has here;
  // u: position along the pia (µm), and gu how fast it changes at this depth (1 where the cortex is flat,
  // more inside a crown, less under a fundus): the cells keep their shape everywhere.
  // The cells lie in rows at fixed parts of the depth, so that they and the layers go together where the
  // thickness changes. Between th/2 and th more rows come in one by one, so the rows stay ~15 µm apart.
  // islands of cells in layer II of the entorhinal cortex (0: the pale gaps between them)
  float islands(float u) { return smoothstep(0.36, 0.56, vnoise(vec2(u / 190.0, 3.7))); }

  vec3 cortexCells(vec3 col, int p, float u, float gu, float f, float th, float px) {
    const float CW = 40.0, RH = 15.0;   // minicolumn spacing (human: 35-60 µm, Buxhoeveden and Casanova 2002) and row height (µm)
    float nr = thick[p] * 1000.0 / RH, s = th / (thick[p] * 1000.0);
    float fine = exp2(clamp(floor(log2(s)), -2.0, 2.0) + 1.0), extra = s * 2.0 / fine - 1.0;
    vec2 b0 = floor(vec2(u / CW, f * nr * fine));
    for (int i = -1; i <= 1; i++) for (int j = -2; j <= 5; j++) {
      vec2 b = b0 + vec2(i, j);
      float row = b.y / fine;
      vec2 id = vec2(b.x, row * 8.0);
      vec4 h = h4(id + float(p) * 17.0);
      if (mod(b.y, 2.0) > 0.5 && fract(h.w * 13.7) > extra) continue;
      float fc = (row + 0.6 * (h.y - 0.5)) / nr;
      if (fc * th < 4.0 || fc > 1.0) continue;
      int li = layerOf(p, fc);
      vec4 A = layA[li];
      float uc = (b.x + 0.5 + (h.z - 0.5) * 0.35) * CW;   // cells line up in radial columns
      float occ = A.y * (layB[li].x > 0.5 ? 1.5 * islands(uc) : 1.0) * clamp(1.0 / gu, 0.33, 1.6);   // as many cells per mm² where the columns crowd or spread
      if (h.x > occ) continue;
      vec4 g = h4(id * 1.7 + 3.1 + float(p));
      float r = A.z * (0.75 + 0.5 * g.x) * 0.5;
      vec2 q = vec2((u - uc) / gu, (fc - f) * th) / r;
      if (dot(q, q) > 13.0) continue;
      col = drawCell(col, q, px / r, g.w < A.w ? 1.0 : 0.0, 0.85 + 0.35 * h.w, r < 4.5 ? 1.0 : 0.0);
    }
    return col;
  }

  // Betz cells: about one in ten of the pyramidal cells of layer Vb
  vec3 giantCells(vec3 col, float u, float gu, float f, float th, float px) {
    const float GW = 110.0, F0 = ${GIANT.f0.toFixed(4)}, F1 = ${GIANT.f1.toFixed(4)}, NR = 3.0;
    if (f < F0 - 0.08 || f > F1 + 0.03) return col;
    vec2 b0 = floor(vec2(u / GW, (f - F0) / (F1 - F0) * NR));
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 b = b0 + vec2(i, j);
      if (b.y < 0.0 || b.y > NR - 0.5) continue;
      vec4 h = h4(b + 57.3);
      if (h.x > 0.42) continue;
      float r = 27.5 * (0.8 + 0.4 * h1(b * 1.9 + 11.0));
      vec2 q = vec2((u - (b.x + 0.3 + 0.4 * h.y) * GW) / gu, (F0 + (b.y + 0.3 + 0.4 * h.z) / NR * (F1 - F0) - f) * th) / r;
      if (dot(q, q) > 13.0) continue;
      col = drawCell(col, q, px / r, 1.0, 0.85 + 0.35 * h.w, 0.0);
    }
    return col;
  }

  // The grid of the scattered cells is turned (32 degrees) from the axes of the cut, which are often those of
  // the screen: its rows would show as lines where a cell is about as large as a pixel.
  const mat2 TURN = mat2(0.848, 0.530, -0.530, 0.848);   // v * TURN turns v back

  vec3 nucleusCells(vec3 col, vec4 P, vec2 p, float px, float occ) {
    float G = clamp(P.y * 1.5, 9.0, 30.0);
    vec2 b0 = floor(TURN * p / G);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 b = b0 + vec2(i, j);
      vec4 h = h4(b + 41.0);
      if (h.x > occ) continue;
      vec4 g = h4(b * 1.3 + 8.0);
      float diam = P.y * (0.75 + 0.5 * g.x), r = diam * 0.5;
      vec2 c = (b + 0.15 + 0.7 * h.yz) * TURN * G;
      vec2 q = (p - c) / r;
      if (dot(q, q) > 13.0) continue;
      col = drawCell(col, q, px / r, g.w < P.z ? 1.0 : 0.0, 0.85 + 0.35 * h.w, diam < 9.0 ? 1.0 : 0.0);
      if (g.w < -P.z) {   // neuromelanin: brown granules that fill one side of the cell
        float m = (1.0 - smoothstep(0.5, 0.72, length(q - vec2(0.3, -0.22)))) * mix(0.8, 0.35 + 0.9 * vnoise(q * 9.0), 1.0 - smoothstep(0.05, 0.2, px / r));
        col = mix(col, vec3(0.30, 0.17, 0.09), m);
      }
    }
    return col;
  }

  // fascicles of myelinated fibres through a nucleus: 0 in the grey matter, 1 inside them; w: see NUC
  float bundleAt(vec2 p, float w) { return w > 0.0 ? smoothstep(-0.06, 0.06, vnoise(p / 240.0) - 0.76 + 0.5 * w) : 0.0; }

  // The giant cholinergic interneurons of the striatum: few, two or three times as wide as the medium spiny
  // neurons, with a triangular, polygonal, oval or spindle-shaped body turned any way. They lie in the grey
  // matter between the fascicles (${LARGE.grey} of the area), where they are as many more, for the density of LARGE.
  vec3 striatalGiants(vec3 col, vec2 p, float w, float px) {
    const float G = 150.0;
    vec2 b0 = floor(TURN * p / G);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 b = b0 + vec2(i, j);
      vec4 h = h4(b + 71.0);
      if (h.x > ${(LARGE.n * 0.15 * 0.15 / LARGE.grey).toFixed(4)}) continue;
      vec4 g = h4(b * 1.6 + 5.0);
      vec2 ctr = (b + 0.15 + 0.7 * h.yz) * TURN * G, v = p - ctr;
      float r = ${(LARGE.d / 2).toFixed(1)} * (0.8 + 0.4 * g.x), a = 6.2832 * g.y, s = sin(a), c = cos(a);
      vec2 q = vec2(c * v.x + s * v.y, c * v.y - s * v.x) / (r * vec2(1.0 - 0.3 * g.z, 1.0 + 0.3 * g.z));
      if (dot(q, q) > 13.0 || bundleAt(ctr, w) > 0.5) continue;
      col = drawCell(col, q, px / r, g.w < 0.5 ? 1.0 : 0.0, 0.85 + 0.3 * h.w, 0.0);
    }
    return col;
  }

  // What the cut has at a point: its colour from afar (base) and, closer, the ground (bed), how many
  // vessels and glial cells lie on it, and its scattered cells (occ: part of the grid that holds one;
  // cells: see nuc). wD: how much of the detail is seen. Everything is drawn from this in one place, in
  // main: the graphics compilers copy a function to each place that calls it, and with a drawing of its
  // own in every tissue this program took twice as long to compile.
  struct Tissue { vec3 base, bed; float wD, vess, glia, occ; vec4 cells; };

  void toWhite(inout Tissue t, float w, vec2 p, float px) {   // w: 0 to 1, part of white matter
    t.base = mix(t.base, WHITE, w);
    t.bed = mix(t.bed, WHITE * (0.985 + 0.03 * vnoise(p / vec2(30.0, 6.0))), w);
    t.wD = mix(t.wD, smoothstep(0.3, 1.0, 2.5 / px), w);
    t.vess = mix(t.vess, 0.07, w);
    t.glia = mix(t.glia, 0.3, w);
    if (w > 0.5) t.occ = 0.0;
  }

  // glia: in the human temporal cortex there are twice as many glial cells as neurons (H01). Being
  // small, they are cut less often by a section, where the ratio is ~1.6 to 1.
  const float GLIA_P = 0.7;

  void cortexTissue(inout Tissue t, int p, float u, float gu, float cols, float f, float th, float px) {
    int li = layerOf(p, f);
    vec4 A = layA[li], B = layB[li];
    float d = f * th, cov = A.y * 0.785 * A.z * A.z / (40.0 * 15.0);
    if (B.x > 0.5) cov *= 1.5 * islands(u);
    t.base = mix(GM, NISSL, clamp(0.2 + cov * 1.25, 0.0, 0.8));
    if (B.z > 0.5) t.base = mix(t.base, WHITE, 0.3);       // stria of Gennari: myelin, few cells
    // The cells are drawn only while their rows (15 µm) are more than a pixel apart: further out they
    // would beat against the pixels (moiré). There, a soft radial texture stands for the columns.
    t.base *= 1.0 + 0.12 * (vnoise(vec2(u / 45.0, d / 170.0)) - 0.5) * cols * smoothstep(2.4, 5.0, 45.0 / (gu * px));
    t.wD = smoothstep(0.65, 1.5, min(0.5 * A.z, 8.0) / px);
    t.glia = GLIA_P;
  }

  void nucleusTissue(inout Tissue t, vec4 P, vec2 p, float px) {
    float bundle = bundleAt(p, P.w);
    t.cells = P;
    t.occ = P.x * (1.0 - 0.85 * bundle);
    float cov = t.occ * 0.785 * P.y * P.y / (1.5 * P.y * 1.5 * P.y);
    t.base = mix(mix(GM, NISSL, clamp(0.1 + cov * 0.9, 0.0, 0.8)), WHITE, bundle * 0.8);
    t.bed = mix(t.bed, WHITE, bundle * 0.8);
    t.wD = smoothstep(0.3, 1.0, 0.5 * P.y / px);
  }

  // Cells scattered in the layers, not in columns, upright on them. d: depth (µm); dir: toward the
  // surface; up: where the apical dendrites point (toward the pia in the cortex, away from the
  // ventricle in the hippocampus). sf: how many times thinner the layers are, and how dense the cells.
  vec3 scatteredCells(vec3 col, int p, vec2 q, float d, float th, vec2 dir, vec2 up, vec2 sf, float px) {
    const float G = 30.0;
    vec2 b0 = floor(TURN * q / G);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 b = b0 + vec2(i, j);
      vec4 h = h4(b + 23.0);
      vec2 c = (b + 0.15 + 0.7 * h.yz) * TURN * G, v = q - c;
      float dc = (d + dot(v, dir)) * sf.x;                   // depth of the cell's centre
      if (dc < 0.0 || dc > th) continue;
      int li = layerOf(p, dc / th);
      vec4 A = layA[li];
      if (h.x > A.y * sf.y || layB[li].w > 0.5) continue;
      vec4 g = h4(b * 1.7 + 6.1);
      float r = A.z * (0.75 + 0.5 * g.x) * 0.5;
      vec2 k = vec2(v.x * up.y - v.y * up.x, dot(v, up)) / r;
      if (dot(k, k) > 13.0) continue;
      col = drawCell(col, k, px / r, g.w < A.w ? 1.0 : 0.0, 0.85 + 0.35 * h.w, 0.0);
    }
    return col;
  }

  // Subfield of the hippocampus (see HIPPO above) from the place around its long axis: how much thinner
  // its layers are than those of CA1, and how dense its cells. CA2 is narrow and packed, CA3 narrower than
  // CA1, the subiculum broad and pale. The change from one to the next is gradual.
  vec2 hippoSub() {
    vec3 P = uCutO + vP.x * uCutX + vP.y * uCutY;
    float side = P.x < uFolC.x ? -1.0 : 1.0;
    vec4 rg = side < 0.0 ? uHip[0] : uHip[3], cx = side < 0.0 ? uHip[1] : uHip[4], cz = side < 0.0 ? uHip[2] : uHip[5];
    float s = clamp((P.y - rg.x) / rg.y, -1.0, 1.0);
    vec4 pw = vec4(1.0, s, s * s, s * s * s);
    float a = degrees(atan(P.z - dot(cz, pw), (P.x - dot(cx, pw)) * side + 1e-5));
    const vec2 CA1 = vec2(1.0, 1.0), CA2 = vec2(2.0, 1.15), CA3 = vec2(1.6, 0.85), DG = vec2(2.6, 0.45), SUB = vec2(0.85, 0.6);
    vec2 v = mix(CA1, CA2, smoothstep(44.0, 56.0, a));
    v = mix(v, CA3, smoothstep(64.0, 76.0, a));
    v = mix(v, DG, smoothstep(117.0, 133.0, a));
    v = mix(SUB, v, smoothstep(-103.0, -87.0, a));
    return mix(DG, v, smoothstep(-158.0, -142.0, a));
  }

  // Hippocampus: the layers of CA1 (or of the other subfields, by the same plan) from the surface of the
  // ventricle (alveus) inward and, past the hippocampal fissure, a schematic dentate gyrus (molecular
  // layer, granule cells, hilus). d: depth (µm); sf: see hippoSub. True in the layers of CA1 to CA3.
  bool hippoTissue(inout Tissue t, vec2 p, float d, vec2 sf, float px) {
    const int H = ${LAYER_KEYS.indexOf('hippocampus')};
    float th = thick[H] * 1000.0, e = d - th / sf.x, aa = max(px, 2.0);
    t.glia = 0.4;
    if (e < 0.0) {
      int li = layerOf(H, d * sf.x / th);
      vec4 A = layA[li];
      if (layB[li].w > 0.5) { toWhite(t, 1.0, p, px); return false; }
      t.base = mix(GM, NISSL, clamp(0.12 + A.y * sf.y * 0.785 * A.z * A.z / 900.0 * 1.9, 0.0, 0.8));
      t.wD = smoothstep(0.3, 1.0, 0.5 * A.z / px);
      return true;
    }
    float gcl = smoothstep(340.0 - aa, 340.0 + aa, e) * (1.0 - smoothstep(440.0 - aa, 440.0 + aa, e));
    float fissure = 1.0 - smoothstep(20.0, 20.0 + aa, e);
    t.base = mix(mix(GM, NISSL, mix(0.1, 0.72, gcl)), WHITE, fissure * 0.6);
    t.bed = mix(t.bed, WHITE, fissure * 0.6);
    t.wD = smoothstep(0.3, 1.0, 5.0 / px);
    t.cells = gcl > 0.5 ? vec4(0.92, 10.0, 0.0, 0.0) : vec4(0.12, 20.0, 0.0, 0.0);
    t.occ = gcl > 0.5 || e > 440.0 ? t.cells.x : 0.0;
    return false;
  }

  // One row of Purkinje cells between the molecular and the granular layers. In every square of a
  // grid, the point of the row nearest to its centre (if near enough) gets a cell.
  vec3 purkinjeCells(vec3 col, vec2 p, float d, vec2 dir, float px) {
    const float G = 80.0, ROW = ${((CB[0] + CB[1]) / 2).toFixed(1)};
    float g2 = dot(dir, dir);
    if (g2 < 0.05 || abs(d - ROW) > 70.0) return col;
    vec2 b0 = floor(p / G), up = dir / sqrt(g2);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 b = b0 + vec2(i, j), c0 = (b + 0.5) * G;
      vec4 h = h4(b + 77.0);
      vec2 go = dir * (d + dot(p - c0, dir) - ROW) / g2;
      if (h.x > 0.92 || length(go) > 0.45 * G) continue;
      vec2 v = p - c0 - go - vec2(up.y, -up.x) * (h.y - 0.5) * 12.0;
      float r = 14.0 * (0.85 + 0.3 * h.z);
      vec2 k = vec2(v.x * up.y - v.y * up.x, dot(v, up)) / r;
      if (dot(k, k) > 13.0) continue;
      col = drawCell(col, k, px / r, 1.0, 0.9 + 0.3 * h.w, 0.0);
    }
    return col;
  }

  // Cerebellar cortex: molecular layer (few cells), Purkinje cells, granular layer (packed tiny
  // cells, with the pale glomeruli between them) and the white core of the folium. d: depth (µm).
  void cerebTissue(inout Tissue t, vec2 p, float d, float px) {
    const float T1 = ${CB[0].toFixed(1)}, T2 = ${CB[1].toFixed(1)}, T3 = ${CB[2].toFixed(1)};
    float aa = max(px, 3.0) * 0.6;
    float gr = smoothstep(T2 - aa, T2 + aa, d), pk = smoothstep(T1 - aa, T1 + aa, d) * (1.0 - gr);
    t.base = mix(mix(GM, NISSL, 0.06), mix(GM, NISSL, 0.7), gr);
    t.base = mix(t.base, mix(GM, NISSL, 0.4), pk * (1.0 - smoothstep(0.3, 1.0, 13.0 / px)));
    t.wD = smoothstep(0.3, 1.0, 3.0 / px);
    t.cells = d < T2 ? vec4(0.05, 9.0, 0.0, 0.0) : vec4(0.92, 6.0, 0.0, 0.0);
    t.occ = d < T2 ? 0.05 : 0.92 * (1.0 - 0.85 * smoothstep(0.52, 0.7, vnoise(p / 11.0)));   // pale glomeruli
    t.glia = d < T2 ? 0.12 : 0.0;
    toWhite(t, smoothstep(T3 - aa, T3 + aa, d), p, px);
  }

  void main() {
    float px = max(length(dFdx(vP)), length(dFdy(vP)));      // mm per pixel
    float edge = 1.0 - smoothstep(0.9, 1.0, max(abs(vP.x), abs(vP.y)) / uR);
    vec2 g = (vP + uR) / (2.0 * uR) * uGrid;
    int G = int(uGrid + 0.5);
    vec4 cell = texelFetch(cellTex, clamp(ivec2(floor(g)), ivec2(0), ivec2(G - 1)), 0);
    int start = int(cell.x + 0.5), cnt = int(cell.y + 0.5);

    vec2 pdir = vec2(0.0, 1.0);                             // toward the pia
    float pd = 1e9, pprof = 0.0, wd = 1e9, wtilt = 1.0;   // nearest pia and nearest white matter surface
    // position along the pia, blended over the nearby pial segments (soft minimum of the
    // distance, each segment extrapolated along its line): continuous even in the wedges behind
    // the small corners of the contour, where the nearest point alone would stay fixed
    float am = 1e9, aw = 0.0, awu = 0.0, awt = 0.0;      // awt: angle between the pia and the cut, blended the same way
    const float ASIG = 0.12;
    int sid[8]; int sprof[8]; float sdist[8]; float ssign[8]; vec2 sdir[8]; int ns = 0;
    float hullD = 1e9, cwmD = 1e9; vec2 hullV = vec2(0.0, 1.0);   // pia of the cerebellum (without the folds) and its white matter
    float eps = 3e-7 * uR;                                  // the precision of a distance: at a corner of the contour, two segments are equally near
    float pEnd = 0.0;                           // the nearest point is an open end of the contour (medial wall)
    // how many times the pia and the white matter surface go round this point (0: outside): as at the
    // centre of the cell, changed by each contour that lies between the two
    vec2 wn = vec2(mod(cell.z, 16.0), floor(cell.z / 16.0)) - 4.0, mid = (floor(g) + 0.5) / uGrid * 2.0 * uR - uR, pc = mid - vP;
    for (int k = 0; k < 1024; k++) {
      if (k >= cnt) break;
      int si = int(texelFetch(listTex, at(start + k), 0).r + 0.5);
      vec4 s = texelFetch(segTex, at(2 * si), 0);
      vec4 meta = texelFetch(segTex, at(2 * si + 1), 0);
      vec2 a = s.xy, ab = s.zw - s.xy;
      if (meta.z < 0.5 || meta.z > 1.5) {
        vec2 b = s.zw;
        float s0 = ab.x * (vP.y - a.y) - ab.y * (vP.x - a.x), s1 = ab.x * (mid.y - a.y) - ab.y * (mid.x - a.x);
        if (s0 > 0.0 != s1 > 0.0 && pc.x * (a.y - vP.y) - pc.y * (a.x - vP.x) > 0.0 != pc.x * (b.y - vP.y) - pc.y * (b.x - vP.x) > 0.0) {
          float way = s0 > 0.0 ? 1.0 : -1.0;                // the inside is to the left of the contour
          if (meta.z < 0.5 || (meta.z > 2.5 && meta.z < 3.5)) wn.x += way; else wn.y += way;
        }
        if (meta.z > 2.5) continue;                         // a line that only closes the contour
      }
      float t = clamp(dot(vP - a, ab) / max(dot(ab, ab), 1e-14), 0.0, 1.0);
      vec2 dv = vP - (a + ab * t);
      float d = length(dv);
      float la = length(ab), sg = dot(dv, vec2(ab.y, -ab.x)) / max(la, 1e-7);   // > 0 outside
      float oe = floor(meta.y / 10.0), en = (t <= 0.0 && mod(oe, 2.0) > 0.5) || (t >= 1.0 && oe > 1.5) ? 1.0 : 0.0;
      if (meta.z < 0.5) {
        if (d < pd) { pd = d; pdir = -dv / max(d, 1e-6); pprof = mod(meta.y, 10.0); pEnd = en; }
        float ua = meta.x + dot(vP - a, ab) / max(la, 1e-7);
        if (d < am) { float sc = exp((d - am) / ASIG); aw *= sc; awu *= sc; awt *= sc; am = d; }
        float wa = exp((am - d) / ASIG); aw += wa; awu += wa * ua; awt += wa * meta.w;
      } else if (meta.z > 1.5) {
        if (d < wd) { wd = d; wtilt = meta.w; }
      } else {
        int id = int(meta.w + 0.5), slot = -1;
        if (meta.y > 1.5) cwmD = min(cwmD, d);
        else if (meta.y > 0.5 && d < hullD) { hullD = d; hullV = -dv / max(d, 1e-6); }
        for (int q = 0; q < 8; q++) if (q < ns && sid[q] == id) slot = q;
        if (slot < 0 && ns < 8) { slot = ns; sid[ns] = id; sprof[ns] = int(meta.x + 0.5); sdist[ns] = 1e9; ssign[ns] = 1.0; ns++; }
        if (slot >= 0 && (d < sdist[slot] - eps || (abs(d - sdist[slot]) <= eps && abs(sg) > abs(ssign[slot])))) { sdist[slot] = d; ssign[slot] = sg; sdir[slot] = -dv / max(d, 1e-6); }
      }
    }
    bool hasP = pd < 1e8 && pEnd < 0.5, hasW = wd < 1e8;
    bool inP = wn.x > 0.5, inW = wn.y > 0.5;
    int sub = -1, np = 0; float subD = 1e9; vec2 subV = vec2(0.0, 1.0);   // subV: toward the surface of the structure
    float outD = 0.0;                                       // distance to the edge of all the structures at this point
    // of the structures that hold this point, the nearest contour; but the nuclei of the brainstem (uNest: the
    // first of them) lie inside other structures and go before these, also where they share an edge
    for (int q = 0; q < 8; q++) if (q < ns && ssign[q] < 0.0) {
      outD = max(outD, sdist[q]);
      if (sub < 0 || (sid[q] >= uNest && sub < uNest) || (sid[q] >= uNest == sub >= uNest && sdist[q] < subD)) { sub = sid[q]; np = sprof[q]; subD = sdist[q]; subV = sdir[q]; }
    }
    if (cell.w > -0.5) {                                    // a structure that holds the whole cell
      int own = int(cell.w + 0.5) % 1000;
      outD = 1e9;
      if (sub < 0 || (own >= uNest && sub < uNest)) { sub = own; np = int(cell.w + 0.5) / 1000; subD = 1e9; }
    }
    float u = (uArc0 - (aw > 0.0 ? awu / aw : 0.0)) * 1000.0;   // along the pia: radial columns everywhere
    float gu = clamp(length(vec2(dFdx(u), dFdy(u))) / (px * 1000.0), 0.35, 3.0);

    float pxUm = px * 1000.0;
    vec2 pUm = vP * 1000.0;
    float alpha = 1.0;
    Tissue t = Tissue(GM, GM * (0.96 + 0.07 * vnoise(pUm / 5.0)), 0.0, 0.18, 0.5, 0.0, vec4(1.0));
    // the layered tissues: depth and thickness (µm), direction of the surface
    const int CORTEX = 1, HIPPO = 2, CEREB = 3;
    int kind = 0, cp = 0;
    float cols = 1.0;                                       // cortex: cells in columns (1) or scattered (0)
    float d = 0.0, th = 1.0, f = 0.0, cleft = 1.0;
    vec2 dir = vec2(0.0, 1.0), sf = vec2(1.0);
    if (sub >= 0) {
      // ventricle: cerebrospinal fluid, nothing to stain. (Slivers of it thinner than two pixels, along the
      // structures that it touches, would show as a dotted line: they are filled.)
      if (np == 6) { alpha = 1.0 - clamp(subD / px - 1.0, 0.0, 1.0); if (!inP || alpha <= 0.0) discard; }
      if (!inP) alpha = clamp(outD / px + 0.5, 0.0, 1.0);
      if (np == 3) {
        float fold;
        kind = CEREB;
        d = folDepth(uCutO, uCutX, uCutY, uCutM, vP, hullD, hullV, cwmD, dir, fold);
        if (fold > 0.5) cleft = clamp((d - 0.02) / px + 0.5, 0.0, 1.0);   // the sulci between the folia: thin clefts, clear as the glass of the slide
        d *= 1000.0;
        cerebTissue(t, pUm, d, pxUm);
      } else if (np == 4) {
        d = subD * 1000.0; dir = subV; sf = hippoSub();
        if (hippoTissue(t, pUm, d, sf, pxUm)) kind = HIPPO;
      } else if (nuc[np].x > 0.0) nucleusTissue(t, nuc[np], pUm, pxUm);
      else toWhite(t, 1.0, pUm, pxUm);
    } else if (inP) {
      // f: part of the way from the pia to the white matter; th: thickness here, in the plane of the cut
      // (mm); toW: distance to the white matter, negative inside it
      cp = int(pprof + 0.5);
      float tn = thick[cp], toW, np1 = hasP ? 1.0 - smoothstep(3.8, 5.4, pd) : 0.0;   // np1: is the pia near?
      if (uWhite > 0.5) {
        // Both surfaces near: the depth is the part of the way between them. Where the cut runs along the
        // cortex only one of them is, or none: then the depth comes from the distance to it and from the
        // angle between it and the cut.
        float ap = clamp(aw > 0.0 ? 0.8 * awt / aw : 1.0, 0.15, 1.0), ac = clamp(0.8 * wtilt, 0.15, 1.0);
        float np = np1, nw = hasW ? 1.0 - smoothstep(3.8, 5.4, wd) : 0.0;
        f = np * nw * pd / max(pd + wd, 1e-6) + np * (1.0 - nw) * min(0.97, pd * ap / tn) + nw * (1.0 - np) * max(0.05, 1.0 - wd * ac / tn) + (1.0 - np) * (1.0 - nw) * 0.7;
        th = np * nw * (pd + wd) + np * (1.0 - nw) * tn / ap + nw * (1.0 - np) * tn / ac + (1.0 - np) * (1.0 - nw) * tn / 0.5;
        th = clamp(th, 0.5, 20.0);
        toW = hasW ? wd : 1.0;
        // past the end of the pia, at the medial wall, there is no cortex
        if (inW || (pd < 1e8 && !hasP)) { f = 1.0; toW = hasW ? -wd : -1.0; }
      } else { th = tn; f = hasP ? pd / tn : 1.0; toW = hasP ? tn - pd : -1.0; }
      float wm = 1.0 - smoothstep(-max(0.04, px), max(0.04, px), toW);
      if (wm < 1.0) { kind = CORTEX; cols = np1 * smoothstep(0.42, 0.6, gu); f = min(f, 1.0); th *= 1000.0; d = f * th; cortexTissue(t, cp, u, gu, cols, f, th, pxUm); }
      toWhite(t, wm, pUm, pxUm);
      if (hasP) alpha = clamp(pd / px + 0.5, 0.0, 1.0);
    } else {
      alpha = hasP ? clamp(0.5 - pd / px, 0.0, 1.0) : 0.0;
      if (alpha <= 0.0) discard;
    }

    vec3 col = t.base;
    if (t.wD > 0.0) {
      vec3 c = glia(vessels(t.bed, pUm, t.vess, pxUm), pUm + 13.0, t.glia, pxUm);
      if (t.occ > 0.0) c = nucleusCells(c, t.cells, pUm, pxUm, t.occ);
      if (sub >= 0 && np == ${NUC_KEYS.indexOf('striatum')}) c = striatalGiants(c, pUm, t.cells.w, pxUm);
      if (kind == CORTEX) {
        // in columns; far under the bottom of a sulcus, where one point of the pia is the nearest for a
        // wide area, there is no position along the pia to line them up: scattered there (below)
        if (cols > 0.0) c = mix(c, cortexCells(c, cp, u, gu, f, th, pxUm), cols);
        if (cols > 0.5 && cp == ${GIANT.p}) c = giantCells(c, u, gu, f, th, pxUm);
      }
      if (kind == HIPPO || cols < 1.0) {
        bool hip = kind == HIPPO;
        vec3 s = scatteredCells(c, hip ? ${LAYER_KEYS.indexOf('hippocampus')} : cp, pUm, d, hip ? thick[${LAYER_KEYS.indexOf('hippocampus')}] * 1000.0 : th, hip ? dir : pdir, hip ? -dir : pdir, hip ? sf : vec2(1.0, 1.4), pxUm);
        c = hip ? s : mix(s, c, cols);
      }
      if (kind == CORTEX || kind == CEREB) c = mix(c, NISSL * 1.3, 0.45 * (1.0 - smoothstep(0.0, 3.0 + pxUm, d)));   // pia mater
      col = mix(col, c, t.wD);
    }
    if (kind == CEREB) {
      float wP = smoothstep(0.3, 1.0, 13.0 / pxUm);
      if (wP > 0.0) col = mix(col, purkinjeCells(col, pUm, d, dir, pxUm), wP);
    }
    col = mix(WHITE, col, cleft);
    alpha *= edge * uAlpha;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(pow(col, vec3(2.2)), alpha);
    #include <colorspace_fragment>
  }`;

function dataTex(data, w, h, format) {
  const t = new THREE.DataTexture(data, w, h, format, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export class Section {
  constructor(brain) {
    this.brain = brain;
    this.prepareMeshes();
    const tables = layerTables();
    const nest = this.meshes.findIndex((m) => m.info.nested);   // (they are the last ones of the list)
    this.uniforms = {
      segTex: { value: null }, listTex: { value: null }, cellTex: { value: null },
      uR: { value: 10 }, uGrid: { value: GRID }, uArc0: { value: 0 },
      uAlpha: { value: 1 },
      layA: { value: tables.A }, layB: { value: tables.B }, thick: { value: tables.thick }, layN: { value: tables.count },
      nuc: { value: NUC }, uWhite: { value: 0 }, uNest: { value: nest < 0 ? 1e9 : nest },
      uCutO: { value: new V3() }, uCutX: { value: new V3(1, 0, 0) }, uCutY: { value: new V3(0, 1, 0) }, uCutM: { value: new V3(0, 0, 1) },
      uHip: { value: ['L', 'R'].flatMap((h) => {
        const m = this.meshes.find(x => x.kind === 1 && NUC_KEYS[x.prof] === 'hippocampus' && x.info.hemi === h);
        if (!m) return [0, 0, 0].map(() => new THREE.Vector4(0, 1, 0, 0));
        m.axis = longAxisOf(m.mesh.geometry.attributes.position.array);
        return [m.axis.range, m.axis.x, m.axis.z].map(v => new THREE.Vector4(...v));
      }) },
      uFolC: FOLIA.center, uFolN: FOLIA.perRad, uFolF: FOLIA.front,
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader, fragmentShader,
      side: THREE.DoubleSide, transparent: true, depthWrite: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    brain.scene.add(this.mesh);
    this.applied = null;
    this.uvO = null; this.uvX = null;
    this.pending = null; this.inFlight = null; this.reqId = 0;
    this.onApplied = null;
    this.onChange = null;   // a new slice or column origin changes the look of the face: redraw
    this.worker = new Worker(new URL('./section-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => this.onResult(e.data);
    // a failed slice must not block the next ones: forget it and go on with the newest request
    this.worker.onerror = (e) => { console.error('section worker', e.message); this.inFlight = null; this.pump(); };
    const ms = this.meshes;
    this.worker.postMessage({
      type: 'init', chunks: this.chunks,
      white: brain.white && { ...brain.white, m: Array.from(this.meshes[0].mesh.matrixWorld.elements) },
      meshes: { pos: ms.map(m => m.pos), idx: ms.map(m => Uint32Array.from(m.idx)), sign: ms.map(m => m.sign), kind: ms.map(m => m.kind), prof: ms.map(m => m.prof), tis: ms.map(m => m.tis), cbl: ms.map(m => m.cbl), nested: ms.map(m => !!m.info.nested) },
    }, ms.map(m => m.pos.buffer));
    for (const m of ms) m.pos = null;   // now owned by the worker
  }

  // World-space vertices, outward orientation and culling chunks of every brain mesh.
  prepareMeshes() {
    const v = new V3();
    this.meshes = this.brain.meshes.map((mesh) => {
      const info = mesh.userData.info;
      const src = mesh.geometry.attributes.position;
      const pos = new Float32Array(src.count * 3);
      mesh.updateMatrixWorld(true);
      for (let i = 0; i < src.count; i++) {
        v.fromBufferAttribute(src, i).applyMatrix4(mesh.matrixWorld);
        pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      }
      const kind = info.kind === 'cortex' ? 0 : 1;
      const prof = kind === 0 ? Math.max(0, CORTEX_KEYS.indexOf(info.micro))
        : info.isVentricle ? 6 : Math.max(0, NUC_KEYS.indexOf(info.micro));
      const cbl = info.key === 'Cerebellum-Cortex' ? 1 : info.key === 'Cerebellum-White-Matter' ? 2 : 0;
      const idx = mesh.geometry.index.array, own = mesh.userData.tissue;
      // tissue of each triangle: that of most of its corners
      const tis = kind === 0 ? Uint8Array.from({ length: idx.length / 3 }, (_, t) => (own[idx[t * 3 + 1]] === own[idx[t * 3 + 2]] ? own[idx[t * 3 + 1]] : own[idx[t * 3]])) : null;
      return { mesh, info, pos, idx, kind, prof, tis, cbl, sign: 1 };
    });
    // Orientation: make face normals point out of the tissue. Pial parcels share the winding of
    // their hemisphere, so the sign is decided per hemisphere.
    const orient = (list) => {
      const c = new V3(); let n = 0;
      for (const m of list) for (let i = 0; i < m.pos.length; i += 21) { c.x += m.pos[i]; c.y += m.pos[i + 1]; c.z += m.pos[i + 2]; n++; }
      c.multiplyScalar(1 / Math.max(1, n));
      let s = 0;
      const a = new V3(), b = new V3(), cc = new V3(), e1 = new V3(), e2 = new V3();
      for (const m of list) {
        for (let t = 0; t < m.idx.length; t += 15) {
          a.fromArray(m.pos, m.idx[t] * 3); b.fromArray(m.pos, m.idx[t + 1] * 3); cc.fromArray(m.pos, m.idx[t + 2] * 3);
          e1.subVectors(b, a); e2.subVectors(cc, a); e1.cross(e2);
          s += e1.dot(a.sub(c));
        }
      }
      for (const m of list) m.sign = s >= 0 ? 1 : -1;
    };
    orient(this.meshes.filter(m => m.mesh.name.startsWith('ctx.lh')));
    orient(this.meshes.filter(m => m.mesh.name.startsWith('ctx.rh')));
    for (const m of this.meshes) if (m.kind === 1) orient([m]);

    // culling chunks
    const cx = [], cy = [], cz = [], cr = [], cm = [], c0 = [], c1 = [];
    this.meshes.forEach((m, mi) => {
      const nt = m.idx.length / 3;
      for (let t0 = 0; t0 < nt; t0 += CHUNK) {
        const t1 = Math.min(nt, t0 + CHUNK);
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (let k = t0 * 3; k < t1 * 3; k++) {
          const o = m.idx[k] * 3, x = m.pos[o], y = m.pos[o + 1], z = m.pos[o + 2];
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
        }
        cx.push((x0 + x1) / 2); cy.push((y0 + y1) / 2); cz.push((z0 + z1) / 2);
        cr.push(Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2); cm.push(mi); c0.push(t0); c1.push(t1);
      }
    });
    this.chunks = { cx: Float32Array.from(cx), cy: Float32Array.from(cy), cz: Float32Array.from(cz), cr: Float32Array.from(cr), cm: Int32Array.from(cm), c0: Int32Array.from(c0), c1: Int32Array.from(c1) };
  }

  /**
   * Ask for the cut of the brain with the plane through `point` with normal `m` (pointing to the
   * removed side, i.e. toward the viewer). e2 is the in-plane "up" axis, R the half-size of the
   * stained face. The slicing runs in a worker; the newest request wins and is applied when its
   * result arrives (onApplied is then called, so the brain's clip plane moves with the face).
   */
  update({ point, m, e2, R, visible, own = true }) {
    this.pending = { point: point.clone(), m: m.clone(), e2: e2.clone(), R, own, visible: visible.slice() };
    this.pump();
  }
  get busy() { return this.inFlight !== null || this.pending !== null; }

  /** Forget the cut: drop the queued request and ignore the one the worker is computing. */
  reset() {
    this.pending = null;
    if (this.inFlight) this.inFlight.id = -1;
    this.applied = null;
    this.js = null;
  }

  pump() {
    if (this.inFlight || !this.pending) return;
    const p = this.pending; this.pending = null;
    this.inFlight = { ...p, id: ++this.reqId };
    this.worker.postMessage({ type: 'slice', id: this.reqId, point: p.point.toArray(), m: p.m.toArray(), e2: p.e2.toArray(), R: p.R, visible: p.visible });
  }

  onResult(r) {
    const req = this.inFlight; this.inFlight = null;
    if (!req || req.id !== r.id) { this.pump(); return; }
    if (r.error) { console.error('section worker', r.error); this.pump(); return; }   // a failed slice must not block the next ones
    const { point, m, e2, R } = req;
    const e1 = new V3().fromArray(r.e1);
    const U = this.uniforms;
    U.segTex.value = this.fillTex(U.segTex.value, r.seg, TEXW, r.segRows, THREE.RGBAFormat);
    U.listTex.value = this.fillTex(U.listTex.value, r.listF, TEXW, r.listRows, THREE.RedFormat);
    U.cellTex.value = this.fillTex(U.cellTex.value, r.cell, r.N, r.N, THREE.RGBAFormat);
    U.uWhite.value = r.white ? 1 : 0;
    this.js = { segs: r.segs, role: r.role, tis: r.tis, tilt: r.tilt, ends: r.ends, close: r.close, white: r.white, arc: r.arc, cellStart: r.cell, list: r.list, R: r.R, N: r.N, cs: r.cs, ms: r.ms, thick3: r.thick3 };
    this.applied = { point, m, e1, e2, R, own: req.own };
    U.uR.value = R;
    // the plane in mesh coordinates, where the folia of the cerebellum are defined
    const ras = this.brain.ras, inv = ras.matrixWorld.clone().invert();
    ras.worldToLocal(U.uCutO.value.copy(point));
    U.uCutX.value.copy(e1).transformDirection(inv); U.uCutY.value.copy(e2).transformDirection(inv); U.uCutM.value.copy(m).transformDirection(inv);
    this.plane = { O: U.uCutO.value.toArray(), X: U.uCutX.value.toArray(), Y: U.uCutY.value.toArray(), M: U.uCutM.value.toArray() };
    // place the stained face on the plane
    const basis = new THREE.Matrix4().makeBasis(e1, e2, m);
    this.mesh.quaternion.setFromRotationMatrix(basis);
    this.mesh.position.copy(point);
    this.mesh.updateMatrixWorld();
    this.refreshUV();
    this.onApplied?.(this.applied);
    this.onChange?.();
    this.pump();
  }

  // Reuse a data texture when the size is the same (only the data is uploaded again).
  fillTex(tex, data, w, h, format) {
    if (tex && tex.image.width === w && tex.image.height === h) { tex.image.data = data; tex.needsUpdate = true; return tex; }
    tex?.dispose();
    return dataTex(data, w, h, format);
  }
  /** Origin and tangent of the cell-column coordinate (so columns line up with the tissue block). */
  setUV(O, xAxis) { this.uvO = O ? O.clone() : null; this.uvX = xAxis ? xAxis.clone() : null; this.refreshUV(); this.onChange?.(); }
  // The column coordinate counts from O (the tissue block) when there is one, else from the
  // centre of the cut.
  refreshUV() {
    const a = this.applied, J = this.js; if (!a || !J) return;
    let u0 = 0;
    if (this.uvO) {
      const r = this.uvO.clone().sub(a.point), x = r.dot(a.e1), y = r.dot(a.e2), S = J.segs;
      let bd = Infinity;
      for (let i = 0; i < S.length / 5; i++) {
        if (this.kindOf(S[i * 5 + 4]) !== 0) continue;
        const x0 = S[i * 5], y0 = S[i * 5 + 1], dx = S[i * 5 + 2] - x0, dy = S[i * 5 + 3] - y0, l2 = Math.max(dx * dx + dy * dy, 1e-14);
        const t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2)), d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
        if (d < bd) { bd = d; u0 = J.arc[i] + t * Math.sqrt(l2); }
      }
    }
    this.uniforms.uArc0.value = u0;
  }

  /** What a contour belongs to: 0 the pia, 1 a subcortical mesh, 2 the white matter surface (added by the worker). */
  kindOf(mi) { return mi < this.meshes.length ? this.meshes[mi].kind : 2; }

  // Contours near a point (x, y) of the cut face: the nearest of the pia, of the white matter surface,
  // of each subcortical mesh, of the hull of the cerebellum and of its white matter.
  contoursAt(x, y) {
    const J = this.js;
    if (Math.abs(x) > J.R || Math.abs(y) > J.R) return null;
    const N = J.N, i = Math.min(N - 1, Math.max(0, Math.floor((x + J.R) / J.cs))), j = Math.min(N - 1, Math.max(0, Math.floor((y + J.R) / J.cs)));
    const k = j * N + i, start = J.cellStart[k * 4], cnt = J.cellStart[k * 4 + 1];
    const pia = { d: 1e9, sg: 1, mi: -1, tis: 0, x: 0, y: 0, nx: 0, ny: 1 }, white = { d: 1e9, sg: 1, tilt: 1 }, hull = { d: 1e9, x: 0, y: 0 };
    const subs = new Map();
    let wm = 1e9;
    // winding numbers of the pia and of the white matter surface: see windingOf in section-worker.js
    const mx = -J.R + (i + 0.5) * J.cs, my = -J.R + (j + 0.5) * J.cs, z = J.cellStart[k * 4 + 2];
    let wp = z % 16 - 4, ww = Math.floor(z / 16) - 4;
    const cross = (kind, x0, y0, x1, y1) => {
      const left = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax) > 0, a = left(x0, y0, x1, y1, x, y);
      if (a === left(x0, y0, x1, y1, mx, my) || left(x, y, mx, my, x0, y0) === left(x, y, mx, my, x1, y1)) return;
      if (kind) ww += a ? 1 : -1; else wp += a ? 1 : -1;
    };
    for (let n = 0; n < cnt; n++) {
      const s = J.list[start + n], S = J.segs, only = J.close[s - S.length / 5];
      if (only) { cross(only.kind, only.x0, only.y0, only.x1, only.y1); continue; }
      const x0 = S[s * 5], y0 = S[s * 5 + 1], dx = S[s * 5 + 2] - x0, dy = S[s * 5 + 3] - y0, mi = S[s * 5 + 4];
      if (this.kindOf(mi) !== 1) cross(this.kindOf(mi), x0, y0, S[s * 5 + 2], S[s * 5 + 3]);
      let t = ((x - x0) * dx + (y - y0) * dy) / Math.max(dx * dx + dy * dy, 1e-14); t = Math.min(1, Math.max(0, t));
      const l = Math.hypot(dx, dy) || 1e-7, cx = x0 + dx * t, cy = y0 + dy * t, d = Math.hypot(x - cx, y - cy), sg = ((x - cx) * dy - (y - cy) * dx) / l;
      const end = (t === 0 && J.ends[s] & 1) || (t === 1 && J.ends[s] & 2);   // an open end of the contour: it does not tell the side
      const nearer = (o) => d < o.d - 1e-7 || (d < o.d + 1e-7 && Math.abs(sg) > Math.abs(o.sg));   // (at a corner two segments are equally near)
      const kind = this.kindOf(mi);
      if (kind === 0) {
        if (nearer(pia)) Object.assign(pia, { d, sg, mi, end, tis: J.tis[s], x: cx, y: cy, nx: dy / l, ny: -dx / l });
      } else if (kind === 2) {
        if (nearer(white)) Object.assign(white, { d, sg, end });
      } else {
        const e = subs.get(mi);
        if (!e || nearer(e)) subs.set(mi, { d, sg, x: cx, y: cy, nx: dy / l, ny: -dx / l });
        if (J.role[s] === 1 && d < hull.d) Object.assign(hull, { d, x: cx, y: cy });
        else if (J.role[s] === 2 && d < wm) wm = d;
      }
    }
    const sd = J.cellStart[k * 4 + 3];
    return { pia, subs, hull, wm, inPial: wp > 0, inWhite: ww > 0, white, subDefault: sd < 0 ? -1 : sd % 1000 };
  }

  // Thickness of the cortex (mm) at a point of the pia, measured as FreeSurfer does (Fischl & Dale 2000):
  // the mean of the shortest way to the white matter surface and of the shortest way back to the pia, up
  // to 5 mm. (A straight line along the normal runs through the crown of a gyrus and gives twice as much.)
  // cut: in the plane of the cut; real: the thickness itself (a cut that is not at a right angle to the
  // surface makes the cortex look thicker). Where the plane has no white matter within 9 mm (it runs along
  // the cortex), the thickness is the one that the worker measured in 3D at the centre of the cut, if p is there.
  thicknessAt(p) {
    if (!this.js.white) return null;
    const w = this.nearestFacing(2, p), q = w && this.nearestFacing(0, w);
    if (!q || w.d > 9) {
      const c = this.js.thick3;
      return c && Math.hypot(p.x - c.x, p.y - c.y) < 3 ? { cut: Math.min(5, c.t / Math.max(0.2, c.tilt)), real: Math.min(5, c.t) } : null;
    }
    const t = (w.d + q.d) / 2;
    return { cut: Math.min(5, t), real: Math.min(5, t * (w.tilt + q.tilt) / 2) };
  }

  // The nearest point of the pia (kind 0) or of the white matter surface (2) to a point p of the other
  // one, only where both face the same way: the opposite bank of a sulcus does not count.
  nearestFacing(kind, p) {
    const S = this.js.segs;
    let best = null, bd = Infinity;
    for (let s = 0; s < S.length; s += 5) {
      if (this.kindOf(S[s + 4]) !== kind) continue;
      const x0 = S[s], y0 = S[s + 1], dx = S[s + 2] - x0, dy = S[s + 3] - y0;
      if (dy * p.nx - dx * p.ny <= 0) continue;
      const l2 = Math.max(dx * dx + dy * dy, 1e-14), t = Math.min(1, Math.max(0, ((p.x - x0) * dx + (p.y - y0) * dy) / l2));
      const x = x0 + dx * t, y = y0 + dy * t, d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { const l = Math.sqrt(l2); bd = d; best = { d, x, y, nx: dy / l, ny: -dx / l, tilt: this.js.tilt[s / 5] }; }
    }
    return best;
  }

  // The nearest piece of contour of one cortical region (the grid only keeps the nearest pia of all)
  regionContour(mi, x, y) {
    const S = this.js.segs, best = { d: 1e9, sg: 1, mi, tis: 0, x: 0, y: 0, nx: 0, ny: 1 };
    for (let s = 0; s < S.length; s += 5) {
      if (S[s + 4] !== mi) continue;
      const x0 = S[s], y0 = S[s + 1], dx = S[s + 2] - x0, dy = S[s + 3] - y0, l2 = Math.max(dx * dx + dy * dy, 1e-14);
      const t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2)), cx = x0 + dx * t, cy = y0 + dy * t, d = Math.hypot(x - cx, y - cy);
      if (d < best.d) { const l = Math.sqrt(l2); Object.assign(best, { d, tis: this.js.tis[s / 5], sg: (x - cx) * dy - (y - cy) * dx, x: cx, y: cy, nx: dy / l, ny: -dx / l }); }
    }
    return best;
  }

  /**
   * What tissue lies at a world point of the cut face (same rules as the shader). `prefer`: index of
   * the structure that was asked for; it wins over a neighbour that is as good an answer there.
   */
  classify(p3, prefer = -1) {
    const a = this.applied;
    if (!a || !this.js) return null;
    const r = p3.clone().sub(a.point), x = r.dot(a.e1), y = r.dot(a.e2);
    const c = this.contoursAt(x, y);
    if (!c) return null;
    let { pia, inPial, inWhite } = c, sub = -1, subD = 1e9;
    // (a nucleus of the brainstem goes before the structure that it lies in: as in the shader)
    const inner = (mi) => mi >= 0 && !!this.meshes[mi].info.nested;
    for (const [mi, e] of c.subs) if (e.sg < 0 && (sub < 0 || (inner(mi) && !inner(sub)) || (inner(mi) === inner(sub) && e.d < subD))) { sub = mi; subD = e.d; }
    if (c.subDefault > -0.5 && (sub < 0 || (inner(c.subDefault) && !inner(sub)))) sub = c.subDefault;
    if (prefer >= 0) {
      if (this.meshes[prefer].kind === 1) { if (c.subs.get(prefer)?.sg < 0) sub = prefer; }
      else {
        const own = this.regionContour(prefer, x, y);
        // (either side of it: in a narrow sulcus the point may already be past the opposite bank)
        if (own.d < 3.5) { pia = own; inPial = true; inWhite = false; sub = -1; }
      }
    }
    const world = (q) => a.point.clone().addScaledVector(a.e1, q.x).addScaledVector(a.e2, q.y);
    const normal = (q) => a.e1.clone().multiplyScalar(q.nx).addScaledVector(a.e2, q.ny).normalize();
    // gray: in the cortex; tissue: which kind of cortex (PROFILES in micro.js)
    const depth = pia.mi >= 0 ? pia.d : Infinity, tissue = pia.mi >= 0 ? CORTEX_KEYS[pia.tis] : null;
    const out = { inPial, sub, depth, pialMesh: pia.mi, tissue, gray: inPial && sub < 0 && (this.js.white ? !inWhite : !!tissue && depth < grayThickness(tissue)) };
    if (pia.mi >= 0) {
      const s = this.smoothContour(pia.mi, pia);   // the normal of a single triangle can be far off
      out.pialPoint = world(s); out.pialNormal = normal(s);
      out.thickness = () => this.thicknessAt(s);
    }
    if (sub >= 0) {
      const A = this.meshes[sub].axis;
      if (A) {
        const { O, X, Y } = this.plane, [px, py, pz] = [0, 1, 2].map(n => O[n] + x * X[n] + y * Y[n]), t = T01(py, A.range);
        out.field = hippoField((px - cubic(A.x, t)) * (this.meshes[sub].info.hemi === 'L' ? -1 : 1), pz - cubic(A.z, t));
      }
      out.subKey = NUC_KEYS[this.meshes[sub].prof];
      // the layered structures: the surface from which the layers are counted
      const find = out.subKey === 'cerebellum' ? () => this.foldedPia(x, y) : out.subKey === 'hippocampus' ? () => this.smoothContour(sub, c.subs.get(sub)) : null;
      out.surface = () => { const s = find?.(); return s ? { point: world(s), normal: normal(s) } : null; };
    }
    return out;
  }

  // A point of a contour with the mean normal of the contour within 0.8 mm (the block is 1.4 mm wide)
  smoothContour(mi, p) {
    if (!p) return null;
    const S = this.js.segs;
    let nx = 0, ny = 0;
    for (let s = 0; s < S.length; s += 5) {
      if (S[s + 4] !== mi || Math.hypot((S[s] + S[s + 2]) / 2 - p.x, (S[s + 1] + S[s + 3]) / 2 - p.y) > 0.8) continue;
      const dx = S[s + 2] - S[s], dy = S[s + 3] - S[s + 1];
      if (dy * p.nx - dx * p.ny > 0) { nx += dy; ny -= dx; }
    }
    const l = Math.hypot(nx, ny);
    return l > 1e-6 ? { ...p, nx: nx / l, ny: ny / l } : p;
  }

  // The pia of the cerebellar cortex near a point, folds included: the flattest place within ~1.4 mm
  // (the crown of a folium, or the wall between two sulci), where a flat block of tissue fits.
  foldedPia(x0, y0) {
    const at = (x, y) => {
      const c = this.contoursAt(x, y);
      if (!c) return null;
      const { hull: h } = c, l = Math.max(h.d, 1e-6);
      return foliaDepth(this.plane, x, y, h.d, (h.x - x) / l, (h.y - y) / l, c.wm);
    };
    const climb = (x, y) => {   // up to the pia; the normal is the last direction before it
      let nx = 0, ny = 0;
      for (let k = 0; k < 6; k++) {
        const f = at(x, y);
        if (!f || f.d > 6) return null;
        const g2 = f.dx * f.dx + f.dy * f.dy;
        if (g2 < 0.05) return null;
        if (f.d > 0.004 || k === 0) { const g = Math.sqrt(g2); nx = f.dx / g; ny = f.dy / g; }
        if (f.d < 0.004) break;
        x += f.dx * f.d / g2; y += f.dy * f.d / g2;
      }
      return { x, y, nx, ny };
    };
    const s = climb(x0, y0);
    if (!s) return null;
    let best = s, score = -Infinity;
    for (let k = -14; k <= 14; k++) {
      const t = k * 0.1, c = climb(s.x + s.ny * t - s.nx * 0.25, s.y - s.nx * t - s.ny * 0.25);
      if (!c) continue;
      const miss = (u, d) => { const f = at(c.x + c.ny * u - c.nx * d, c.y - c.nx * u - c.ny * d); return f ? Math.abs(f.d - d) : 1; };
      const v = -miss(0, 0.75) - miss(0.45, 0.3) - miss(-0.45, 0.3) - 0.06 * Math.abs(t);
      if (v > score) { score = v; best = c; }
    }
    return best;
  }
}
