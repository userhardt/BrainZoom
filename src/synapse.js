// Nanometre scale: a synapse in molecular detail, with an animated cycle of transmission. This file has
// the scene and what is specific to the excitatory synapse between an axonal bouton and a dendritic
// spine (SPINE); synapse-shaft.js has those on the shaft of a dendrite (globus pallidus, thalamus).
//
// Units are nanometres. The cleft is centred on the origin: the presynaptic membrane faces it at
// y = +10, the postsynaptic one at y = -10 (a 20 nm cleft); the spine axis is +y, as in the
// micro scene, so the cross-fade from the dendritic spine lines up.
import * as THREE from 'three';
import { Rng } from './morph.js';
import { tr } from './i18n.js';
import { Field, surfaceNetSteps, makeNoise, ellipsoid, cone, smin, smax, smooth01 } from './cellshape.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0), NO_TURN = new THREE.Quaternion();
const DOT_SCALE = new V3(0.85, 0.85, 0.85);   // transmitter dots inside the vesicles

export const STEPS = [
  { t: 0.0, title: '1. Potencial de ação', text: 'Uma onda de despolarização percorre o axônio: canais de Na⁺ dependentes de voltagem se abrem em sequência e o impulso chega ao botão pré-sináptico.' },
  { t: 0.8, title: '2. Entrada de Ca²⁺', text: 'Na zona ativa, canais de Ca²⁺ dependentes de voltagem (Cav2) se abrem. O Ca²⁺ entra e forma nanodomínios de alta concentração a poucos nanômetros das vesículas ancoradas.' },
  { t: 1.3, title: '3. Fusão das vesículas', text: 'O Ca²⁺ se liga à sinaptotagmina, e os complexos SNARE (sintaxina, SNAP-25 e sinaptobrevina) terminam de se fechar como um zíper, puxando a vesícula contra a membrana. Abre-se um poro de fusão em forma de Ω, e cada vesícula libera ~2.000 moléculas de glutamato. À temperatura do corpo, a fusão vem ~60 µs depois da entrada de Ca²⁺.' },
  { t: 1.9, title: '4. Difusão na fenda', text: 'O glutamato atravessa a fenda de ~20 nm em menos de 1 µs (aqui em câmera muito lenta). Moléculas de adesão (neurexina–neuroligina) mantêm as duas membranas alinhadas.' },
  { t: 2.3, title: '5. Receptores AMPA e NMDA', text: 'O glutamato se liga aos receptores, que começam a responder ~150 µs depois do início do potencial de ação. Os AMPA abrem e deixam entrar Na⁺, gerando o potencial pós-sináptico excitatório (PPSE), que desce pelo pescoço do espinho. O NMDA só abre com duas moléculas de glutamato, com um coagonista (glicina ou D-serina, em geral já ligado) e com a membrana despolarizada, que expulsa de volta para a fenda o Mg²⁺ que o bloqueia. O Ca²⁺ que entra por ele ativa a CaMKII na densidade pós-sináptica; com atividade repetida, é o início da potenciação de longo prazo (LTP).' },
  { t: 4.2, title: '6. Recaptação', text: 'O glutamato sai da fenda e é recaptado pelos transportadores EAAT do astrócito que envolve a sinapse (sinapse tripartite): no córtex humano, ~80% das sinapses excitatórias estão envolvidas assim. Receptores metabotrópicos (mGluR) na periferia respondem ao glutamato que escapa.' },
  { t: 5.2, title: '7. Reciclagem das vesículas', text: 'A membrana das vesículas é recuperada por endocitose: forma-se um broto revestido de clatrina, a dinamina o estrangula, ele perde o revestimento, é recarregado com glutamato e volta a se ancorar na zona ativa. Além dessa via, que leva segundos, há uma ultrarrápida, sem clatrina, que recolhe a membrana em 50 a 100 ms (medida em camundongos por Watanabe et al. 2013).' },
];
// The synapse of a parallel fibre on a Purkinje cell: no functional NMDA receptors, AMPA and mGluR1
export const STEPS_CEREBELLUM = STEPS.map((s) => ({ 2.3: { t: 2.3, title: '5. Receptores AMPA e mGluR1', text: 'O glutamato se liga aos receptores AMPA, que abrem e deixam entrar Na⁺, gerando o potencial pós-sináptico excitatório (PPSE). No adulto, esta sinapse não tem receptores NMDA funcionais. Quando a fibra paralela dispara várias vezes seguidas, o glutamato chega aos mGluR1, em volta da densidade pós-sináptica, que fazem o retículo do espinho soltar Ca²⁺. Se isso coincide com a fibra trepadeira, a sinapse enfraquece: é a depressão de longo prazo (LTD).' },
  4.2: { t: 4.2, title: '6. Recaptação', text: 'O glutamato sai da fenda e é recaptado por transportadores EAAT da glia de Bergmann, o astrócito do cerebelo, que envolve de perto estas sinapses.' } }[s.t] ?? { ...s }));
for (const s of [...STEPS, ...STEPS_CEREBELLUM]) { s.title = tr(s.title); s.text = tr(s.text); }
const CYCLE = 9.2;

// geometry of the compartments
const BOUTON = { c: new V3(0, 440, 0), r: 480, sx: 1.15 };   // presynaptic varicosity (flat face at y = 10)
const HEAD = { c: new V3(0, -290, 0), r: 340 };              // spine head (flat face at y = -10)
export const MEM = 5.5;                                         // bilayer: distance between the two head layers
const AZ_R = 150;                                            // active zone / PSD radius
const AXON_Y = 560, AXON_R = 110;

// ------------------------------------------------------------------ cell shapes (see cellshape.js)
// Unmyelinated axon (~0.2 µm) with gentle bends and a varying calibre; straight through the bouton.
const fadeAx = (x) => smooth01(450, 1300, Math.abs(x));
const axonC = (x) => [AXON_Y + 38 * Math.sin(x / 820 + 1.2) * fadeAx(x), 62 * Math.sin(x / 1150 + 0.3) * fadeAx(x)];   // y, z
const axonR = (x) => AXON_R - 8 + 14 * Math.sin(x / 640 + 2) + 7 * Math.sin(x / 240 + 0.7);
// Dendritic shaft along z (~1 µm) and the neck of the spine, slightly bent, thinnest in the middle
const shaftC = (z) => [70 * Math.sin(z / 1300 + 0.4), -1950 + 55 * Math.sin(z / 900 + 0.5)];                         // x, y
const shaftR = (z) => 505 + 35 * Math.sin(z / 700 + 1) + 18 * Math.sin(z / 290 + 2);
const NECK = { top: -560, bottom: -1500 };
const neckT = (y) => Math.min(1, Math.max(0, (-600 - y) / 880));
const neckX = (y) => 30 * Math.sin(Math.PI * neckT(y));
const neckR = (y) => 78 - 14 * Math.sin(Math.PI * neckT(y));

export function tab(f, a, b, step = 4) {
  const n = Math.ceil((b - a) / step) + 1, T = new Float64Array(n);
  for (let i = 0; i < n; i++) T[i] = f(a + i * step);
  return (x) => { let u = (x - a) / step; u = u < 0 ? 0 : u > n - 1.001 ? n - 1.001 : u; const i = u | 0, s = u - i; return T[i] + (T[i + 1] - T[i]) * s; };
}

// the membrane undulation is only computed near the surface, and fades out slowly enough (over
// a few times its amplitude) not to crease the smooth unions
export const wave = (d, amp, n, x, y, z) => {
  const a = d < 0 ? -d : d, a0 = 2.5 * amp + 10, a1 = 6 * amp + 30;
  return a >= a1 ? d : d + amp * n(x, y, z) * (a < a0 ? 1 : 1 - smooth01(a0, a1, a));
};

function buildShapes(rng) {
  const aY = tab(x => axonC(x)[0], -4600, 3000), aZ = tab(x => axonC(x)[1], -4600, 3000), aR = tab(axonR, -4600, 3000);
  const sX = tab(z => shaftC(z)[0], -2700, 2700), sY = tab(z => shaftC(z)[1], -2700, 2700), sR = tab(shaftR, -2700, 2700);
  const M = 40;   // margin of the bounding boxes (blend radius + a few cells)
  const nA = makeNoise(rng, 600), nB = makeNoise(rng, 520, 6), nV = makeNoise(rng, 400), nH = makeNoise(rng, 420, 6), nS = makeNoise(rng, 700, 7), nP = makeNoise(rng, 260);

  // presynaptic: axon, the bouton (en passant varicosity, flat at the active zone) and the next
  // varicosity along the axon
  const pre = new Field();
  pre.add([-4500, AXON_Y - 200 - M, -230 - M, 2900, AXON_Y + 200 + M, 230 + M], (x, y, z) => {
    const dy = y - aY(x), dz = z - aZ(x), d = Math.sqrt(dy * dy + dz * dz) - aR(x);
    return wave(d, 4, nA, x, y, z);
  });
  pre.add([-640 - M, -10, -520 - M, 640 + M, 960 + M, 520 + M], (x, y, z) => {
    let d = ellipsoid(x, y - BOUTON.c.y, z, BOUTON.r * BOUTON.sx, BOUTON.r, BOUTON.r);
    if (y > 30) d = wave(d, 24 * smooth01(30, 170, y), nB, x, y, z);
    return smax(d, 10 - y, 28);
  }, 150);
  const V2 = [-3200, ...axonC(-3200)];
  pre.add([V2[0] - 460 - M - 150, V2[1] - 250 - M, V2[2] - 270 - M, V2[0] + 460 + M + 150, V2[1] + 250 + M, V2[2] + 270 + M],
    (x, y, z) => { const d = ellipsoid(x - V2[0], y - V2[1], z - V2[2], 430, 215, 235); return wave(d, 12, nV, x, y, z); }, 160);

  // postsynaptic: dendritic shaft, the neck and the mushroom head of the spine, other spines
  const post = new Field();
  post.add([-700 - M, -2600 - M, -2600, 700 + M, -1300 + M, 2600], (x, y, z) => {
    const dx = x - sX(z), dy = y - sY(z), d = Math.sqrt(dx * dx + dy * dy) - sR(z);
    return wave(d, 10, nS, x, y, z);
  });
  post.add([-150 - M, NECK.bottom - 100 - M, -110 - M, 150 + M, NECK.top + 100 + M, 110 + M], (x, y, z) => {
    const yy = Math.min(NECK.top, Math.max(NECK.bottom, y));
    const t = neckT(yy), s = Math.sin(Math.PI * t), dx = x - 30 * s, dy = y - yy;
    return Math.sqrt(dx * dx + dy * dy + z * z) - (78 - 14 * s);
  }, 150);
  post.add([-380 - M, -660 - M, -360 - M, 380 + M, 0, 360 + M], (x, y, z) => {
    let d = ellipsoid(x, y - HEAD.c.y, z, HEAD.r * 1.035, HEAD.r, HEAD.r * 0.965);
    if (y < -60) d = wave(d, 10 * smooth01(-60, -220, y), nH, x, y, z);
    return smax(d, y + 10, 24);
  }, 90);

  // other spines of the same dendrite (~1 per µm): thin, mushroom, stubby and a filopodium
  const neighbors = [];
  const kinds = [['thin', -2150, 3.6], ['mushroom', -1650, -0.5], ['stubby', -1150, 4.2], ['thin', -620, -2.6],
    ['filopodium', 560, 3.9], ['mushroom', 1080, 0.35], ['thin', 1550, 2.2], ['stubby', 2050, -1.2]];
  for (const [kind, z, th] of kinds) {
    const [cx, cy] = shaftC(z), r = shaftR(z);
    const d = new V3(Math.cos(th), Math.sin(th), rng.range(-0.35, 0.35)).normalize();
    const base = new V3(cx + Math.cos(th) * (r - 60), cy + Math.sin(th) * (r - 60), z);
    const P = { thin: [rng.range(650, 900), 40, 34, [125, 165, 120]], mushroom: [rng.range(480, 620), 52, 46, [235, 160, 220]],
      stubby: [rng.range(160, 220), 150, 125, [175, 125, 170]], filopodium: [rng.range(1200, 1450), 36, 28, null] }[kind];
    const [len, r0, r1, head] = P;
    const u = new V3().crossVectors(d, Math.abs(d.z) < 0.9 ? new V3(0, 0, 1) : new V3(1, 0, 0)).normalize(), w = new V3().crossVectors(d, u);
    const nSeg = kind === 'filopodium' ? 5 : 3, pts = [base];
    for (let s = 1; s <= nSeg; s++) {
      const wig = s < nSeg || kind === 'filopodium' ? (kind === 'filopodium' ? 70 : 30) : 0;
      pts.push(base.clone().addScaledVector(d, len * s / nSeg).addScaledVector(u, rng.range(-wig, wig)).addScaledVector(w, rng.range(-wig, wig)));
    }
    const tip = pts[pts.length - 1], hc = head ? tip.clone().addScaledVector(d, head[1] * 0.7) : null;
    const segs = [];
    for (let s = 0; s < pts.length - 1; s++) segs.push([pts[s].toArray(), pts[s + 1].toArray(), r0 + (r1 - r0) * s / nSeg, r0 + (r1 - r0) * (s + 1) / nSeg]);
    const box = new THREE.Box3().setFromPoints(pts);
    if (hc) box.expandByPoint(hc);
    const pad = (head ? Math.max(...head) : r0) + M + 60;
    box.expandByScalar(pad);
    const f = (x, y, z) => {
      let v = 1e9;
      for (const [a, b, ra, rb] of segs) v = Math.min(v, cone(x, y, z, a, b, ra, rb));
      if (hc) {
        const px = x - hc.x, py = y - hc.y, pz = z - hc.z;
        v = smin(v, ellipsoid(px * u.x + py * u.y + pz * u.z, px * d.x + py * d.y + pz * d.z, px * w.x + py * w.y + pz * w.z, head[0], head[1], head[2]), 70);
      }
      return wave(v, 6, nP, x, y, z);
    };
    post.add([box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z], f, 90);
    neighbors.push({ kind, tip: hc || tip, dir: d });
  }
  const pb = new THREE.Box3();
  for (const c of post.comps) pb.union(new THREE.Box3(new V3(c.x0, c.y0, c.z0), new V3(c.x1, c.y1, c.z1)));
  return {
    pre, preBox: [-4400, -10, -560, 2800, 1000, 560], preCell: 14,
    post, postBox: [Math.max(pb.min.x, -2200), Math.max(pb.min.y, -3800), -2400, Math.min(pb.max.x, 2200), 0, 2400], postCell: 17,
    neighbors,
  };
}

// ------------------------------------------------------------------ geometry helpers
// inner leaflet of a membrane: the surface moved along its normals
function offsetGeo(geo, d) {
  if (!geo.attributes.position) return new THREE.BufferGeometry();
  const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
  return g;
}
export const ell = (rx, ry, rz, x, y, z, seg = 12) => new THREE.SphereGeometry(1, seg, Math.max(6, seg * 0.7 | 0)).scale(rx, ry, rz).translate(x, y, z);
export const cyl = (r, h, x, y, z, seg = 10) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z);
export function rodBetween(a, b, r, seg = 6) {
  const d = b.clone().sub(a), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1, true);
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new V3(1, 1, 1)));
  return g;
}
// merge parts into one geometry with a colour per part
export function mergeColored(parts) {
  const pos = [], nor = [], col = [], idx = [];
  let off = 0;
  for (const { geo, color } of parts) {
    const c = new THREE.Color(color), p = geo.attributes.position, n = geo.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
    if (geo.index) for (const v of geo.index.array) idx.push(v + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
class Helix extends THREE.Curve {
  constructor(r, pitch, L, phase) { super(); this.r = r; this.pitch = pitch; this.L = L; this.phase = phase; }
  getPoint(t, out = new V3()) { const y = t * this.L, a = this.phase + 2 * Math.PI * y / this.pitch; return out.set(this.r * Math.cos(a), y, this.r * Math.sin(a)); }
}

// ------------------------------------------------------------------ protein models (nm, local y up)
// AMPA / NMDA receptor: tetramer; transmembrane domain in the membrane (y -6..0), ligand-binding
// domains and the large amino-terminal domains rising ~11 nm into the cleft (the classic "Y").
function receptorGeo(nmda) {
  const P = [];
  const c1 = nmda ? 0x5a32b0 : 0xb8342e, c2 = nmda ? 0x8c62e0 : 0xe8664c, c3 = nmda ? 0xbca0ff : 0xffa585;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    P.push({ geo: cyl(1.35, 7.5, 1.55 * sx, -2.9, 1.55 * sz), color: c1 });
    P.push({ geo: cyl(0.55, 2.2, 1.9 * sx, 1.6, 1.6 * sz, 6), color: c1 });
    P.push({ geo: ell(2.15, 1.9, 2.0, 2.3 * sx, 3.4, 1.75 * sz), color: c2 });
    P.push({ geo: ell(nmda ? 2.4 : 2.0, 2.75, nmda ? 2.3 : 1.95, (nmda ? 4.3 : 3.5) * sx, 8.7, 1.55 * sz), color: c3 });
  }
  if (nmda) {
    P.push({ geo: ell(2.2, 1.6, 2.2, 0, -7.6, 0), color: 0x4a2890 });   // intracellular C-tail
    // glycine (or D-serine), the co-agonist, already bound to the two GluN1 subunits; glutamate binds the two GluN2 (NMDA_GLU)
    for (const [sx, sz] of [[1, -1], [-1, 1]]) P.push({ geo: ell(0.9, 0.9, 0.9, 2.9 * sx, 3.8, 3.2 * sz, 8), color: 0x7af0c0 });
  }
  return mergeColored(P);
}
// GABA-A receptor: five subunits around a Cl- channel; ~11 nm tall and ~7 nm wide, of which ~6 nm above the
// membrane. GABA binds at two of the five interfaces, those between a beta and an alpha subunit.
const CL_COLOR = [0.72, 0.52, 1.0];
const GABA_SITES = [0.5, 2.5].map(k => { const a = k * Math.PI * 2 / 5; return [Math.cos(a) * 1.35, Math.sin(a) * 1.75]; });   // times (2.6, 2.0), see buildPostsynaptic
function gabaAGeo() {
  const P = [], cols = [0x2f9ab8, 0x46b8c8, 0x2f9ab8, 0x46b8c8, 0x8ad8d0];   // beta, alpha, beta, alpha, gamma
  cols.forEach((color, k) => {
    const a = k * Math.PI * 2 / 5, c = Math.cos(a), s = Math.sin(a);
    P.push({ geo: cyl(1.15, 6.5, c * 1.9, -2.9, s * 1.9, 7), color });
    P.push({ geo: ell(1.5, 3.2, 1.5, c * 2.35, 3.2, s * 2.35, 9), color });
  });
  return mergeColored(P);
}
// voltage-gated Ca2+ channel (Cav2): four domains around the pore, alpha2-delta outside, beta inside
function caChannelGeo() {
  const P = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    for (let h = 0; h < 3; h++) {
      const b = a + (h - 1) * 0.42, r = 2.4 + (h === 1 ? 0.5 : 0);
      P.push({ geo: cyl(0.75, 7.6, Math.cos(b) * r, 2.6, Math.sin(b) * r, 7), color: h === 1 ? 0x2f9a58 : 0x48c070 });
    }
  }
  P.push({ geo: ell(3.3, 2.3, 3.0, 2.2, -2.8, 0.6), color: 0x8fdc8a });   // alpha2-delta (extracellular)
  P.push({ geo: ell(2.6, 2.0, 2.6, -0.6, 8.8, 0.4), color: 0x2a7a48 });   // beta subunit (cytoplasm)
  return mergeColored(P);
}
// voltage-gated Na+ channel on the axon (for the travelling action potential)
function naChannelGeo() {
  const P = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2;
    P.push({ geo: cyl(1.1, 7, Math.cos(a) * 2.3, 2.6, Math.sin(a) * 2.3, 7), color: 0x3a78d8 });
  }
  P.push({ geo: ell(2.8, 1.6, 2.8, 0, -1.4, 0), color: 0x6aa0f0 });
  return mergeColored(P);
}
// SNARE complex: four-helix bundle (syntaxin, two SNAP-25 helices, synaptobrevin), drawn 10 nm long
// to bridge the gap under a docked vesicle (the full core complex is ~12 nm, Takamori et al. 2006)
function snareGeo() {
  const P = [];
  const cols = [0xe04848, 0x58c060, 0x58c060, 0x4a86e8];
  for (let k = 0; k < 4; k++) P.push({ geo: new THREE.TubeGeometry(new Helix(0.85, 6.5, 10, k * Math.PI / 2), 28, 0.42, 6, false), color: cols[k] });
  P.push({ geo: ell(1.5, 2.2, 1.4, 1.8, 1.4, 0), color: 0xc03838 });   // syntaxin Habc domain near the membrane
  return mergeColored(P);
}
// synaptotagmin: two C2 domains on a short linker
function sytGeo() {
  return mergeColored([
    { geo: cyl(0.35, 2.5, 0, 1.2, 0, 5), color: 0xd08020 },
    { geo: ell(1.4, 2.0, 1.3, 0, -1.2, 0), color: 0xf0a030 },
    { geo: ell(1.4, 2.0, 1.3, 1.9, -2.6, 0.6), color: 0xffc050 },
  ]);
}
// active zone scaffold (RIM, Munc13, ELKS, Bassoon): a tall dense projection
function scaffoldGeo() {
  return mergeColored([
    { geo: ell(5.5, 4, 5.5, 0, 3, 0), color: 0x4c5c98 },
    { geo: ell(4.2, 9, 4.2, 0.5, 13, 0.3), color: 0x5a6cb0 },
    { geo: ell(3.2, 8, 3.2, -0.8, 27, 0.2), color: 0x6f80c4 },
    { geo: ell(2.4, 6, 2.4, 0.6, 39, -0.5), color: 0x8a9ad6 },
  ]);
}
// neurexin (presynaptic) bound to neuroligin (postsynaptic) across the cleft; local y from -10 to +10
function adhesionGeo() {
  return mergeColored([
    { geo: ell(2.0, 2.6, 1.8, -1.3, -6.5, 0), color: 0x2aa8a0 },
    { geo: ell(2.0, 2.6, 1.8, 1.3, -6.5, 0), color: 0x34c0b6 },
    { geo: cyl(0.5, 3, 0, -9, 0, 5), color: 0x2aa8a0 },
    { geo: ell(1.6, 1.6, 1.6, 0, -2.4, 0), color: 0x9a6ad8 },
    { geo: ell(1.3, 1.3, 1.3, 0.4, 0.6, 0.3), color: 0x8a5ac8 },
    { geo: ell(1.3, 1.3, 1.3, -0.3, 3.4, -0.2), color: 0x8a5ac8 },
    { geo: cyl(0.45, 6, 0, 7, 0, 5), color: 0x8a5ac8 },
  ]);
}
// metabotropic glutamate receptor, a dimer: in each half 7 transmembrane helices and a "Venus flytrap"
// domain (two lobes) on a cysteine-rich stalk, the two flytraps side by side; one G protein below
function mglurGeo() {
  const P = [];
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) { const a = k * Math.PI * 2 / 7; P.push({ geo: cyl(0.75, 6.5, s * 2.9 + Math.cos(a) * 2.0, -3, Math.sin(a) * 2.0, 7), color: s < 0 ? 0x2a88c8 : 0x2478b4 }); }
    P.push({ geo: rodBetween(new V3(s * 2.9, 0.2, 0), new V3(s * 2.3, 5, 0), 0.8, 7), color: 0x2a88c8 });
    P.push({ geo: ell(2.2, 2.3, 2.4, s * 2.1, 6.6, 0.6 * s), color: s < 0 ? 0x46b0e8 : 0x3aa0d8 });
    P.push({ geo: ell(2.4, 2.3, 2.5, s * 2.5, 10.2, -0.6 * s), color: s < 0 ? 0x6ac6f0 : 0x5cbae6 });
  }
  P.push({ geo: ell(2.4, 1.8, 2.2, -2.4, -8.6, 0), color: 0xe8a040 });   // G alpha
  P.push({ geo: ell(1.9, 1.7, 1.9, 0.6, -9.2, 1.1), color: 0x9098a8 }); // G beta
  P.push({ geo: ell(0.9, 0.9, 0.9, 1.8, -7.8, 1.6), color: 0xb0b8c8 }); // G gamma
  return mergeColored(P);
}
// excitatory amino acid transporter (EAAT) of the astrocyte: trimer
function eaatGeo() {
  const P = [];
  for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; P.push({ geo: ell(2.0, 3.6, 2.0, Math.cos(a) * 2.3, 0, Math.sin(a) * 2.3), color: k ? 0x3cc08c : 0x58d8a4 }); }
  return mergeColored(P);
}
// CaMKII holoenzyme: dodecameric hub (two rings of six) with twelve kinase domains around it
function camkiiGeo() {
  const P = [];
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3;
    for (const s of [-1, 1]) P.push({ geo: ell(2.0, 1.7, 2.0, Math.cos(a + (s > 0 ? 0.52 : 0)) * 4.6, s * 1.7, Math.sin(a + (s > 0 ? 0.52 : 0)) * 4.6, 8), color: 0xe0b040 });
  }
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6 + 0.26, y = (k % 2 ? 1 : -1) * 3.2;
    const kd = new V3(Math.cos(a) * 11, y, Math.sin(a) * 11);
    P.push({ geo: ell(2.6, 2.2, 2.6, kd.x, kd.y, kd.z, 9), color: 0xf08a30 });
    P.push({ geo: rodBetween(new V3(Math.cos(a) * 5.5, y * 0.4, Math.sin(a) * 5.5), kd, 0.4, 5), color: 0xc87028 });
  }
  return mergeColored(P);
}
// Clathrin cage around an endocytic bud: 28 triskelia, one at each corner, in 12 pentagons and 4
// hexagons (the smallest cage that clathrin forms, "mini-coat"), with edges of ~18 nm. It is the dual
// of a truncated tetrahedron with a point over each of its hexagons.
function clathrinGeo(r) {
  const v = [], tri = [];
  for (const [a, b, c] of [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]]) v.push(new V3(3 * a, b, c), new V3(a, 3 * b, c), new V3(a, b, 3 * c));
  for (let k = 0; k < 4; k++) {
    tri.push([k * 3, k * 3 + 1, k * 3 + 2]);                       // a cut corner of the tetrahedron
    const axis = v[k * 3].clone().add(v[k * 3 + 1]).add(v[k * 3 + 2]).normalize().negate();   // the hexagon opposite to it
    const ring = v.slice(0, 12).map((p, i) => i).filter(i => v[i].dot(axis) > 1), u = v[ring[0]].clone().projectOnPlane(axis).normalize(), w = new V3().crossVectors(axis, u);
    const ang = (i) => Math.atan2(v[i].dot(w), v[i].dot(u));
    ring.sort((i, j) => ang(i) - ang(j));
    const top = v.push(axis.clone()) - 1;
    ring.forEach((i, n) => tri.push([i, ring[(n + 1) % ring.length], top]));
  }
  for (const p of v) p.normalize();
  const node = tri.map(t => v[t[0]].clone().add(v[t[1]]).add(v[t[2]]).setLength(r)), P = [];
  for (const p of node) P.push({ geo: ell(1.9, 1.9, 1.9, p.x, p.y, p.z, 6), color: 0xf2e08e });
  for (let i = 0; i < tri.length; i++) for (let j = i + 1; j < tri.length; j++) {
    if (tri[i].filter(x => tri[j].includes(x)).length === 2) P.push({ geo: rodBetween(node[i], node[j], 0.9, 5), color: 0xe6d27a });
  }
  return mergeColored(P);
}

// ------------------------------------------------------------------ materials
const MEM_VS = /* glsl */`
  varying vec3 vObj; varying vec3 vNo; varying vec3 vG; varying vec3 vN; varying vec3 vV;
  void main() {
    mat4 im = mat4(1.0);
    #ifdef USE_INSTANCING
      im = instanceMatrix;
    #endif
    vObj = position; vNo = normal;
    vec4 wp = modelMatrix * im * vec4(position, 1.0);
    vG = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vV = -mv.xyz;
    vN = normalize(normalMatrix * mat3(im) * normal);
    gl_Position = projectionMatrix * mv;
  }`;
// Lipid bilayer: translucent, brighter at grazing angles, and up close the polar heads of the
// phospholipids appear as a packed layer of beads (hexagonal lattice, ~1 nm).
const MEM_FS = /* glsl */`
  uniform vec3 uColor; uniform vec3 uRim; uniform vec3 uGlow;
  uniform float uOpacity; uniform float uKind; uniform float uBead; uniform float uCut;
  uniform float uFront; uniform float uFrontPost; uniform float uAmp; uniform float uAmpPost; uniform float uAmpSide;
  varying vec3 vObj; varying vec3 vNo; varying vec3 vG; varying vec3 vN; varying vec3 vV;
  float beads(vec2 p) {
    vec2 q = p / uBead;
    const vec2 S = vec2(1.0, 1.7320508);
    vec2 a = mod(q, S) - 0.5 * S, b = mod(q + 0.5 * S, S) - 0.5 * S;
    vec2 c = dot(a, a) < dot(b, b) ? a : b;
    return sqrt(max(0.0, 1.0 - dot(c, c) / 0.2));
  }
  // depolarisation: the action potential along the axon and over the bouton; the EPSP spreading
  // from the PSD down the spine neck
  float depol() {
    if (uKind < 0.5) {
      float s = vG.x + 2300.0 + max(0.0, 560.0 - vG.y) * 0.6;
      return uAmp * (exp(-pow((s - uFront) / 260.0, 2.0)) + 0.35 * step(s, uFront) * exp(-(uFront - s) / 1400.0));
    }
    if (uKind > 3.5) return uAmpSide;                       // the terminal beside it (thalamus)
    if (uKind < 1.5) {
      float s = length(vG.xz) * 0.5 + max(0.0, -vG.y - 10.0);
      return uAmpPost * (exp(-pow((s - uFrontPost) / 180.0, 2.0)) + 0.45 * step(s, uFrontPost) * exp(-(uFrontPost - s) / 900.0));
    }
    return 0.0;
  }
  void main() {
    if (vObj.y < uCut) discard;
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(vV);
    float ndv = abs(dot(n, v)), fres = pow(1.0 - ndv, 2.2);
    float px = length(fwidth(vObj));
    float k = 1.0 - smoothstep(0.12, 0.35, px / uBead);
    float h = 0.62;
    if (k > 0.0) {
      vec3 w = pow(abs(normalize(vNo)), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-5);
      float hb = beads(vObj.yz) * w.x + beads(vObj.xz) * w.y + beads(vObj.xy) * w.z;
      h = mix(0.62, hb, k);
    }
    vec3 L = normalize(vec3(0.35, 0.55, 0.75));
    float dif = 0.5 + 0.5 * max(dot(n, L), 0.0);
    vec3 col = uColor * dif * (0.55 + 0.7 * h) + uRim * fres + vec3(0.3) * pow(h, 8.0) * k;
    float dp = depol();
    col += uGlow * dp;
    float a = uOpacity * (0.4 + 1.1 * fres) * (0.8 + 0.45 * h * k) + 0.25 * dp;
    gl_FragColor = vec4(col, clamp(a, 0.0, 0.95));
    #include <colorspace_fragment>
  }`;

// Self-lit spheres (ions, transmitter, open pores): colour per instance, a minimum on-screen size.
const GLOW_VS = /* glsl */`
  uniform float uMinR;
  varying vec3 vC; varying vec3 vN; varying vec3 vV; varying float vDepth;
  void main() {
    vec3 c = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      c = instanceColor;
    #endif
    vC = c;
    mat4 im = mat4(1.0);
    #ifdef USE_INSTANCING
      im = instanceMatrix;
    #endif
    float s = length(im[0].xyz);
    float k = s > 1e-6 ? max(1.0, uMinR / s) : 1.0;
    vec4 wp = modelMatrix * vec4(im[3].xyz + mat3(im) * position * k, 1.0);
    vec4 mv = viewMatrix * wp;
    vV = -mv.xyz; vDepth = -mv.z;
    vN = normalize(normalMatrix * mat3(im) * normal);
    gl_Position = projectionMatrix * mv;
  }`;
const GLOW_FS = /* glsl */`
  uniform float uNear;
  varying vec3 vC; varying vec3 vN; varying vec3 vV; varying float vDepth;
  void main() {
    // molecules right in front of the camera would look huge: dissolve them (dithered)
    if (uNear > 0.0) {
      float k = smoothstep(uNear * 0.35, uNear, vDepth);
      float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      if (n > k) discard;
    }
    float ndv = abs(dot(normalize(vN), normalize(vV)));
    vec3 col = vC * (0.35 + 0.9 * pow(ndv, 0.8)) + vC * 0.3 * pow(1.0 - ndv, 2.0);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;
const glowMaterial = () => new THREE.ShaderMaterial({ uniforms: { uMinR: { value: 0 }, uNear: { value: 0 } }, vertexShader: GLOW_VS, fragmentShader: GLOW_FS });

// ------------------------------------------------------------------ the synapse on a spine
// cytoskeleton and reticulum of the spine
function spineInside(scene, g, rng) {
  const m4 = new THREE.Matrix4();
  // actin cytoskeleton: double-helical filaments, longitudinal in the neck, branched in the head
  const fil = [];
  for (let i = 0; i < 9; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(0, 45);
    fil.push([new V3(Math.cos(a) * r, -1500, Math.sin(a) * r), new V3(Math.cos(a) * r * 0.7 + rng.range(-15, 15), -640, Math.sin(a) * r * 0.7 + rng.range(-15, 15)), true]);
  }
  const inHead = (p) => p.distanceTo(HEAD.c) < HEAD.r - 25 && p.y < -70;
  for (let i = 0; i < 22; i++) {
    let a; do { a = HEAD.c.clone().add(rng.unit().multiplyScalar(rng.range(0, HEAD.r - 40))); } while (!inHead(a));
    const d = rng.unit(), L = rng.range(90, 230);
    let b = a.clone().addScaledVector(d, L);
    for (let k = 0; k < 20 && !inHead(b); k++) b.lerp(a, 0.2);
    if (a.distanceTo(b) > 30) fil.push([a, b]);
  }
  const actin = [];
  for (const [a, b, neck] of fil) {
    const ax = b.clone().sub(a), L = ax.length(); ax.normalize();
    const u = new V3().crossVectors(ax, Math.abs(ax.y) < 0.9 ? UP : new V3(1, 0, 0)).normalize(), w = new V3().crossVectors(ax, u);
    for (let s = 0, k = 0; s < L; s += 2.75, k++) {
      const th = k * 2.9;   // ~166 degrees per subunit: two intertwined strands
      const q = a.clone().addScaledVector(ax, s).addScaledVector(u, Math.cos(th) * 2.0).addScaledVector(w, Math.sin(th) * 2.0);
      if (neck) q.x += neckX(q.y);
      actin.push(q);
    }
  }
  const act = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.6, 0), new THREE.MeshStandardMaterial({ roughness: 0.55 }), actin.length);
  actin.forEach((p, i) => { act.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)); act.setColorAt(i, new THREE.Color().setHSL(0.0, 0.6, 0.38 + rng.range(-0.05, 0.06))); });
  g.add(act);

  // spine apparatus: stacked cisterns of smooth endoplasmic reticulum
  const er = scene.membrane(0x60c8d8, { rim: 0xb0f0ff, opacity: 0.38, bead: 1.1 });
  for (let k = 0; k < 4; k++) {
    const disc = new THREE.Mesh(ell(52 - k * 4, 7, 48 - k * 3, rng.range(-12, 12), -640 - k * 34, rng.range(-12, 12), 28), er);
    disc.rotation.set(rng.range(-0.15, 0.15), 0, rng.range(-0.15, 0.15));
    g.add(disc);
  }
}

// What a kind of synapse sets. zones: centres (x, z) of the active zones, on the flat face of the contact, and
// zoneR, their radius; dockAt: distance of the nth docked vesicle to the centre of its zone; reserve: how many
// vesicles in all, and where; receptors: [kind, how many per zone, within which radius]; spread: a distance
// from the centre of the contact, over which the transmitter stays between the two membranes up to
// contactR and is taken up beyond rimR; turn: from the frame of the scene to that of the micro scene.
export const SPINE = {
  shapes: buildShapes, steps: STEPS,
  axonY: AXON_Y, axonC, axonR, axonTubules: [[-2600, -380], [380, 1900]], naX: [[-3600, -560, 40], [620, 2500, 14]],
  shaftTubules: { list: [[-170, 70], [150, -90], [40, 190]], from: -1100, to: 1100, at: (z, dx, dy, u, v) => { const [cx, cy] = shaftC(z); return new V3(cx + dx + u, cy + dy + v, z); } },
  mitos: () => [
    { c: new V3(150, 600, 60), rot: new THREE.Euler(0.2, 0.3, 1.31) },
    { c: new V3(-120, 650, -150), rot: new THREE.Euler(-0.3, 0.2, -1.1) },
  ],
  mitoColors: [0xf08a7a, 0xd85a5a, 0xff7a70],
  zones: [[0, 0]], zoneR: AZ_R, docked: 10, fuse: 3, dockAt: (n, rng) => (n < 4 ? rng.range(10, 70) : rng.range(70, AZ_R - 10)),
  reserve: { n: 200, x: 520, y: 640, z: 470, clear: 300 }, dots: 14, vesicleDetail: [28, 20],
  scaffolds: 14, adhesions: 18, adhesionR: [15, 40],
  transmitter: [1.0, 0.62, 0.12], pool: 720, perFrame: 9,
  receptors: [['NMDA', 11, AZ_R * 0.6], ['AMPA', 34, AZ_R - 8]], camkii: 7, zoneIons: 1,
  spread: (x, z) => Math.hypot(x, z), contactR: AZ_R + 60, rimR: 560,
  // how many of the three vesicles fuse: shares chosen to show that it varies, not measured
  release: (rng) => { const x = rng.next(), n = x < 0.2 ? 0 : x < 0.6 ? 1 : x < 0.88 ? 2 : 3; return [n > 0, n > 1, n > 2]; },
  firstRelease: [true, true, false],
  // endocytosis at the edge of the active zone
  pits: (shape) => [0.5, 2.6, 4.5].map((phi) => {
    const th = 0.72, n = new V3();
    const p = BOUTON.c.clone().add(new V3(Math.sin(th) * Math.cos(phi) * BOUTON.sx, -Math.cos(th), Math.sin(th) * Math.sin(phi)).multiplyScalar(BOUTON.r));
    shape.pre.project(p, n);
    return { p, n };
  }),
  // metabotropic receptors in the perisynaptic annulus (on the curved part of the spine head)
  perisynaptic: (shape) => Array.from({ length: 8 }, (_, i) => {
    const phi = i / 8 * Math.PI * 2 + 0.2, th = Math.asin((AZ_R + 62) / HEAD.r);
    const n = new V3(Math.sin(th) * Math.cos(phi), Math.cos(th), Math.sin(th) * Math.sin(phi)), p = HEAD.c.clone().addScaledVector(n, HEAD.r);
    shape.post.project(p, n);
    return { p, n };
  }),
  // perisynaptic astrocyte process (tripartite synapse), a piece of a ring around the contact
  buildGlia(scene, g) {
    const geo = new THREE.TorusGeometry(720, 150, 32, 96, Math.PI * 1.3).rotateX(Math.PI / 2).rotateY(Math.PI * 0.35).translate(0, -20, 0);
    scene.bilayer(g, geo, scene.gliaMat);
  },
  transporters(scene, rng) {
    const A = { R: 720, r: 150, y: -20, a0: Math.PI * 0.35, span: Math.PI * 1.3 }, out = [];
    for (let i = 0; i < 30; i++) {
      // the torus (rotateX(pi/2), then rotateY(a0)) puts its ring parameter t at the angle t - a0
      // in the xz plane; v near pi is the inner side of the tube, the one that faces the synapse
      const t = rng.range(0.05, 0.95) * A.span, phi = t - A.a0, v = Math.PI + rng.range(-1.1, 1.1);
      const ring = new V3(Math.cos(phi), 0, Math.sin(phi));
      const n = ring.clone().multiplyScalar(Math.cos(v)).add(new V3(0, -Math.sin(v), 0)).normalize();
      out.push({ p: ring.clone().multiplyScalar(A.R).add(new V3(0, A.y, 0)).addScaledVector(n, A.r), n });
    }
    return out;
  },
  // ions stay inside the spine head and the neck
  confine: (p, v) => {
    const dc = p.distanceTo(HEAD.c);
    if (p.y > -10 - MEM - 1) { p.y = -10 - MEM - 1; v.y = -Math.abs(v.y); }
    if (p.y > -640 && dc > HEAD.r - 10) { p.sub(HEAD.c).multiplyScalar((HEAD.r - 10) / dc).add(HEAD.c); v.multiplyScalar(-0.5); }
  },
  dendMitos: (mr) => [[-1350, -180, -170, 900], [950, 200, 120, 760]].map(([z, dx, dy, len]) => {
    const [cx, cy] = shaftC(z);
    return { p: new V3(cx + dx, cy + dy, z), len, rot: () => new THREE.Euler(Math.PI / 2, 0, mr.range(0, 6.28)) };
  }),
  buildInside: spineInside,
  labels: (s) => [
    { text: tr('Botão pré-sináptico (terminal do axônio)'), pos: new V3(-640, 900, 0), minL: -7.6, maxL: -5.4 },
    { text: tr('Vesículas sinápticas (~40 nm) cheias de glutamato'), pos: new V3(-330, 320, 0), minL: -7.0, maxL: -5.6 },
    { text: tr('Mitocôndria (produz ATP)'), pos: new V3(330, 700, 60), minL: -7.0, maxL: -5.6 },
    { text: tr('Microtúbulos (transporte axonal)'), pos: new V3(-1000, AXON_Y + 40, 0), minL: -6.9, maxL: -5.6 },
    { text: tr('Zona ativa: canais de Ca²⁺, SNAREs'), pos: new V3(120, 70, 0), minL: -7.6, maxL: -6.0 },
    { text: tr('Fenda sináptica (~20 nm)'), pos: new V3(-330, 0, 0), minL: -7.6, maxL: -5.8 },
    { text: tr('Membrana: bicamada de fosfolipídios'), pos: new V3(0, 13, -205), minL: -7.6, maxL: -6.7 },
    { text: tr('Receptores AMPA (vermelho) e NMDA (roxo)'), pos: new V3(-60, -6, 0), minL: -7.6, maxL: -6.3, only: 'cortex' },
    { text: tr('Receptores AMPA'), pos: new V3(-60, -6, 0), minL: -7.6, maxL: -6.3, only: 'cerebellum' },
    { text: tr('Densidade pós-sináptica (PSD-95, Homer, Shank)'), pos: new V3(-190, -45, 0), minL: -7.3, maxL: -6.1 },
    { text: tr('CaMKII'), pos: s.camkiiPos[0].clone().add(new V3(0, -14, 0)), minL: -7.4, maxL: -6.3, only: 'cortex' },
    { text: tr('Neurexina–neuroligina (adesão)'), pos: s.adhesionPos[0].clone(), minL: -7.6, maxL: -6.6 },
    { text: tr('Receptor metabotrópico (mGluR)'), pos: s.periPos[0].p.clone(), minL: -7.6, maxL: -6.5 },
    { text: tr('Endocitose (clatrina)'), pos: s.pits[0].p.clone(), minL: -7.3, maxL: -6.0 },
    { text: tr('Espinho dendrítico'), pos: new V3(390, -420, 0), minL: -7.0, maxL: -5.4 },
    { text: tr('Actina (citoesqueleto do espinho)'), pos: new V3(80, -900, 40), minL: -6.8, maxL: -5.7 },
    { text: tr('Aparelho do espinho (retículo endoplasmático)'), pos: new V3(-80, -700, 0), minL: -6.9, maxL: -5.8 },
    { text: tr('Dendrito do neurônio em foco'), pos: new V3(0, -1500, 600), minL: -6.6, maxL: -5.3 },
    { text: tr('Outros espinhos do dendrito: fino, cogumelo, atarracado, filopódio'), pos: s.shape.neighbors[5].tip.clone(), minL: -6.4, maxL: -5.3 },
    { text: tr('Mitocôndria do dendrito'), pos: s.dendMitos[1].clone().add(new V3(0, -60, 0)), minL: -6.6, maxL: -5.6 },
    { text: tr('Axônio amielínico: segue até o próximo botão'), pos: new V3(-3200, AXON_Y + 260, 0), minL: -6.6, maxL: -5.3 },
    { text: tr('Astrócito (sinapse tripartite): transportadores EAAT'), pos: new V3(-650, -40, 400), minL: -7.0, maxL: -5.5 },
  ],
};

// ------------------------------------------------------------------ the scene
export class SynapseScene {
  constructor(spec = SPINE) {
    this.spec = spec;
    this.turn = spec.turn ?? NO_TURN;
    this.unit = 1e-9;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020308);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1e6);
    this.scene.add(this.camera);
    this.scene.add(new THREE.HemisphereLight(0xe0ecff, 0x302018, 1.25));
    const head = new THREE.DirectionalLight(0xffffff, 1.9);
    head.position.set(0.3, 0.6, 1);
    this.camera.add(head);
    this.tau = -1;            // time since the last action potential (s); < 0 = idle
    this.auto = true;
    this.lastFire = -10;
    this.time = 0;
    const rng = this.rng = new Rng(42);
    const g = this.group = new THREE.Group();
    this.scene.add(g);

    // shared animation uniforms of the membranes
    this.U = { front: { value: -1e4 }, frontPost: { value: -1e4 }, amp: { value: 0 }, ampPost: { value: 0 }, ampSide: { value: 0 } };
    this.buildMembranes(g);
    this.buildPresynaptic(g, rng);
    this.buildCleft(g, rng);
    this.buildPostsynaptic(g, rng);
    this.buildParticles(g);

    this.labelsSpec = spec.labels(this);
    this.setTissue('cortex');
    this.update(0, 0, 800);
    this.started = true;
  }

  /** 'cortex': the typical excitatory synapse on a spine; 'cerebellum': parallel fibre on a Purkinje cell, without NMDA receptors (nor their Mg²⁺ and CaMKII). */
  setTissue(kind) {
    if (this.tissue === kind) return;
    this.tissue = kind;
    const nmda = kind !== 'cerebellum' && this.nmdaList.length > 0;
    for (const m of [this.nmdaMesh, this.camkii, this.P.mg.mesh]) if (m) m.visible = nmda;
    for (const s of this.allSites) s.off = s.r.kind === 'NMDA' && !nmda;
    for (const l of this.labelsSpec) l.off = !!l.only && l.only !== kind;
  }
  get steps() { return this.tissue === 'cerebellum' ? STEPS_CEREBELLUM : this.spec.steps; }

  // The membranes take ~0.8 s to build (marching over a distance field). The app has them built
  // when the page would otherwise wait (buildSurfacesIdle: during the brain download, or at idle
  // moments), in slices of ~10 ms. If the synapse comes into view first, update() builds the rest.
  buildSurfaces() {
    while (this.surfaces?.length) this.advanceSurfaces(Infinity);
    this.surfaces = null;
  }
  // Works on the first pending membrane for up to `ms`; true when none is left.
  advanceSurfaces(ms) {
    const t0 = performance.now();
    while (this.surfaces?.length) {
      const s = this.surfaces[0];
      const [[outer, inner], field, box, h] = s;
      s.steps ??= surfaceNetSteps(field, box, h);
      let r;
      do r = s.steps.next(); while (!r.done && performance.now() - t0 < ms);
      if (!r.done) return false;
      outer.geometry.dispose(); inner.geometry.dispose();
      outer.geometry = r.value; inner.geometry = offsetGeo(r.value, -MEM);
      this.surfaces.shift();
      if (performance.now() - t0 >= ms) break;
    }
    if (!this.surfaces?.length) { this.surfaces = null; return true; }
    return false;
  }
  buildSurfacesIdle(idle) {
    const step = () => { if (!this.advanceSurfaces(10)) idle(step); };
    idle(step);
  }

  // ---------------------------------------------------------------- membranes and organelles
  membrane(color, { rim = 0x9fc8ff, glow = 0x000000, opacity = 0.32, kind = 3, bead = 1.0 } = {}) {
    const U = this.U;
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) }, uRim: { value: new THREE.Color(rim) }, uGlow: { value: new THREE.Color(glow) },
        uOpacity: { value: opacity }, uKind: { value: kind }, uBead: { value: bead }, uCut: { value: -1e9 },
        uFront: U.front, uFrontPost: U.frontPost, uAmp: U.amp, uAmpPost: U.ampPost, uAmpSide: U.ampSide,
      },
      vertexShader: MEM_VS, fragmentShader: MEM_FS,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
  }
  bilayer(group, geo, mat, matIn, order = 0) {
    const o = new THREE.Mesh(geo, mat), i = new THREE.Mesh(offsetGeo(geo, -MEM), matIn || mat);
    o.renderOrder = i.renderOrder = order;
    group.add(o, i);
    return [o, i];
  }

  buildMembranes(g) {
    // presynaptic: bouton on an axon running along x
    const pre = this.membrane(0x5a9ae8, { rim: 0x9cc8ff, glow: 0x80b8ff, kind: 0 });
    const preIn = this.membrane(0x3f78c8, { rim: 0x6a98d8, glow: 0x80b8ff, kind: 0, opacity: 0.26 });
    // one continuous surface per cell: axon + bouton + next varicosity; dendrite + spines
    const S = this.shape = this.spec.shapes(new Rng(7));
    // the meshes take ~0.8 s to build: they are made after start-up (buildSurfacesIdle); until then
    // the membranes are empty
    this.surfaces = [[this.bilayer(g, new THREE.BufferGeometry(), pre, preIn), S.pre, S.preBox, S.preCell]];
    // postsynaptic: spine head, neck, dendritic shaft and the neighbouring spines
    const glow = this.spec.postGlow ?? 0xffa040;
    const post = this.membrane(0xe8a060, { rim: 0xffd0a0, glow, kind: 1 });
    const postIn = this.membrane(0xc8783c, { rim: 0xe0a070, glow, kind: 1, opacity: 0.26 });
    this.surfaces.push([this.bilayer(g, new THREE.BufferGeometry(), post, postIn), S.post, S.postBox, S.postCell]);
    // other cells around the synapse
    for (const o of S.others ?? []) {
      const m = this.membrane(o.color, o), mi = this.membrane(o.colorIn ?? o.color, { ...o, opacity: 0.2 });
      this.surfaces.push([this.bilayer(g, new THREE.BufferGeometry(), m, mi), o.field, o.box, o.cell]);
    }
    this.gliaMat = this.membrane(0x3aa080, { rim: 0x60c8a8, kind: 2, opacity: 0.1 });
    this.spec.buildGlia?.(this, g);
  }

  buildPresynaptic(g, rng) {
    const S = this.spec, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new V3(1, 1, 1);
    // mitochondria: outer membrane, inner membrane and folded cristae
    this.mitos = S.mitos(this.shape);
    const [cOut, cIn, cCr] = S.mitoColors;
    const outer = this.membrane(cOut, { rim: 0xffc0b0, opacity: 0.3 });
    const inner = this.membrane(cIn, { rim: 0xff9a90, opacity: 0.22 });
    const crista = this.membrane(cCr, { rim: 0xffb0a0, opacity: 0.42, bead: 1.2 });
    this.mitoMats = { outer, inner, crista };
    const cristaeGeo = (() => {
      const parts = [];
      for (let k = -4; k <= 4; k++) {
        const e = ell(62 + rng.range(-8, 8), 5, 56 + rng.range(-8, 8), rng.range(-10, 10), k * 44 + rng.range(-8, 8), rng.range(-8, 8), 20);
        e.rotateX(rng.range(-0.25, 0.25)).rotateZ(rng.range(-0.25, 0.25));
        parts.push({ geo: e, color: 0xffffff });
      }
      return mergeColored(parts);
    })();
    for (const mi of this.mitos) {
      const mg = new THREE.Group();
      mg.position.copy(mi.c); mg.rotation.copy(mi.rot);
      this.bilayer(mg, new THREE.CapsuleGeometry(82, 300, 16, 40), outer);
      mg.add(new THREE.Mesh(new THREE.CapsuleGeometry(70, 290, 16, 40), inner));
      mg.add(new THREE.Mesh(cristaeGeo, crista));
      g.add(mg);
      mg.updateMatrix();
      const dir = UP.clone().applyEuler(mi.rot);
      mi.a = mi.c.clone().addScaledVector(dir, -150); mi.b = mi.c.clone().addScaledVector(dir, 150);
    }
    const segDist = (p, a, b) => { const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq())); return p.distanceTo(a.clone().addScaledVector(ab, t)); };
    const inBouton = (p, margin) => p.y > 10 + margin && this.shape.pre.eval(p.x, p.y, p.z) < -margin;

    // microtubules in the axon: 13 protofilaments of alternating alpha/beta tubulin
    const mtBeads = [];
    for (const [dy, dz] of [[-38, 30], [42, 22], [0, -44]]) {
      for (const [xa, xb] of S.axonTubules) for (let x = xa; x < xb; x += 4) {
        const j = Math.round((x - S.axonTubules[0][0]) / 4), [cy, cz] = S.axonC(x);
        for (let p = 0; p < 13; p++) {
          const a = p * Math.PI * 2 / 13;
          mtBeads.push({ p: new V3(x + p * 0.7, cy + dy + Math.cos(a) * 11.5, cz + dz + Math.sin(a) * 11.5), beta: j % 2 });
        }
      }
    }
    // microtubules in the dendritic shaft
    const D = S.shaftTubules;
    for (const [d1, d2] of D.list) {
      for (let s = D.from; s < D.to; s += 4) {
        const j = Math.round((s - D.from) / 4);
        for (let p = 0; p < 13; p++) {
          const a = p * Math.PI * 2 / 13;
          mtBeads.push({ p: D.at(s + p * 0.7, d1, d2, Math.cos(a) * 11.5, Math.sin(a) * 11.5), beta: j % 2 });
        }
      }
    }
    const mt = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.3, 0), new THREE.MeshStandardMaterial({ roughness: 0.5 }), mtBeads.length);
    const ca = new THREE.Color(0x86d0a6), cb = new THREE.Color(0x5aa884);
    mtBeads.forEach((b, i) => { mt.setMatrixAt(i, m4.makeTranslation(b.p.x, b.p.y, b.p.z)); mt.setColorAt(i, b.beta ? cb : ca); });
    g.add(mt);

    // docked vesicles at the active zone and the reserve pool
    this.vesicles = [];
    const VR = 20, DOCK_Y = 10 + MEM + VR + 7;
    const docked = [], zones = S.zones;
    zones.forEach(([zx, zz], zone) => {
      const here = [];
      while (here.length < S.docked) {
        const a = rng.range(0, Math.PI * 2), r = S.dockAt(here.length, rng);
        const p = new V3(zx + Math.cos(a) * r, DOCK_Y, zz + Math.sin(a) * r);
        if (here.every(d => d.distanceTo(p) > 2 * VR + 6)) here.push(p);
      }
      here.sort((a, b) => Math.hypot(a.x - zx, a.z - zz) - Math.hypot(b.x - zx, b.z - zz));
      here.forEach((p, i) => this.vesicles.push({ home: p.clone(), pos: p.clone(), scale: 1, docked: true, fuse: i < S.fuse, fill: 1, zone }));
      docked.push(...here);
    });
    let guard = 0;
    const V = S.reserve;
    while (this.vesicles.length < V.n && guard++ < 20000) {
      const p = new V3(rng.range(-V.x, V.x), 60 + Math.pow(rng.next(), 1.6) * V.y, rng.range(-V.z, V.z));
      if (!inBouton(p, VR + 14)) continue;
      if (this.mitos.some(mi => segDist(p, mi.a, mi.b) < 82 + VR + 8)) continue;
      if (Math.abs(p.y - S.axonY) < 60 && Math.abs(p.x) > V.clear) continue;
      if (this.vesicles.some(v => v.home.distanceTo(p) < 2 * VR + 3)) continue;
      this.vesicles.push({ home: p.clone(), pos: p.clone(), scale: 1, docked: false, fuse: false, fill: 1, ph: rng.range(0, 100) });
    }
    // vesicles of the cells beside it, and the slightly flattened ones of the inhibitory terminals
    for (const o of S.moreVesicles?.(this.shape, rng) ?? []) this.vesicles.push({ home: o.p, pos: o.p.clone(), scale: 1, docked: !!o.docked, still: true, fuse: false, fill: 1, ph: rng.range(0, 100), dot: o.dot, oval: o.oval });
    for (const v of this.vesicles) if (v.oval ?? S.oval) { v.q = new THREE.Quaternion().setFromUnitVectors(UP, rng.unit()); v.shape = new V3(1.08, 0.8, 1.08); }
    const vesGeo = new THREE.SphereGeometry(VR, ...S.vesicleDetail);
    this.vesOuter = this.membrane(0xffe0a0, { rim: 0xfff0c8, opacity: 0.34, bead: 1.0 });
    this.vesInner = this.membrane(0xe8b860, { rim: 0xffd890, opacity: 0.22, bead: 1.0 });
    const reserve = this.vesicles.filter(v => !v.fuse);
    this.vesO = new THREE.InstancedMesh(vesGeo, this.vesOuter, reserve.length);
    this.vesI = new THREE.InstancedMesh(offsetGeo(vesGeo, -MEM), this.vesInner, reserve.length);
    reserve.forEach((v, i) => { v.inst = i; });
    g.add(this.vesO, this.vesI);
    // fusing vesicles are separate meshes: their membrane opens at the bottom (the Ω of the fusion pore)
    for (const v of this.vesicles.filter(v => v.fuse)) {
      const mo = this.membrane(0xffe0a0, { rim: 0xfff0c8, opacity: 0.38 }), mi = this.membrane(0xe8b860, { rim: 0xffd890, opacity: 0.24 });
      v.meshO = new THREE.Mesh(vesGeo, mo); v.meshI = new THREE.Mesh(offsetGeo(vesGeo, -MEM), mi);
      g.add(v.meshO, v.meshI);
      v.pore = new THREE.Mesh(new THREE.TorusGeometry(10, 2.8, 10, 40).rotateX(Math.PI / 2), this.membrane(0xffd090, { rim: 0xfff0c0, opacity: 0.5 }));
      v.pore.visible = false;
      g.add(v.pore);
    }
    // glutamate inside the vesicles
    this.DOTS = S.dots;
    this.dotLocal = [];
    for (let i = 0; i < this.vesicles.length * this.DOTS; i++) this.dotLocal.push(rng.unit().multiplyScalar(11 * Math.cbrt(rng.next())));
    this.dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), glowMaterial(), this.dotLocal.length);
    for (let i = 0; i < this.dotLocal.length; i++) this.dots.setColorAt(i, new THREE.Color(...(this.vesicles[Math.floor(i / this.DOTS)].dot ?? S.transmitter)));
    g.add(this.dots);

    // SNARE complexes (3 per docked vesicle) and synaptotagmin (2 per docked vesicle)
    this.snares = [];
    this.syts = [];
    this.vesicles.forEach((v, vi) => {
      if (!v.docked || v.still) return;
      for (let k = 0; k < 3; k++) this.snares.push({ v: vi, a: k * Math.PI * 2 / 3 + rng.range(-0.3, 0.3) });
      for (let k = 0; k < 2; k++) this.syts.push({ v: vi, a: k * Math.PI + rng.range(0, 1) });
    });
    this.snareMesh = new THREE.InstancedMesh(snareGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }), this.snares.length);
    this.sytMesh = new THREE.InstancedMesh(sytGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), this.syts.length);
    for (let i = 0; i < this.syts.length; i++) this.sytMesh.setColorAt(i, new THREE.Color(1, 1, 1));
    g.add(this.snareMesh, this.sytMesh);

    // active zone scaffold (dense projections) and the tethers that hold the vesicles
    const scaf = [];
    zones.forEach(([zx, zz], z) => {
      while (scaf.length < S.scaffolds * (z + 1)) {
        const a = rng.range(0, Math.PI * 2), r = Math.sqrt(rng.next()) * (S.zoneR + 10);
        const p = new V3(zx + Math.cos(a) * r, 10 + MEM, zz + Math.sin(a) * r);
        if (docked.every(d => Math.hypot(d.x - p.x, d.z - p.z) > VR + 6) && scaf.every(s => s.distanceTo(p) > 22)) scaf.push(p);
      }
    });
    const scafMesh = new THREE.InstancedMesh(scaffoldGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, transparent: true, opacity: 0.85 }), scaf.length);
    scaf.forEach((p, i) => { q.setFromAxisAngle(UP, rng.range(0, 6.28)); scafMesh.setMatrixAt(i, m4.compose(p, q, s1)); });
    g.add(scafMesh);
    const tether = [];
    for (const d of docked) {
      const near = scaf.slice().sort((a, b) => a.distanceTo(d) - b.distanceTo(d)).slice(0, 2);
      for (const s of near) tether.push(s.x, s.y + 30, s.z, d.x, d.y, d.z);
    }
    this.tetherGeo = new THREE.BufferGeometry();
    this.tetherGeo.setAttribute('position', new THREE.Float32BufferAttribute(tether, 3));
    g.add(new THREE.LineSegments(this.tetherGeo, new THREE.LineBasicMaterial({ color: 0x8090d0, transparent: true, opacity: 0.5 })));

    // voltage-gated Ca2+ channels, two beside each docked vesicle (nanodomain coupling)
    this.caCh = [];
    for (const d of docked) {
      for (let k = 0; k < 2; k++) {
        const a = rng.range(0, Math.PI * 2), r = VR + rng.range(4, 12);
        this.caCh.push(new V3(d.x + Math.cos(a) * r, 10, d.z + Math.sin(a) * r));
      }
    }
    const caMesh = new THREE.InstancedMesh(caChannelGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), this.caCh.length);
    this.caCh.forEach((p, i) => { q.setFromAxisAngle(UP, rng.range(0, 6.28)); caMesh.setMatrixAt(i, m4.compose(p, q, s1)); });
    g.add(caMesh);

    // voltage-gated Na+ channels along the axon
    this.naCh = [];
    for (const [xa, xb, count] of S.naX) for (let i = 0; i < count; i++) {
      const x = rng.range(xa, xb), a = rng.range(0, Math.PI * 2);
      const [cy, cz] = S.axonC(x), n = new V3();
      const s = new V3(x, cy, cz).add(new V3(0, Math.cos(a), Math.sin(a)).multiplyScalar(S.axonR(x)));
      this.shape.pre.project(s, n);
      this.naCh.push({ p: s.clone().addScaledVector(n, -MEM), n, x: s.x });
    }
    const naMesh = new THREE.InstancedMesh(naChannelGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), this.naCh.length);
    // local +y of the channel points to the cytoplasm (inward)
    this.naCh.forEach((c, i) => { q.setFromUnitVectors(UP, c.n.clone().negate()); naMesh.setMatrixAt(i, m4.compose(c.p.clone().addScaledVector(c.n, MEM), q, s1)); });
    g.add(naMesh);

    // endocytosis sites
    this.pits = S.pits(this.shape);
    const cage = clathrinGeo(31);
    this.cageMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, transparent: true, opacity: 1 });
    for (const pit of this.pits) {
      pit.cage = new THREE.Mesh(cage, this.cageMat.clone()); pit.cage.visible = false;
      pit.dyn = new THREE.Mesh(new THREE.TorusGeometry(7, 1.8, 8, 24), new THREE.MeshStandardMaterial({ color: 0x5a7ae0, roughness: 0.4 }));
      pit.dyn.quaternion.setFromUnitVectors(new V3(0, 0, 1), pit.n); pit.dyn.visible = false;
      g.add(pit.cage, pit.dyn);
    }
  }

  buildCleft(g, rng) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new V3(1, 1, 1);
    // trans-synaptic adhesion at the edge of the PSD
    const S = this.spec;
    this.adhesionPos = [];
    for (const [zx, zz] of S.zones) for (let i = 0; i < S.adhesions; i++) {
      const a = i / S.adhesions * Math.PI * 2 + rng.range(-0.1, 0.1), r = rng.range(S.zoneR + S.adhesionR[0], S.zoneR + S.adhesionR[1]);
      this.adhesionPos.push(new V3(zx + Math.cos(a) * r, 0, zz + Math.sin(a) * r));
    }
    const adh = new THREE.InstancedMesh(adhesionGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), this.adhesionPos.length);
    this.adhesionPos.forEach((p, i) => { q.setFromAxisAngle(UP, rng.range(0, 6.28)); adh.setMatrixAt(i, m4.compose(p, q, s1)); });
    g.add(adh);
  }

  buildPostsynaptic(g, rng) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new V3(1, 1, 1);
    const S = this.spec, SURF = -10;   // outer surface of the postsynaptic membrane at the PSD
    // receptors opposite to the active zones
    this.receptors = [];
    const apart = { AMPA: 14, NMDA: 17, GABA: 11 };   // nm, between centres
    const place = (n, rmax, kind, zone) => {
      let guard = 0;
      while (n > 0 && guard++ < 5000) {
        const a = rng.range(0, Math.PI * 2), r = rmax * Math.sqrt(rng.next());
        const p = new V3(S.zones[zone][0] + Math.cos(a) * r, SURF, S.zones[zone][1] + Math.sin(a) * r);
        if (this.receptors.some(o => o.p.distanceTo(p) < Math.max(apart[kind], apart[o.kind]))) continue;
        this.receptors.push({ p, kind, zone, rot: rng.range(0, Math.PI * 2), sites: [], open: 0, mg: kind === 'NMDA' ? 1 : 0 });
        n--;
      }
    };
    S.zones.forEach((_, zone) => { for (const [kind, n, rmax] of S.receptors) place(n, rmax, kind, zone); });
    for (const r of S.moreReceptors?.(rng) ?? []) this.receptors.push({ rot: rng.range(0, Math.PI * 2), sites: [], open: 0, mg: 0, side: true, ...r });
    const mk = (kind) => {
      const list = this.receptors.filter(r => r.kind === kind);
      if (!list.length) return null;
      const mesh = new THREE.InstancedMesh(kind === 'GABA' ? gabaAGeo() : receptorGeo(kind === 'NMDA'), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }), list.length);
      list.forEach((r, i) => {
        q.setFromAxisAngle(UP, r.rot);
        mesh.setMatrixAt(i, m4.compose(r.p, q, s1));
        if (r.side) return;
        // binding sites, in the cleft: one per subunit in the AMPA receptor, only on the two GluN2 subunits
        // in the NMDA receptor (the GluN1 bind glycine, see receptorGeo), two of the five interfaces in GABA-A
        for (const [sx, sz] of kind === 'GABA' ? GABA_SITES : kind === 'NMDA' ? [[1, 1], [-1, -1]] : [[1, 1], [1, -1], [-1, 1], [-1, -1]]) r.sites.push({ p: new V3(2.6 * sx, 3.8, 2.0 * sz).applyQuaternion(q).add(r.p), bound: -1, until: 0 });
      });
      g.add(mesh);
      return mesh;
    };
    mk('AMPA'); mk('GABA'); this.nmdaMesh = mk('NMDA');
    // open pores (glow) and the Mg2+ ions that block the NMDA receptors
    this.pores = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.85, 0.85, 7.4, 10), glowMaterial(), this.receptors.length + this.caCh.length + this.naCh.length);
    this.receptors.forEach((r, i) => { this.pores.setMatrixAt(i, m4.makeTranslation(r.p.x, r.p.y - 2.9, r.p.z)); this.pores.setColorAt(i, new THREE.Color(0, 0, 0)); });
    this.caCh.forEach((p, i) => { const k = this.receptors.length + i; this.pores.setMatrixAt(k, m4.makeTranslation(p.x, p.y + 2.6, p.z)); this.pores.setColorAt(k, new THREE.Color(0, 0, 0)); });
    this.naCh.forEach((c, i) => {
      const k = this.receptors.length + this.caCh.length + i;
      q.setFromUnitVectors(UP, c.n);
      this.pores.setMatrixAt(k, m4.compose(c.p.clone().addScaledVector(c.n, 2.5), q, s1));
      this.pores.setColorAt(k, new THREE.Color(0, 0, 0));
    });
    g.add(this.pores);
    this.nmdaList = this.receptors.filter(r => r.kind === 'NMDA');

    // PSD scaffold: PSD-95 chains under each receptor, a Homer/Shank lattice deeper; under the GABA-A receptors,
    // a single thin sheet of gephyrin
    const psd = [], glu = this.receptors.filter(r => r.kind !== 'GABA'), Z = S.zoneR;
    for (const r of this.receptors) if (r.kind === 'GABA') {
      psd.push({ p: new V3(r.p.x, SURF - MEM - 5, r.p.z), r: 1.3, c: 0x6a58b8 });
      for (let k = 0; k < 3; k++) psd.push({ p: new V3(r.p.x + rng.range(-5.5, 5.5), SURF - MEM - 9 + rng.range(-1.2, 1.2), r.p.z + rng.range(-5.5, 5.5)), r: 2.3, c: k ? 0x9a7ae0 : 0x7e62cc });
    }
    for (const r of glu) for (let k = 0; k < 4; k++) psd.push({ p: new V3(r.p.x + rng.range(-1.5, 1.5), SURF - MEM - 5 - k * 3.6, r.p.z + rng.range(-1.5, 1.5)), r: 1.7, c: 0xa04030 });
    for (const [zx, zz] of [...(glu.length ? S.zones : []), ...(S.morePsd ?? [])]) for (let x = -Z; x <= Z; x += 13) for (let z = -Z; z <= Z; z += 13) {
      if (Math.hypot(x, z) > Z) continue;
      psd.push({ p: new V3(zx + x + rng.range(-3, 3), SURF - MEM - 26 + rng.range(-3, 3), zz + z + rng.range(-3, 3)), r: 2.1, c: rng.next() < 0.5 ? 0xc07028 : 0x9a5a22 });
    }
    const psdMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.6 }), psd.length);
    psd.forEach((b, i) => { psdMesh.setMatrixAt(i, m4.compose(b.p, q.identity(), new V3(b.r, b.r, b.r))); psdMesh.setColorAt(i, new THREE.Color(b.c)); });
    g.add(psdMesh);

    // CaMKII holoenzymes below the PSD
    this.camkiiPos = [];
    while (this.camkiiPos.length < S.camkii) {
      const [zx, zz] = S.zones[this.camkiiPos.length % S.zones.length];
      const a = rng.range(0, Math.PI * 2), r = Math.sqrt(rng.next()) * (Z - 20);
      const p = new V3(zx + Math.cos(a) * r, SURF - MEM - 48 - rng.range(0, 40), zz + Math.sin(a) * r);
      if (this.camkiiPos.every(o => o.distanceTo(p) > 34)) this.camkiiPos.push(p);
    }
    this.camkiiAct = this.camkiiPos.map(() => 0);
    if (S.camkii) this.camkii = new THREE.InstancedMesh(camkiiGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }), this.camkiiPos.length);
    this.camkiiPos.forEach((p, i) => { q.setFromEuler(new THREE.Euler(rng.range(-0.5, 0.5), rng.range(0, 6.28), rng.range(-0.5, 0.5))); this.camkii.setMatrixAt(i, m4.compose(p, q, s1)); this.camkii.setColorAt(i, new THREE.Color(1, 1, 1)); });
    if (this.camkii) g.add(this.camkii);

    // metabotropic receptors around the contact
    this.periPos = S.perisynaptic?.(this.shape, this) ?? [];
    this.periAct = this.periPos.map(() => 0);
    if (this.periPos.length) {
      this.peri = new THREE.InstancedMesh((S.periGeo ?? mglurGeo)(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }), this.periPos.length);
      this.periPos.forEach((e, i) => { q.setFromUnitVectors(UP, e.n); this.peri.setMatrixAt(i, m4.compose(e.p, q, s1)); this.peri.setColorAt(i, new THREE.Color(1, 1, 1)); });
      g.add(this.peri);
    }

    // transporters that take the transmitter up, on the glial membrane that faces the synapse
    this.transp = S.transporters(this, rng);
    this.transpMesh = new THREE.InstancedMesh((S.transporterGeo ?? eaatGeo)(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), this.transp.length);
    this.transpAct = this.transp.map(() => 0);
    this.transp.forEach((e, i) => { q.setFromUnitVectors(UP, e.n); this.transpMesh.setMatrixAt(i, m4.compose(e.p, q, s1)); this.transpMesh.setColorAt(i, new THREE.Color(1, 1, 1)); });
    g.add(this.transpMesh);

    S.buildInside(this, g, rng);

    // elongated mitochondria in the dendritic shaft (along its axis)
    const mr = new Rng(19), { outer, inner, crista } = this.mitoMats;
    this.dendMitos = S.dendMitos(mr).map(({ p, len, rot }) => {
      const half = len / 2 - 85;
      const parts = [];
      for (let y = -half + 20; y <= half - 20; y += 46) {
        const e = ell(60 + mr.range(-8, 8), 5, 54 + mr.range(-8, 8), mr.range(-10, 10), y + mr.range(-8, 8), mr.range(-8, 8), 20);
        e.rotateX(mr.range(-0.25, 0.25)).rotateZ(mr.range(-0.25, 0.25));
        parts.push({ geo: e, color: 0xffffff });
      }
      const mg = new THREE.Group();
      mg.position.copy(p); mg.rotation.copy(rot());
      this.bilayer(mg, new THREE.CapsuleGeometry(85, half * 2, 16, 40), outer);
      mg.add(new THREE.Mesh(new THREE.CapsuleGeometry(73, half * 2 - 10, 16, 40), inner));
      mg.add(new THREE.Mesh(mergeColored(parts), crista));
      g.add(mg);
      return mg.position.clone();
    });
  }

  buildParticles(g) {
    // one pool per species: glutamate, Ca2+ (pre and post), Na+, Mg2+
    this.P = {};
    const mk = (name, n, r, color) => {
      const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), glowMaterial(), n);
      const c = new THREE.Color(...color);
      for (let i = 0; i < n; i++) { mesh.setColorAt(i, c); mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); }
      mesh.frustumCulled = false;
      g.add(mesh);
      this.P[name] = { mesh, n, r, p: Array.from({ length: n }, () => new V3()), v: Array.from({ length: n }, () => new V3()), age: new Float32Array(n), life: new Float32Array(n), alive: new Uint8Array(n), site: new Int32Array(n).fill(-1), next: 0 };
    };
    const S = this.spec;
    mk('glu', S.pool, 0.55, S.transmitter);   // the transmitter: glutamate, or GABA
    mk('ca', 160, 0.5, [0.55, 1.0, 0.35]);
    if (this.nmdaList.length) mk('caPost', 140, 0.5, [0.55, 1.0, 0.35]);
    if (this.receptors.some(r => r.kind === 'AMPA')) mk('na', 320, 0.48, [0.35, 0.7, 1.0]);
    if (this.receptors.some(r => r.kind === 'GABA')) mk('cl', 260, 0.62, CL_COLOR);
    for (const o of S.morePools ?? []) mk(...o);
    mk('mg', this.nmdaList.length, 0.65, [0.92, 0.95, 1.0]);
    this.nmdaList.forEach((r, i) => { r.mgIdx = i; this.P.mg.alive[i] = 1; this.P.mg.p[i].set(r.p.x, r.p.y - 3.2, r.p.z); });
    this.allSites = [];
    this.zoneSites = S.zones.map(() => []);   // indices in allSites, per active zone
    this.receptors.forEach((r) => r.sites.forEach((s) => { this.zoneSites[r.zone].push(this.allSites.length); this.allSites.push({ r, s }); }));
  }

  spawn(name, p, v, life) {
    const P = this.P[name];
    for (let k = 0; k < P.n; k++) {
      const i = (P.next + k) % P.n;
      if (!P.alive[i]) { P.next = i + 1; P.alive[i] = 1; P.p[i].copy(p); P.v[i].copy(v); P.age[i] = 0; P.life[i] = life; P.site[i] = -1; return i; }
    }
    return -1;
  }

  // Which of the docked vesicles fuse changes from one action potential to the next, and sometimes
  // none does (a failure); the first time, always a few.
  fire() {
    const r = this.spec.release(this.rng);
    this.fused = this.nFuse === undefined ? this.spec.firstRelease : r;
    this.nFuse = this.fused.filter(Boolean).length;
    this.tau = 0;
  }

  step() {
    if (this.tau < 0) return -1;
    let k = 0; this.steps.forEach((s, i) => { if (this.tau >= s.t) k = i; });
    return this.nFuse === 0 ? Math.min(k, 1) : k;   // a failure: nothing happens after the entry of Ca²⁺
  }

  // ---------------------------------------------------------------- animation
  update(dt, time, pxScale) {
    this.time = time;
    if (this.started) this.buildSurfaces();
    if (this.auto && this.tau < 0 && time - this.lastFire > CYCLE + 1.5) this.fire();
    if (this.tau >= 0) { this.tau += dt; this.lastFire = time; }
    if (this.tau > (this.nFuse === 0 ? 2.6 : CYCLE)) { this.tau = -1; this.resetCycle(); }   // after a failure there is nothing more to see
    const tau = this.tau, rng = this.rng, U = this.U;
    const on = (a, b) => tau >= a && tau < b;
    const ramp = (a, b) => Math.min(1, Math.max(0, (tau - a) / (b - a)));
    const m4 = this._m4 ??= new THREE.Matrix4(), q = this._q ??= new THREE.Quaternion(), sc = this._sc ??= new V3(), tmp = this._tmp ??= new V3();
    // scratch objects, reused for every instance (no garbage at 60 frames per second)
    const col = this._col ??= new THREE.Color(), va = this._va ??= new V3(), vb = this._vb ??= new V3();

    // particles keep a minimum on-screen size: ~1.3 px at the cleft
    const d = this.camera.position.length();
    const nmPerPx = d / Math.max(1, pxScale);
    for (const P of Object.values(this.P)) { P.mesh.material.uniforms.uMinR.value = nmPerPx * 1.4; P.mesh.material.uniforms.uNear.value = d * 0.6; }
    this.dots.material.uniforms.uMinR.value = nmPerPx * 1.1;

    // 1. action potential along the axon and over the bouton
    U.front.value = tau >= 0 ? tau * 3800 : -1e4;
    U.amp.value = tau >= 0 ? 1 - ramp(1.6, 3.2) : 0;
    const nPore = this.receptors.length, nCa = this.caCh.length;
    this.naCh.forEach((c, i) => {
      const s = c.x + 2300 + 0;   // same path coordinate as in the membrane shader
      const g = tau >= 0 ? Math.exp(-Math.pow((s - U.front.value) / 300, 2)) : 0;
      this.pores.setColorAt(nPore + nCa + i, col.setRGB(0.3, 0.6, 1.0).multiplyScalar(g * 2.2));
    });

    // 2. Ca2+ channels open; Ca2+ enters at the active zone
    const caOpen = on(0.8, 1.9) ? Math.sin(Math.PI * ramp(0.8, 1.9)) : 0;
    this.caCh.forEach((p, i) => {
      this.pores.setColorAt(nPore + i, col.setRGB(0.5, 1.0, 0.3).multiplyScalar(caOpen * 2.2));
      if (caOpen > 0.3 && rng.next() < dt * 22) this.spawn('ca', tmp.set(p.x, 7, p.z), va.set(rng.range(-6, 6), rng.range(30, 50), rng.range(-6, 6)), rng.range(0.6, 1.1));
    });

    // 3. vesicles: Brownian jitter of the reserve pool; docking, fusion and recycling of up to three
    const syGlow = on(1.0, 1.9) ? Math.sin(Math.PI * ramp(1.0, 1.9)) : 0;
    this.vesicles.forEach((v, vi) => {
      if (!v.fuse) {
        if (!v.docked && !v.still) { const t = time * 0.7 + v.ph; v.pos.set(v.home.x + Math.sin(t * 1.3) * 3, v.home.y + Math.sin(t * 1.7 + 1) * 3, v.home.z + Math.cos(t * 1.1) * 3); }
        return;
      }
      this.updateFusing(v, vi, tau, ramp, rng);
    });
    this.writeVesicles(m4, q, sc);

    // SNAREs: between the membrane and each docked vesicle; zipped as the vesicle fuses
    this.snares.forEach((s, i) => {
      const v = this.vesicles[s.v];
      const vis = v.docked && v.state !== 'gone' && v.scale > 0.5 && !v.coat;
      if (!vis) { this.snareMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); return; }
      const a = va.set(v.pos.x + Math.cos(s.a) * 16, 10 + MEM, v.pos.z + Math.sin(s.a) * 16);
      const dir = vb.set(v.pos.x + Math.cos(s.a) * 9, v.pos.y - 17, v.pos.z + Math.sin(s.a) * 9).sub(a), L = Math.max(2, dir.length());
      q.setFromUnitVectors(UP, dir.normalize());
      this.snareMesh.setMatrixAt(i, m4.compose(a, q, sc.set(1, L / 10, 1)));
    });
    this.snareMesh.instanceMatrix.needsUpdate = true;
    this.syts.forEach((s, i) => {
      const v = this.vesicles[s.v];
      const vis = v.docked && v.scale > 0.5 && !v.coat && v.state !== 'gone';
      if (!vis) { this.sytMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); return; }
      const p = va.set(v.pos.x + Math.cos(s.a) * 12, v.pos.y - 18, v.pos.z + Math.sin(s.a) * 12);
      q.setFromAxisAngle(UP, s.a);
      this.sytMesh.setMatrixAt(i, m4.compose(p, q, sc.set(1, 1, 1)));
      this.sytMesh.setColorAt(i, col.setScalar(1 + syGlow * 1.8));
    });
    this.sytMesh.instanceMatrix.needsUpdate = true; this.sytMesh.instanceColor.needsUpdate = true;

    // endocytosis: clathrin-coated buds pinch off and lose their coat
    this.pits.forEach((pit, k) => {
      const t0 = 5.2 + (k % 3) * 0.35;
      const grow = ramp(t0, t0 + 1.0), pinch = ramp(t0 + 1.0, t0 + 1.4), uncoat = ramp(t0 + 1.4, t0 + 1.9);
      const active = !!this.fused?.[k] && tau >= t0 && tau < t0 + 1.9;
      pit.cage.visible = active;
      if (active) {
        const c = (pit.center ??= new V3()).copy(pit.p).addScaledVector(pit.n, -(4 + 30 * grow + 10 * pinch));
        pit.cage.position.copy(c);
        pit.cage.scale.setScalar(0.35 + 0.65 * grow + 0.25 * uncoat);
        pit.cage.material.opacity = 1 - uncoat;
      }
      pit.dyn.visible = !!this.fused?.[k] && tau >= t0 + 0.75 && tau < t0 + 1.45;
      if (pit.dyn.visible) {
        pit.dyn.position.copy(pit.p).addScaledVector(pit.n, -6);
        pit.dyn.scale.setScalar(1 - 0.55 * pinch);
      }
    });

    // 4. transmitter in the cleft: diffusion, binding to the receptors, uptake
    const glu = this.P.glu, S = this.spec, Z = S.zoneR + 5;
    const clearing = tau > 4.2 || tau < 0;
    this.stepParticles('glu', dt, (p, v, i) => {
      if (glu.site[i] >= 0) {
        const st = this.allSites[glu.site[i]];
        if (time > st.s.until) { st.s.bound = -1; glu.site[i] = -1; v.set(rng.range(-60, 60), 60, rng.range(-60, 60)); }
        else { p.copy(st.s.p); return true; }
      }
      rng.unit(tmp); v.addScaledVector(tmp, 1400 * dt);
      const rr = S.spread(p.x, p.z) + 1e-3;
      if (clearing) { v.x += p.x / rr * 220 * dt; v.z += p.z / rr * 220 * dt; }
      v.multiplyScalar(Math.pow(0.04, dt));
      p.addScaledVector(v, dt);
      // confined between the two membranes over the synaptic contact
      if (rr < S.contactR) {
        if (p.y > 9) { p.y = 9; v.y = -Math.abs(v.y); }
        if (p.y < -9) { p.y = -9; v.y = Math.abs(v.y); }
      } else S.gap?.(p, v);
      if (rr > S.rimR) { this.uptake(p); return false; }
      return true;
    });
    // binding (every frame for the free molecules near the PSD)
    if (tau > 1.6 && tau < 5.5) {
      for (let i = 0; i < glu.n; i++) {
        if (!glu.alive[i] || glu.site[i] >= 0) continue;
        const p = glu.p[i];
        if (p.y > 0) continue;
        const zone = S.zones.findIndex(([x, z]) => Math.hypot(p.x - x, p.z - z) <= Z);
        if (zone < 0) continue;
        for (const k of this.zoneSites[zone]) {
          const st = this.allSites[k];
          if (st.off || st.s.bound >= 0 || st.s.p.distanceToSquared(p) > 9) continue;
          st.s.bound = i; st.s.until = time + rng.range(0.25, 0.9); glu.site[i] = k; p.copy(st.s.p); break;
        }
      }
    }

    // 5. receptors open; Na+ in through AMPA, Mg2+ out to the cleft and Ca2+ in through NMDA (which
    // needs glutamate on both of its sites), Cl- in through GABA-A (also two)
    let ampaOpen = 0;
    for (const r of this.receptors) {
      const nb = r.sites.reduce((s, x) => s + (x.bound >= 0 ? 1 : 0), 0);
      const want = r.side ? this.sideOpen ?? 0 : nb >= 2 && r.mg === 0 ? 1 : 0;
      r.open += (want - r.open) * Math.min(1, dt * 12);
      if (r.kind !== 'NMDA' && !r.side) ampaOpen += r.open;
    }
    const epsp = Math.min(1, ampaOpen / 8);
    this.epsp = (this.epsp ?? 0) + (epsp - (this.epsp ?? 0)) * Math.min(1, dt * 4);
    U.frontPost.value = tau >= 2.1 ? (tau - 2.1) * 650 : -1e4;
    U.ampPost.value = Math.min(1, this.epsp * 1.4);
    this.receptors.forEach((r, i) => {
      const c = r.kind === 'AMPA' ? col.setRGB(0.4, 0.75, 1.0) : r.kind === 'GABA' ? col.setRGB(...CL_COLOR) : col.setRGB(0.55, 1.0, 0.35);
      this.pores.setColorAt(i, c.multiplyScalar(r.open * 2.4));
      if (r.open > 0.5 && rng.next() < dt * (r.kind === 'AMPA' ? 28 * S.zoneIons : r.kind === 'GABA' ? 9 : 16)) {
        const p = va.set(r.p.x + rng.range(-0.5, 0.5), r.p.y + 2, r.p.z + rng.range(-0.5, 0.5));
        if (r.kind === 'AMPA') this.spawn('na', p, vb.set(rng.range(-5, 5), -70, rng.range(-5, 5)), rng.range(1.0, 1.6));
        else if (r.kind === 'GABA') this.spawn('cl', p, vb.set(rng.range(-5, 5), -60, rng.range(-5, 5)), rng.range(1.0, 1.6));
        else this.spawn('caPost', p, vb.set(rng.range(-5, 5), -60, rng.range(-5, 5)), rng.range(1.0, 1.6));
      }
      // Mg2+ is expelled, back to the cleft, once the spine is depolarised
      if (r.kind === 'NMDA' && this.nmdaMesh.visible && r.mg === 1 && this.epsp > 0.35 && rng.next() < dt * 6) {
        r.mg = 0;
        const mg = this.P.mg; mg.v[r.mgIdx].set(rng.range(-8, 8), 34, rng.range(-8, 8)); mg.age[r.mgIdx] = 0; mg.life[r.mgIdx] = 1.4;
      }
    });
    this.pores.instanceColor.needsUpdate = true;
    for (const ion of ['na', 'cl']) if (this.P[ion]) this.stepParticles(ion, dt, (p, v, i) => {
      if (p.y < -16 - MEM) { rng.unit(tmp); v.addScaledVector(tmp, 500 * dt); v.multiplyScalar(Math.pow(0.2, dt)); v.y -= 30 * dt; }
      p.addScaledVector(v, dt); S.confine(p, v);
      return this.P[ion].age[i] < this.P[ion].life[i];
    });
    if (this.P.caPost) this.stepParticles('caPost', dt, (p, v, i) => {
      // Ca2+ drifts toward the nearest CaMKII and activates it
      let best = 0, bd = 1e9;
      this.camkiiPos.forEach((c, k) => { const dd = c.distanceToSquared(p); if (dd < bd) { bd = dd; best = k; } });
      if (p.y < -16 - MEM) { tmp.copy(this.camkiiPos[best]).sub(p).normalize(); v.addScaledVector(tmp, 160 * dt); rng.unit(tmp); v.addScaledVector(tmp, 300 * dt); v.multiplyScalar(Math.pow(0.15, dt)); }
      p.addScaledVector(v, dt); S.confine(p, v);
      if (bd < 196) this.camkiiAct[best] = 1;
      return this.P.caPost.age[i] < this.P.caPost.life[i];
    });
    this.stepParticles('ca', dt, (p, v, i) => {
      if (p.y > 10 + MEM + 2) { rng.unit(tmp); v.addScaledVector(tmp, 600 * dt); v.multiplyScalar(Math.pow(0.1, dt)); }
      p.addScaledVector(v, dt);
      if (p.y < 10 + MEM + 1 && p.y > 8) { /* in the channel */ } else if (p.y < 10 + MEM + 1) { p.y = 10 + MEM + 1; v.y = Math.abs(v.y); }
      return this.P.ca.age[i] < this.P.ca.life[i];
    });
    this.stepParticles('mg', dt, (p, v, i) => {
      const r = this.nmdaList[i];
      if (r.mg === 1) { p.set(r.p.x, r.p.y - 3.2, r.p.z); return true; }
      p.addScaledVector(v, dt); v.multiplyScalar(Math.pow(0.3, dt));
      if (p.y > 8) { p.y = 8; v.y = 0; rng.unit(tmp); v.x += tmp.x * 12; v.z += tmp.z * 12; }   // out of the pore: along the cleft
      return this.P.mg.age[i] < this.P.mg.life[i];
    }, true);

    // CaMKII, the metabotropic receptors and the transporters light up when active
    if (this.camkii) {
      this.camkiiAct = this.camkiiAct.map((a, i) => {
        this.camkii.setColorAt(i, col.setScalar(1 + a * 1.6));
        return Math.max(0, a - dt * 0.35);
      });
      this.camkii.instanceColor.needsUpdate = true;
    }
    this.periPos.forEach(({ p: mp }, i) => {
      if (tau > 2 && tau < 6) for (let k = 0; k < glu.n; k += 4) if (glu.alive[k] && glu.p[k].distanceToSquared(mp) < 400) { this.periAct[i] = 1; break; }
      this.peri.setColorAt(i, col.setScalar(1 + this.periAct[i] * 1.5));
      this.periAct[i] = Math.max(0, this.periAct[i] - dt * 0.6);
    });
    if (this.peri) this.peri.instanceColor.needsUpdate = true;
    this.transpAct = this.transpAct.map((a, i) => { this.transpMesh.setColorAt(i, col.setScalar(1 + a * 1.8)); return Math.max(0, a - dt * 1.5); });
    this.transpMesh.instanceColor.needsUpdate = true;
    S.animate?.(this, dt, tau, rng);

    // membrane depolarisation colours (shader) are driven by U; the presynaptic one fades with tau
    if (tau < 0) { U.front.value = -1e4; U.frontPost.value = -1e4; }
  }

  // one fusing vesicle through the whole cycle
  updateFusing(v, vi, tau, ramp, rng) {
    const H = v.home, mo = v.meshO.material.uniforms, mi = v.meshI.material.uniforms;
    v.coat = false;
    // recycling: the vesicle comes back from its endocytic pit and re-docks
    const k = (v.fuseIdx ??= this.vesicles.filter(x => x.fuse).indexOf(v)), pit = this.pits[k];
    if (!this.fused?.[k]) tau = -1;            // this one stays docked this time
    if (tau < 0 || tau < 1.3) {               // docked, ready
      v.state = 'docked'; v.pos.copy(H); v.scale = 1; v.fill = 1; mo.uCut.value = mi.uCut.value = -1e9; v.pore.visible = false;
    } else if (tau < 1.95) {                  // zipping, fusion pore, collapse
      v.state = 'fusing';
      const zip = ramp(1.3, 1.5), open = ramp(1.5, 1.95);
      v.pos.set(H.x, H.y - 8 * zip - 14 * open, H.z);
      v.scale = 1 - 0.55 * open;
      // the vesicle membrane opens from the bottom into the cleft (Ω profile)
      mo.uCut.value = mi.uCut.value = open > 0 ? -20 + 26 * open : -1e9;
      v.pore.visible = open > 0;
      if (open > 0) {
        v.pore.position.set(H.x, 10 + MEM * 0.5, H.z);
        const rad = 3 + 14 * open;
        v.pore.scale.set(rad / 10, 1, rad / 10);
      }
      // glutamate streams out of the pore
      if (open > 0.05 && open < 0.95) {
        for (let k = 0; k < this.spec.perFrame; k++) {
          const a = rng.range(0, Math.PI * 2), r = rng.range(0, 3 + 10 * open);
          this.spawn('glu', new V3(H.x + Math.cos(a) * r, 8, H.z + Math.sin(a) * r), new V3(rng.range(-120, 120), -rng.range(40, 140), rng.range(-120, 120)), 6);
        }
      }
      v.fill = 1 - open;
    } else {                                  // merged into the plasma membrane
      v.state = 'gone'; v.scale = 0; v.pore.visible = false; v.fill = 0;
    }
    const t0 = 5.2 + (k % 3) * 0.35;
    if (tau >= t0 && tau < t0 + 1.9) {
      v.state = 'coated'; v.coat = true;
      v.pos.copy(pit.center || pit.p); v.scale = 0.35 + 0.65 * ramp(t0, t0 + 1.0);
      mo.uCut.value = mi.uCut.value = -1e9; v.fill = 0;
    } else if (tau >= t0 + 1.9 && tau < t0 + 3.4) {
      v.state = 'returning';
      const t = ramp(t0 + 1.9, t0 + 3.4), e = t * t * (3 - 2 * t);
      const from = pit.center || pit.p, mid = from.clone().lerp(H, 0.5).add(new V3(0, 90, 0));
      v.pos.copy(from).multiplyScalar((1 - e) * (1 - e)).addScaledVector(mid, 2 * e * (1 - e)).addScaledVector(H, e * e);
      v.scale = 1; v.fill = ramp(t0 + 2.2, t0 + 3.2); mo.uCut.value = mi.uCut.value = -1e9;
    } else if (tau >= t0 + 3.4) {
      v.state = 'docked'; v.pos.copy(H); v.scale = 1; v.fill = 1;
    }
  }

  resetCycle() {
    for (const s of this.allSites) s.s.bound = -1;
    for (const P of Object.values(this.P)) if (P !== this.P.mg) { P.alive.fill(0); P.site.fill(-1); }
    for (const r of this.receptors) { r.open = 0; if (r.kind === 'NMDA') { r.mg = 1; this.P.mg.alive[r.mgIdx] = 1; } }
  }

  uptake(p) {
    let best = 0, bd = 1e18;
    this.transp.forEach((e, k) => { const d = e.p.distanceToSquared(p); if (d < bd) { bd = d; best = k; } });
    this.transpAct[best] = 1;
  }

  // integrate a particle pool; fn returns false to remove the particle
  stepParticles(name, dt, fn, keepWhenDone = false) {
    const P = this.P[name], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3();
    for (let i = 0; i < P.n; i++) {
      if (!P.alive[i]) { P.mesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; }
      P.age[i] += dt;
      const keep = fn(P.p[i], P.v[i], i);
      if (!keep || (!keepWhenDone && P.age[i] > P.life[i])) {
        if (name !== 'mg') { P.alive[i] = 0; if (P.site[i] >= 0) { this.allSites[P.site[i]].s.bound = -1; P.site[i] = -1; } }
        P.mesh.setMatrixAt(i, m4.makeScale(0, 0, 0));
        continue;
      }
      // fade out at the end of the life by shrinking
      const f = keepWhenDone ? 1 : Math.min(1, (P.life[i] - P.age[i]) / 0.3 + 0.15);
      P.mesh.setMatrixAt(i, m4.compose(P.p[i], q, s.setScalar(P.r * f)));
    }
    P.mesh.instanceMatrix.needsUpdate = true;
  }

  writeVesicles(m4, q, sc) {
    for (const v of this.vesicles) {
      if (v.fuse) {
        const vis = v.state !== 'gone' && v.scale > 0.01;
        v.meshO.visible = v.meshI.visible = vis;
        if (vis) { v.meshO.position.copy(v.pos); v.meshI.position.copy(v.pos); v.meshO.scale.setScalar(v.scale); v.meshI.scale.setScalar(v.scale); }
      } else {
        m4.compose(v.pos, v.q ?? q.identity(), v.shape ? sc.copy(v.shape).multiplyScalar(v.scale) : sc.setScalar(v.scale));
        this.vesO.setMatrixAt(v.inst, m4); this.vesI.setMatrixAt(v.inst, m4);
      }
    }
    this.vesO.instanceMatrix.needsUpdate = true; this.vesI.instanceMatrix.needsUpdate = true;
    // transmitter inside each vesicle
    const D = this.DOTS;
    this.vesicles.forEach((v, vi) => {
      const f = v.state === 'gone' ? 0 : v.fill * v.scale;
      for (let k = 0; k < D; k++) {
        const i = vi * D + k, l = this.dotLocal[i];
        const show = f > 0.02 && (k / D) < f + 0.001;
        if (!show) { this.dots.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; }
        const wob = Math.sin(this.time * 3 + i) * 0.8;
        m4.compose(sc.copy(l).multiplyScalar(v.scale).add(v.pos).addScalar(wob), q.identity(), DOT_SCALE);
        this.dots.setMatrixAt(i, m4);
      }
    });
    this.dots.instanceMatrix.needsUpdate = true;
  }
}
