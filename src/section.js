// Histological section. When the brain is cut by a plane, the cut face is filled with a
// procedural Nissl stain (cresyl violet) computed from the real contours of this brain:
// the pial surface gives the cortical ribbon (depth = distance to the pia), the subcortical
// surfaces give the nuclei. The stain is resolution-independent, so the zoom goes on
// continuously from the gray-matter ribbon to the layers, the cell columns and single cells.
import * as THREE from 'three';
import { PROFILES } from './micro.js';

const V3 = THREE.Vector3;
const GRID = 96;          // acceleration grid over the cut face
const CHUNK = 256;        // triangles per culling chunk
const TEXW = 2048;
const MAXLAY = 8;
const MAXMESH = 128;

export const CORTEX_KEYS = ['association', 'motor', 'sensory', 'v1'];
export const NUC_KEYS = ['striatum', 'thalamus', 'nucleus', 'cerebellum', 'hippocampus', 'whitematter', 'ventricle'];

// soma diameter (µm) of each cell type as seen in a Nissl section
const SOMA = {
  pyr23: 14, pyr5: 22, pyr6: 15, stellate: 10, basket: 14, chandelier: 12, martinotti: 12, ngf: 9,
  purkinje: 30, granule_cb: 6, golgi_cb: 16, stellate_cb: 9, ca1: 18, msn: 13, cholinergic: 28,
  relay: 20, multipolar: 22, interneuron: 12,
};

/** Thickness of the gray matter (mm) of a tissue profile. */
export function grayThickness(key) {
  const P = PROFILES[key];
  if (!P) return 2.5;
  return P.layers.filter(l => !l.white).reduce((s, l) => s + l.t, 0) / 1000;
}

function layerParams(l) {
  let n = 0, size = 0, pyr = 0, giant = 0;
  for (const [t, c] of l.cells) {
    if (t === 'betz') { giant += c; continue; }
    if (!(t in SOMA)) continue;
    n += c; size += SOMA[t] * c;
    if (t.startsWith('pyr') || t === 'ca1') pyr += c;
  }
  return {
    occ: Math.min(0.92, Math.max(0.04, l.dots * 0.75)),
    size: n ? size / n : 10,
    pyr: n ? pyr / n : 0,
    giant: n + giant ? (giant / (n + giant)) * 0.3 : 0,
  };
}

function cortexTables() {
  const A = [], B = [], thick = [], count = [];
  for (const k of CORTEX_KEYS) {
    const gray = PROFILES[k].layers.filter(l => !l.white);
    const tot = gray.reduce((s, l) => s + l.t, 0);
    thick.push(tot / 1000); count.push(gray.length);
    let acc = 0;
    for (let i = 0; i < MAXLAY; i++) {
      const l = gray[i];
      if (!l) { A.push(new THREE.Vector4(1, 0, 10, 0)); B.push(new THREE.Vector4(0, 0, 0, 0)); continue; }
      acc += l.t;
      const p = layerParams(l);
      A.push(new THREE.Vector4(acc / tot, p.occ, p.size, p.pyr));
      B.push(new THREE.Vector4(p.giant, 55, l.gennari ? 1 : 0, 0));
    }
  }
  return { A, B, thick, count };
}

// occupancy, soma diameter (µm), pyramidal fraction, fibre bundles
const NUC = [
  [0.42, 13, 0, 1],   // striatum: medium spiny neurons + pale fascicles (pencil fibres of Wilson)
  [0.38, 19, 0, 0],   // thalamus
  [0.28, 20, 0, 0],   // generic nucleus
  [0.92, 6, 0, 0],    // cerebellum: granular layer dominates at this scale
  [0.5, 17, 1, 0],    // hippocampus
  [0, 0, 0, 0],       // white matter
  [0, 0, 0, 0],       // ventricle (hole)
].map(v => new THREE.Vector4(...v));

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
  uniform vec4 layA[${CORTEX_KEYS.length * MAXLAY}];
  uniform vec4 layB[${CORTEX_KEYS.length * MAXLAY}];
  uniform float thick[${CORTEX_KEYS.length}];
  uniform float layN[${CORTEX_KEYS.length}];
  uniform vec4 nuc[${NUC_KEYS.length}];
  uniform float meshProf[${MAXMESH}];
  varying vec2 vP;

  const vec3 GM = vec3(0.90, 0.84, 0.93);      // stained neuropil
  const vec3 NISSL = vec3(0.34, 0.15, 0.50);   // Nissl substance (cresyl violet)
  const vec3 WHITE = vec3(0.965, 0.955, 0.975); // white matter: almost unstained
  const vec3 NUCPALE = vec3(0.70, 0.58, 0.80);  // neuronal nucleus (pale, lightly stained chromatin)
  const vec3 GLIA = vec3(0.28, 0.12, 0.42);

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
  vec3 vessels(vec3 col, vec2 p, float px) {
    const float G = 120.0;
    vec2 b0 = floor(p / G);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 b = b0 + vec2(i, j);
      vec4 h = h4(b + 5.3);
      if (h.x > 0.18) continue;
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

  vec3 cortexCells(vec3 col, int p, float u, float d, float th, float px) {
    const float CW = 40.0, RH = 15.0;   // minicolumn spacing (human: 35-60 µm, Buxhoeveden and Casanova 2002) and row height (µm)
    vec2 b0 = floor(vec2(u / CW, d / RH));
    for (int i = -1; i <= 1; i++) for (int j = -2; j <= 2; j++) {
      vec2 b = b0 + vec2(i, j);
      vec4 h = h4(b + float(p) * 17.0);
      float dc = (b.y + 0.2 + 0.6 * h.y) * RH;
      if (dc < 4.0 || dc > th) continue;
      int li = layerOf(p, dc / th);
      vec4 A = layA[li], B = layB[li];
      if (h.x > A.y) continue;
      vec4 g = h4(b * 1.7 + 3.1 + float(p));
      bool giant = g.y < B.x;
      float diam = giant ? B.y * (0.8 + 0.4 * g.z) : A.z * (0.75 + 0.5 * g.x);
      float r = diam * 0.5;
      float uc = (b.x + 0.5 + (h.z - 0.5) * 0.35) * CW;   // cells line up in radial columns
      vec2 q = vec2(u - uc, dc - d) / r;
      if (dot(q, q) > 13.0) continue;
      float pyr = (giant || g.w < A.w) ? 1.0 : 0.0;
      col = drawCell(col, q, px / r, pyr, 0.85 + 0.35 * h.w, diam < 9.0 ? 1.0 : 0.0);
    }
    return col;
  }

  vec3 nucleusCells(vec3 col, vec4 P, vec2 p, float px, float occ) {
    float G = clamp(P.y * 1.5, 9.0, 30.0);
    vec2 b0 = floor(p / G);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 b = b0 + vec2(i, j);
      vec4 h = h4(b + 41.0);
      if (h.x > occ) continue;
      vec4 g = h4(b * 1.3 + 8.0);
      float diam = P.y * (0.75 + 0.5 * g.x), r = diam * 0.5;
      vec2 c = (b + 0.2 + 0.6 * h.yz) * G;
      vec2 q = (p - c) / r;
      if (dot(q, q) > 13.0) continue;
      col = drawCell(col, q, px / r, g.w < P.z ? 1.0 : 0.0, 0.85 + 0.35 * h.w, diam < 9.0 ? 1.0 : 0.0);
    }
    return col;
  }

  vec3 whiteColor(vec2 p, float px) {
    float wD = smoothstep(0.3, 1.0, 2.5 / px);
    if (wD <= 0.0) return WHITE;
    vec3 c = WHITE * (0.985 + 0.03 * vnoise(p / vec2(30.0, 6.0)));
    c = glia(c, p, 0.3, px);
    return mix(WHITE, c, wD);
  }

  vec3 cortexColor(int p, float u, float d, float th, vec2 pUm, float px) {
    int li = layerOf(p, d / th);
    vec4 A = layA[li], B = layB[li];
    float cov = A.y * 0.785 * A.z * A.z / (34.0 * 15.0);
    vec3 base = mix(GM, NISSL, clamp(0.16 + cov * 1.25, 0.0, 0.8));
    if (B.z > 0.5) base = mix(base, WHITE, 0.3);           // stria of Gennari: myelin, few cells
    float wD = smoothstep(0.3, 1.0, 0.5 * A.z / px);
    if (wD <= 0.0) return base;
    vec3 c = GM * (0.96 + 0.07 * vnoise(pUm / 5.0));
    c = vessels(c, pUm, px);
    c = glia(c, pUm + 13.0, 0.16, px);
    c = cortexCells(c, p, u, d, th, px);
    c = mix(c, NISSL * 1.3, 0.45 * (1.0 - smoothstep(0.0, 3.0 + px, d)));   // pia mater
    return mix(base, c, wD);
  }

  vec3 nucleusColor(int np, vec2 p, float px) {
    if (np == 5) return whiteColor(p, px);
    vec4 P = nuc[np];
    float bundle = P.w > 0.5 ? smoothstep(0.58, 0.7, vnoise(p / 240.0)) : 0.0;
    float occ = P.x * (1.0 - 0.85 * bundle);
    float cov = occ * 0.785 * P.y * P.y / (1.5 * P.y * 1.5 * P.y);
    vec3 base = mix(mix(GM, NISSL, clamp(0.1 + cov * 0.9, 0.0, 0.8)), WHITE, bundle * 0.8);
    float wD = smoothstep(0.3, 1.0, 0.5 * P.y / px);
    if (wD <= 0.0) return base;
    vec3 c = mix(GM * (0.96 + 0.07 * vnoise(p / 5.0)), WHITE, bundle * 0.8);
    c = vessels(c, p, px);
    c = glia(c, p + 13.0, 0.16, px);
    c = nucleusCells(c, P, p, px, occ);
    return mix(base, c, wD);
  }

  void main() {
    float px = max(length(dFdx(vP)), length(dFdy(vP)));      // mm per pixel
    float edge = 1.0 - smoothstep(0.9, 1.0, max(abs(vP.x), abs(vP.y)) / uR);
    vec2 g = (vP + uR) / (2.0 * uR) * uGrid;
    int G = int(uGrid + 0.5);
    vec4 cell = texelFetch(cellTex, clamp(ivec2(floor(g)), ivec2(0), ivec2(G - 1)), 0);
    int start = int(cell.x + 0.5), cnt = int(cell.y + 0.5);

    float pd = 1e9, ps = 1.0, pprof = 0.0;
    // position along the pia, blended over the nearby pial segments (soft minimum of the
    // distance, each segment extrapolated along its line): continuous even in the wedges behind
    // the small corners of the contour, where the nearest point alone would stay fixed
    float am = 1e9, aw = 0.0, awu = 0.0;
    const float ASIG = 0.12;
    int sid[4]; float sdist[4]; float ssign[4]; int ns = 0;
    for (int k = 0; k < 1024; k++) {
      if (k >= cnt) break;
      int si = int(texelFetch(listTex, at(start + k), 0).r + 0.5);
      vec4 s = texelFetch(segTex, at(2 * si), 0);
      vec4 meta = texelFetch(segTex, at(2 * si + 1), 0);
      vec2 a = s.xy, ab = s.zw - s.xy;
      float t = clamp(dot(vP - a, ab) / max(dot(ab, ab), 1e-14), 0.0, 1.0);
      vec2 dv = vP - (a + ab * t);
      float d = length(dv);
      float sg = dot(dv, vec2(ab.y, -ab.x));        // > 0 outside
      if (meta.z < 0.5) {
        if (d < pd - 1e-7 || (abs(d - pd) <= 1e-7 && abs(sg) > abs(ps))) { pd = d; ps = sg; pprof = meta.y; }
        float la = length(ab), ua = meta.x + dot(vP - a, ab) / max(la, 1e-7);
        if (d < am) { float sc = exp((d - am) / ASIG); aw *= sc; awu *= sc; am = d; }
        float wa = exp((am - d) / ASIG); aw += wa; awu += wa * ua;
      } else {
        int id = int(meta.w + 0.5), slot = -1;
        for (int q = 0; q < 4; q++) if (q < ns && sid[q] == id) slot = q;
        if (slot < 0 && ns < 4) { slot = ns; sid[ns] = id; sdist[ns] = 1e9; ssign[ns] = 1.0; ns++; }
        if (slot >= 0 && (d < sdist[slot] - 1e-7 || (abs(d - sdist[slot]) <= 1e-7 && abs(sg) > abs(ssign[slot])))) { sdist[slot] = d; ssign[slot] = sg; }
      }
    }
    bool hasP = pd < 1e8;
    bool inP = hasP ? ps < 0.0 : cell.z > 0.5;
    int sub = -1; float subD = 1e9;
    for (int q = 0; q < 4; q++) if (q < ns && ssign[q] < 0.0 && sdist[q] < subD) { sub = sid[q]; subD = sdist[q]; }
    if (sub < 0 && cell.w > -0.5) sub = int(cell.w + 0.5);

    float pxUm = px * 1000.0;
    vec2 pUm = vP * 1000.0;
    vec3 col; float alpha = 1.0;
    if (sub >= 0) {
      int np = int(meshProf[sub] + 0.5);
      if (np == 6) discard;                                  // ventricle: cerebrospinal fluid
      col = nucleusColor(np, pUm, pxUm);
      if (!inP) alpha = clamp(subD / px + 0.5, 0.0, 1.0);
    } else if (inP) {
      float depth = hasP ? pd : 1e3;
      int cp = int(pprof + 0.5);
      float th = thick[cp];
      float wm = smoothstep(th - 0.05, th + 0.05, depth);
      float u = (uArc0 - (aw > 0.0 ? awu / aw : 0.0)) * 1000.0;   // along the pia: radial columns everywhere
      col = wm < 1.0 ? cortexColor(cp, u, depth * 1000.0, th * 1000.0, pUm, pxUm) : WHITE;
      if (wm > 0.0) col = mix(col, whiteColor(pUm, pxUm), wm);
      if (hasP) alpha = clamp(pd / px + 0.5, 0.0, 1.0);
    } else {
      alpha = hasP ? clamp(0.5 - pd / px, 0.0, 1.0) : 0.0;
      if (alpha <= 0.0) discard;
      col = GM;
    }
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
    const tables = cortexTables();
    const meshProf = new Array(MAXMESH).fill(0);
    this.meshes.forEach((m, i) => { meshProf[i] = m.prof; });
    this.uniforms = {
      segTex: { value: null }, listTex: { value: null }, cellTex: { value: null },
      uR: { value: 10 }, uGrid: { value: GRID }, uArc0: { value: 0 },
      uAlpha: { value: 1 },
      layA: { value: tables.A }, layB: { value: tables.B }, thick: { value: tables.thick }, layN: { value: tables.count },
      nuc: { value: NUC }, meshProf: { value: meshProf },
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
      meshes: { pos: ms.map(m => m.pos), idx: ms.map(m => Uint32Array.from(m.idx)), sign: ms.map(m => m.sign), kind: ms.map(m => m.kind), prof: ms.map(m => m.prof) },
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
      return { mesh, info, pos, idx: mesh.geometry.index.array, kind, prof, sign: 1 };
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
    const { point, m, e2, R } = req;
    const e1 = new V3().fromArray(r.e1);
    const U = this.uniforms;
    U.segTex.value = this.fillTex(U.segTex.value, r.seg, TEXW, r.segRows, THREE.RGBAFormat);
    U.listTex.value = this.fillTex(U.listTex.value, r.listF, TEXW, r.listRows, THREE.RedFormat);
    U.cellTex.value = this.fillTex(U.cellTex.value, r.cell, r.N, r.N, THREE.RGBAFormat);
    this.js = { segs: r.segs, arc: r.arc, cellStart: r.cell, list: r.list, R: r.R, N: r.N, cs: r.cs, ms: r.ms };
    this.applied = { point, m, e1, e2, R, own: req.own };
    U.uR.value = R;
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
        if (this.meshes[S[i * 5 + 4]].kind !== 0) continue;
        const x0 = S[i * 5], y0 = S[i * 5 + 1], dx = S[i * 5 + 2] - x0, dy = S[i * 5 + 3] - y0, l2 = Math.max(dx * dx + dy * dy, 1e-14);
        const t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2)), d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
        if (d < bd) { bd = d; u0 = J.arc[i] + t * Math.sqrt(l2); }
      }
    }
    this.uniforms.uArc0.value = u0;
  }

  /** What tissue lies at a world point of the cut face (same rules as the shader). */
  classify(p3) {
    const a = this.applied, J = this.js;
    if (!a || !J) return null;
    const r = p3.clone().sub(a.point);
    const x = r.dot(a.e1), y = r.dot(a.e2);
    if (Math.abs(x) > J.R || Math.abs(y) > J.R) return null;
    const N = J.N, i = Math.min(N - 1, Math.max(0, Math.floor((x + J.R) / J.cs))), j = Math.min(N - 1, Math.max(0, Math.floor((y + J.R) / J.cs)));
    const k = j * N + i, start = J.cellStart[k * 4], cnt = J.cellStart[k * 4 + 1];
    let pd = 1e9, ps = 1, pm = -1, pcx = 0, pcy = 0, pnx = 0, pny = 1;
    const subs = new Map();
    for (let n = 0; n < cnt; n++) {
      const s = J.list[start + n], S = J.segs;
      const x0 = S[s * 5], y0 = S[s * 5 + 1], dx = S[s * 5 + 2] - x0, dy = S[s * 5 + 3] - y0, mi = S[s * 5 + 4];
      let t = ((x - x0) * dx + (y - y0) * dy) / Math.max(dx * dx + dy * dy, 1e-14); t = Math.min(1, Math.max(0, t));
      const cx = x0 + dx * t, cy = y0 + dy * t, d = Math.hypot(x - cx, y - cy), sg = (x - cx) * dy - (y - cy) * dx;
      if (this.meshes[mi].kind === 0) {
        if (d < pd) { pd = d; ps = sg; pm = mi; pcx = cx; pcy = cy; const l = Math.hypot(dx, dy); pnx = dy / l; pny = -dx / l; }
      } else {
        const e = subs.get(mi);
        if (!e || d < e.d) subs.set(mi, { d, sg });
      }
    }
    const inPial = pm >= 0 ? ps < 0 : J.cellStart[k * 4 + 2] > 0.5;
    let sub = -1, subD = 1e9;
    for (const [mi, e] of subs) if (e.sg < 0 && e.d < subD) { sub = mi; subD = e.d; }
    if (sub < 0 && J.cellStart[k * 4 + 3] > -0.5) sub = J.cellStart[k * 4 + 3];
    const out = { inPial, sub, depth: pm >= 0 ? pd : Infinity, pialMesh: pm };
    if (pm >= 0) {
      out.pialPoint = a.point.clone().addScaledVector(a.e1, pcx).addScaledVector(a.e2, pcy);
      out.pialNormal = a.e1.clone().multiplyScalar(pnx).addScaledVector(a.e2, pny).normalize();
    }
    if (sub >= 0) out.subKey = NUC_KEYS[this.meshes[sub].prof];
    return out;
  }
}
