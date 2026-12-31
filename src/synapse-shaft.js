// Synapses on the shaft of a dendrite, without a spine (nanometres; see synapse.js for the scene itself):
//
// GABA_SHAFT, in the globus pallidus and the substantia nigra: an inhibitory bouton of a striatal axon on a
// dendrite that is almost covered with terminals. More than 80 % of the synapses on pallidal dendrites are
// of this type, and 10-15 % are excitatory, from the subthalamic nucleus (squirrel monkey, Shink and Smith
// 1995): one of the terminals around is one of those. Boutons of 0.5-1.5 µm; the postsynaptic side is a thin
// sheet of gephyrin under GABA-A receptors ~11 nm apart, ~3000 per µm² (Liu et al. 2020).
//
// SENSORY_SHAFT, in the thalamus: a large terminal of a sensory axon with many active zones on the thick
// dendrite of a relay cell. In the rat, a simple contact has ~27 of them, ~0.6 µm apart, each with a small
// density (~0.033 µm²) and ~20 AMPA receptors, and there is no glia between them (Budisantoso et al. 2012):
// nine are drawn. Beside it, a terminal of an interneuron that the same axon excites (a triad).
//
// The dendrite and the axon run along x here, and along z in the micro scene: hence `turn`.
import * as THREE from 'three';
import { tr } from './i18n.js';
import { Field, makeNoise, ellipsoid, cone, smin, smax, smooth01 } from './cellshape.js';
import { STEPS, MEM, wave, ell, cyl, mergeColored } from './synapse.js';
import { SHAFT_SYN, terminalFrame, liftOff } from './spines.js';

const V3 = THREE.Vector3;
const TURN = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), -Math.PI / 2);
const GABA = [1.0, 0.42, 0.72], GLUTAMATE = [1.0, 0.62, 0.12];
const SURF = -10;

// ------------------------------------------------------------------ cells
const wobble = (S, x) => smooth01(S.flat[1], S.flat[1] + 900, Math.abs(x));
const axisY = (S, x) => S.axis + 30 * Math.sin(x / 1300 + 0.4) * wobble(S, x), axisZ = (S, x) => 45 * Math.sin(x / 1100 + 0.5) * wobble(S, x);
// height of the flat face of the dendrite: at the contact, and going up to the round surface past it
const faceY = (S, x) => SURF + S.rise * (x < 0 ? smooth01(S.flat[0], S.flat[0] * 2, -x) : smooth01(S.flat[1], S.flat[1] * 1.6, x));

function shaftField(S, rng) {
  const n = makeNoise(rng, 700, 7);
  return new Field().add([-3900, S.axis - S.R - 220, -S.R - 220, 3900, S.axis + S.R + 220, S.R + 220], (x, y, z) => {
    const dy = y - axisY(S, x), dz = z - axisZ(S, x), r = S.R + 14 * Math.sin(x / 700 + 1) * wobble(S, x);
    return smax(wave(Math.sqrt(dy * dy + dz * dz) - r, 8, n, x, y, z), y - faceY(S, x), 24);
  });
}

// the axon of the terminal in focus, with the terminal and the swelling of the next one
const axonC = (S) => (x) => { const f = smooth01(S.T.r[0] * 0.8, S.T.r[0] * 2, Math.abs(x)); return [S.axonY + 45 * Math.sin(x / 820 + 1.2) * f, 70 * Math.sin(x / 1150 + 0.3) * f]; };
const axonR = (S) => (x) => S.axonR - 6 + 14 * Math.sin(x / 640 + 2) + 6 * Math.sin(x / 240 + 0.7);
function terminalField(S, rng, x0, x1, avoid) {
  const nA = makeNoise(rng, 600), nB = makeNoise(rng, S.T.r[0], 6), C = axonC(S), Rx = axonR(S), { c, r } = S.T, M = 40, a = S.T.wave, f = new Field();
  f.add([x0, S.axonY - S.axonR - 90 - M, -S.axonR - 110 - M, x1, S.axonY + S.axonR + 90 + M, S.axonR + 110 + M], (x, y, z) => {
    const [cy, cz] = C(x), dy = y - cy, dz = z - cz;
    return wave(Math.sqrt(dy * dy + dz * dz) - Rx(x), 4, nA, x, y, z);
  });
  f.add([-r[0] - a - M, -10, -r[2] - a - M, r[0] + a + M, c[1] + r[1] + a + M, r[2] + a + M], (x, y, z) => {
    let d = ellipsoid(x - c[0], y - c[1], z - c[2], ...r);
    if (y > 30) d = wave(d, a * smooth01(30, 200, y), nB, x, y, z);
    d = smax(d, 10 - y, 28);
    return avoid ? smax(d, 22 - avoid.eval(x, y, z), 30) : d;
  }, 150);
  const [vx, vr, vh] = S.next, [vy, vz] = C(vx);
  f.add([vx - vr - M - 150, vy - vh - M - 20, vz - vh - M - 20, vx + vr + M + 150, vy + vh + M + 20, vz + vh + M + 20], (x, y, z) => wave(ellipsoid(x - vx, y - vy, z - vz, vr, vh, vh), 12, nA, x, y, z), 160);
  return f;
}

// one of the other terminals on the dendrite, pressed against it, with its axon
function neighbour(S, o, post, rng, into) {
  const F = terminalFrame(S, o), n = makeNoise(rng, 420, 5), path = [];
  for (const dx of [-2300, -1500, -800, -300, 300, 800, 1500, 2300]) path.push(F.at(dx, liftOff(dx)));
  const box = new THREE.Box3().setFromPoints(path.map(p => new V3(...p)).concat([-1, 1].flatMap(s => [F.c.clone().addScaledVector(F.radial, s * o.r[1]), F.c.clone().addScaledVector(F.side, s * o.r[2])]))).expandByScalar(150);
  into.add([box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z], (x, y, z) => {
    const px = x - F.c.x, py = y - F.c.y, pz = z - F.c.z;
    let d = ellipsoid(px, py * F.radial.y + pz * F.radial.z, py * F.side.y + pz * F.side.z, ...o.r), a = 1e9;
    for (let i = 0; i < path.length - 1; i++) a = Math.min(a, cone(x, y, z, path[i], path[i + 1], 72, 72));
    d = wave(smin(d, a, 110), 9, n, x, y, z);
    return smax(d, 20 - post.eval(x, y, z), 24);
  }, 0);
}

// Sheet of glia around the contact: what lies between two distances from the other cells, cut to the
// region where keep(x, y, z) < 0.
function gliaField(cells, keep, box) {
  const D = (x, y, z) => { let d = 1e9; for (const c of cells) d = smin(d, c.eval(x, y, z), 60); return d; };
  const field = new Field().add(box, (x, y, z) => smax(Math.abs(D(x, y, z) - 62) - 34, keep(x, y, z), 50));
  return { field, D, keep };
}
const boxOf = (f, lim) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const c of f.comps) { b[0] = Math.min(b[0], c.x0); b[1] = Math.min(b[1], c.y0); b[2] = Math.min(b[2], c.z0); b[3] = Math.max(b[3], c.x1); b[4] = Math.max(b[4], c.y1); b[5] = Math.max(b[5], c.z1); } return b.map((v, i) => (i % 3 === 0 && lim ? Math.min(lim, Math.max(-lim, v)) : v)); };

function gabaShapes(rng) {
  const S = SHAFT_SYN.gaba, post = shaftField(S, rng), pre = terminalField(S, rng, -4500, 2900);
  const gaba = new Field(), glu = new Field();
  for (const o of S.others) neighbour(S, o, post, rng, o.glu ? glu : gaba);
  const n = makeNoise(rng, 500, 5);
  const glia = gliaField([pre, post, gaba, glu], (x, y, z) => Math.max(Math.abs(x + 60) - 700 - 110 * n(x, y, z), z + 90 + 80 * n(z, x, y), y - 640), [-950, -1300, -1250, 850, 1000, 60]);
  return {
    pre, preBox: [-4400, -10, -560, 2800, 1000, 560], preCell: 14, post, postBox: [-3800, S.axis - S.R - 60, -S.R - 80, 3800, S.axis + S.R + 60, S.R + 80], postCell: 20,
    others: [
      { field: gaba, box: boxOf(gaba, 3200), cell: 24, color: 0x5a9ae8, colorIn: 0x3f78c8, rim: 0x9cc8ff, opacity: 0.24 },
      { field: glu, box: boxOf(glu, 3600), cell: 22, color: 0xd86a9a, colorIn: 0xb04a78, rim: 0xffb0d0, opacity: 0.28 },
      { field: glia.field, box: [-950, -1300, -1250, 850, 1000, 60], cell: 28, color: 0x3aa080, rim: 0x60c8a8, opacity: 0.09, kind: 2 },
    ], glia, gaba, glu,
  };
}

const F2 = SHAFT_SYN.sensory.others[0];
function sensoryShapes(rng) {
  const S = SHAFT_SYN.sensory, post = shaftField(S, rng), nF = makeNoise(rng, 420, 5), [fx, fy, fz] = F2.c;
  // the terminal of the interneuron, on a thin stalk that comes from its dendrite
  const side = new Field().add([fx - 760, -10, fz - 640, fx + 760, fy + 520, fz + 640], (x, y, z) => smax(wave(ellipsoid(x - fx, y - fy, z - fz, ...F2.r), 10, nF, x, y, z), 10 - y, 24))
    .add([2050, 150, 60, 4100, 1150, 2200], (x, y, z) => Math.min(...F2.stalk.slice(1).map((b, i) => cone(x, y, z, F2.stalk[i], b, 58 + 4 * i, 62 + 4 * i))), 120);
  const pre = terminalField(S, rng, -5200, 0, side), n = makeNoise(rng, 800, 5);
  const box = [-2500, -1650, -1500, 2700, 1800, 700];
  const glia = gliaField([pre, post, side], (x, y, z) => Math.max(Math.abs(x + 60) - 2050 - 160 * n(x, y, z), z + 260 + 160 * n(z, x, y), y - 1500), box);
  return {
    pre, preBox: [-5150, -10, -1130, 2080, 1640, 1130], preCell: 20, post, postBox: [-3800, S.axis - S.R - 60, -S.R - 100, 3800, S.axis + S.R + 60, S.R + 100], postCell: 24,
    others: [
      { field: side, box: [1200, -10, -520, 4000, 1100, 2150], cell: 16, color: 0x9a7ad8, colorIn: 0x7858b8, rim: 0xd0b8ff, opacity: 0.3, kind: 4, glow: 0xffb040 },
      { field: glia.field, box, cell: 34, color: 0x3aa080, rim: 0x60c8a8, opacity: 0.09, kind: 2 },
    ], glia, side,
  };
}

// ------------------------------------------------------------------ molecules
// GABA transporter (GAT-1, GAT-3): one protein of 12 helices, drawn as two lobes around the site
const gatGeo = () => mergeColored([
  { geo: ell(1.7, 3.0, 2.1, -1.3, 0, 0), color: 0x3cc08c }, { geo: ell(1.7, 3.0, 2.1, 1.3, 0, 0), color: 0x58d8a4 }, { geo: ell(1.5, 1.2, 1.5, 0, 2.9, 0), color: 0x8af0c8 }]);
// GABA-B receptor: a pair of different subunits, each with 7 helices and a two-lobed domain right above them; one G protein below
function gababGeo() {
  const P = [];
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) { const a = k * Math.PI * 2 / 7; P.push({ geo: cyl(0.75, 6.5, s * 2.6 + Math.cos(a) * 1.9, -3, Math.sin(a) * 1.9, 7), color: s < 0 ? 0xc87a28 : 0xb06820 }); }
    P.push({ geo: ell(2.2, 2.2, 2.4, s * 2.1, 3.2, 0.5 * s), color: s < 0 ? 0xf0a850 : 0xe09840 });
    P.push({ geo: ell(2.4, 2.2, 2.5, s * 2.4, 6.8, -0.5 * s), color: s < 0 ? 0xffc880 : 0xf0b870 });
  }
  P.push({ geo: ell(2.4, 1.8, 2.2, -2.4, -8.6, 0), color: 0x9098a8 }, { geo: ell(1.9, 1.7, 1.9, 0.6, -9.2, 1.1), color: 0xb0b8c8 });
  return mergeColored(P);
}

// ------------------------------------------------------------------ parts that the two scenes share
// Outside the contact the molecules of the transmitter stay out of the dendrite and of the terminal.
const gapOf = (S) => (p, v) => {
  const dy = p.y - axisY(S, p.x), dz = p.z - axisZ(S, p.x), r = Math.hypot(dy, dz), top = faceY(S, p.x);
  if (r < S.R + 2 && p.y < top + 1) {
    if (p.y > top - 40) { p.y = top + 1; v.y = Math.abs(v.y); } else { p.y += dy / r * (S.R + 2 - r); p.z += dz / r * (S.R + 2 - r); }
  }
  const { c, r: q } = S.T, e = ((p.x - c[0]) / q[0]) ** 2 + ((p.z - c[2]) / q[2]) ** 2;
  if (e < 1) { const low = Math.max(9, c[1] - q[1] * Math.sqrt(1 - e) - 2); if (p.y > low && p.y < c[1]) { p.y = low; v.y = -Math.abs(v.y); } }
};
const confineIn = (S) => (p, v) => {
  if (p.y > SURF - MEM - 1) { p.y = SURF - MEM - 1; v.y = -Math.abs(v.y); }
  const dy = p.y - axisY(S, p.x), dz = p.z - axisZ(S, p.x), r = Math.hypot(dy, dz), m = S.R - 16;
  if (r > m) { p.y -= dy * (1 - m / r); p.z -= dz * (1 - m / r); v.multiplyScalar(-0.5); }
};
// transporters on the face of the glia that looks at the other cells, not far from the contact
const onGlia = (n, start) => (scene, rng) => {
  const { field, D, keep } = scene.shape.glia, out = [];
  for (let g = 0; out.length < n && g < 4000; g++) {
    const p = start(rng), nor = new V3();
    field.project(p, nor, 14);
    if (Math.abs(field.eval(p.x, p.y, p.z)) > 0.5 || D(p.x, p.y, p.z) > 36 || keep(p.x, p.y, p.z) > -40 || out.some(o => o.p.distanceTo(p) < 24)) continue;
    out.push({ p, n: nor });
  }
  return out;
};
const alongX = (S) => (x, dy, dz, u, v) => new V3(x, axisY(S, x) + dy + u, axisZ(S, x) + dz + v);
// inside the dendrite: tubes of smooth endoplasmic reticulum
function reticulum(S, scene, g, tubes) {
  const mat = scene.membrane(0x60c8d8, { rim: 0xb0f0ff, opacity: 0.34, bead: 1.1 });
  for (const [dy, dz, r] of tubes) {
    const pts = [];
    for (let x = -1700; x <= 1700; x += 170) pts.push(new V3(x, axisY(S, x) + dy + 34 * Math.sin(x / 260 + dz), axisZ(S, x) + dz + 34 * Math.cos(x / 310 + dy)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, r, 10, false), mat));
  }
}
// a thick postsynaptic density: beads inside a cell, under the point c of its surface, in the plane (u, w) across n
function density(g, rng, field, c, n, R) {
  const u = new V3().crossVectors(n, Math.abs(n.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0)).normalize(), w = new V3().crossVectors(n, u), L = [];
  for (let a = -R; a <= R; a += 12) for (let b = -R; b <= R; b += 12) {
    if (Math.hypot(a, b) > R) continue;
    const p = c.clone().addScaledVector(u, a + rng.range(-3, 3)).addScaledVector(w, b + rng.range(-3, 3)), m = new V3();
    field.project(p, m);
    if (p.distanceTo(c) < R * 1.4) for (const d of [10, 19, 28]) L.push(p.clone().addScaledVector(m, -MEM - d + rng.range(-3, 3)));
  }
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.3, 1), new THREE.MeshStandardMaterial({ roughness: 0.6 }), L.length), m4 = new THREE.Matrix4();
  L.forEach((p, i) => { mesh.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)); mesh.setColorAt(i, new THREE.Color(i % 2 ? 0xc07028 : 0x9a5a22)); });
  g.add(mesh);
}
// vesicles inside another cell
function fill(rng, field, box, n, extra) {
  const out = [];
  for (let k = 0; out.length < n && k < 9000; k++) {
    const p = new V3(rng.range(box[0], box[3]), rng.range(box[1], box[4]), rng.range(box[2], box[5]));
    if (field.eval(p.x, p.y, p.z) < -34 && out.every(o => o.p.distanceTo(p) > 44)) out.push({ p, ...extra });
  }
  return out;
}
const along = (len) => () => new THREE.Euler(0, 0, Math.PI / 2 + len);

// ------------------------------------------------------------------ globus pallidus, substantia nigra
const G = SHAFT_SYN.gaba;
const gabaSteps = [
  { t: 0.0, title: '1. Potencial de ação', text: 'Uma onda de despolarização percorre o axônio, que em geral vem do estriado: canais de Na⁺ dependentes de voltagem se abrem em sequência e o impulso chega ao botão pré-sináptico.' },
  { ...STEPS[1], raw: true },
  { t: 1.3, title: '3. Fusão das vesículas', text: 'O Ca²⁺ se liga à sinaptotagmina, os complexos SNARE terminam de se fechar como um zíper e a vesícula se abre na fenda, liberando GABA. Nestes terminais, a liberação falha muitas vezes no primeiro impulso e aumenta quando eles vêm em sequência (facilitação; medido em ratos por Sims et al. 2008).' },
  { t: 1.9, title: '4. Difusão na fenda', text: 'O GABA atravessa a fenda em menos de 1 µs (aqui em câmera muito lenta). Neurexina e neuroligina-2 mantêm as duas membranas alinhadas.' },
  { t: 2.3, title: '5. Receptores GABA-A', text: 'Duas moléculas de GABA abrem o receptor, um anel de cinco subunidades com um canal de Cl⁻ no meio. O Cl⁻ entra e abaixa ou segura o potencial da membrana: é o potencial pós-sináptico inibitório (PPSI), que atrasa ou interrompe os disparos. Os receptores ficam a ~11 nm um do outro, presos por uma folha fina de gefirina (medido em neurônios de rato em cultura por Liu et al. 2020).' },
  { t: 4.2, title: '6. Recaptação', text: 'O GABA sai da fenda e é recolhido pelos transportadores GAT-1, sobretudo nos axônios, e GAT-3, na glia (Jin et al. 2011). Quando muitos impulsos chegam em sequência, parte dele alcança os receptores GABA-B, fora da sinapse, que inibem por mais tempo e também reduzem a liberação (Kaneda e Kita 2005, em ratos).' },
  { t: 5.2, title: '7. Reciclagem das vesículas', text: 'A membrana das vesículas é recuperada por endocitose: forma-se um broto revestido de clatrina, a dinamina o estrangula, ele perde o revestimento, é recarregado com GABA e volta a se ancorar na zona ativa.' },
].map((s) => (s.raw ? { t: s.t, title: s.title, text: s.text } : { t: s.t, title: tr(s.title), text: tr(s.text) }));

export const GABA_SHAFT = {
  kind: 'gaba', turn: TURN, shapes: gabaShapes, steps: gabaSteps, postGlow: 0x4a70ff,
  axonY: G.axonY, axonC: axonC(G), axonR: axonR(G), axonTubules: [[-2600, -380], [380, 1900]], naX: [[-3600, -620, 40], [640, 2500, 14]],
  shaftTubules: { list: [[110, -190], [-90, 170], [-240, -50], [30, 270]], from: -1100, to: 1100, at: alongX(G) },
  mitos: () => [{ c: new V3(170, 620, 40), rot: new THREE.Euler(0.2, 0.3, 1.31) }], mitoColors: [0xf08a7a, 0xd85a5a, 0xff7a70],
  zones: [[0, 0]], zoneR: 150, docked: 9, fuse: 3, dockAt: (n, rng) => (n < 4 ? rng.range(10, 70) : rng.range(70, 140)),
  reserve: { n: 230, x: 520, y: 640, z: 470, clear: 300 }, dots: 12, vesicleDetail: [22, 16], oval: true,
  moreVesicles: (shape, rng) => G.others.flatMap((o) => { const { c } = terminalFrame(G, o); return fill(rng, o.glu ? shape.glu : shape.gaba, [c.x - 420, c.y - 420, c.z - 420, c.x + 420, c.y + 420, c.z + 420], 24, { dot: o.glu ? GLUTAMATE : GABA, oval: !o.glu }); }),
  scaffolds: 9, adhesions: 16, adhesionR: [12, 34],
  transmitter: GABA, pool: 760, perFrame: 9, receptors: [['GABA', 195, 145]], camkii: 0, zoneIons: 1,
  spread: (x, z) => Math.hypot(x, z), contactR: 225, rimR: 560, gap: gapOf(G), confine: confineIn(G),
  // shares chosen to show the many failures, not measured
  release: (rng) => { const x = rng.next(), n = x < 0.35 ? 0 : x < 0.75 ? 1 : x < 0.95 ? 2 : 3; return [n > 0, n > 1, n > 2]; }, firstRelease: [true, true, false],
  pits: (shape) => [0.5, 2.6, 4.5].map((a) => { const n = new V3(), p = new V3(Math.cos(a) * 345, 70, Math.sin(a) * 300); shape.pre.project(p, n); return { p, n }; }),
  perisynaptic: (shape) => Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2 + 0.3, n = new V3(), p = new V3(Math.cos(a) * 330, -10, Math.sin(a) * 275); shape.post.project(p, n); return { p, n }; }),
  periGeo: gababGeo, transporterGeo: gatGeo,
  transporters: onGlia(34, (rng) => new V3(rng.range(-620, 520), rng.range(-260, 380), rng.range(-640, -230))),
  dendMitos: () => [[-1000, -150, 60, 1000], [900, -120, -150, 900]].map(([x, dy, dz, len]) => ({ p: new V3(x, G.axis + dy, dz), len, rot: along(0.03) })),
  buildInside(scene, g, rng) {
    reticulum(G, scene, g, [[130, 60, 26], [-20, -290, 22]]);
    const o = G.others.find(x => x.glu), F = terminalFrame(G, o), c = new V3(o.x, 0, 0).add(new V3(0, G.axis, 0)).addScaledVector(F.radial, G.R), n = new V3();
    scene.shape.post.project(c, n);
    density(g, rng, scene.shape.post, c, n, 170);
    scene.excitatory = F.c.clone();
  },
  labels: (s) => [
    { text: tr('Botão de um axônio do estriado (GABA)'), pos: new V3(-640, 900, 0), minL: -7.6, maxL: -5.4 },
    { text: tr('Vesículas sinápticas cheias de GABA, algumas ovais'), pos: new V3(-330, 320, 0), minL: -7.0, maxL: -5.6 },
    { text: tr('Mitocôndria (produz ATP)'), pos: new V3(330, 700, 60), minL: -7.0, maxL: -5.6 },
    { text: tr('Zona ativa: canais de Ca²⁺, SNAREs'), pos: new V3(120, 70, 0), minL: -7.6, maxL: -6.0 },
    { text: tr('Fenda sináptica (~20 nm)'), pos: new V3(-330, 0, 0), minL: -7.6, maxL: -5.8 },
    { text: tr('Membrana: bicamada de fosfolipídios'), pos: new V3(0, 13, -205), minL: -7.6, maxL: -6.7 },
    { text: tr('Receptores GABA-A (canais de Cl⁻)'), pos: new V3(-60, -6, 0), minL: -7.6, maxL: -6.2 },
    { text: tr('Gefirina: folha fina sob os receptores'), pos: new V3(-150, -26, 0), minL: -7.4, maxL: -6.2 },
    { text: tr('Neurexina–neuroligina-2 (adesão)'), pos: s.adhesionPos[0].clone(), minL: -7.6, maxL: -6.6 },
    { text: tr('Receptor GABA-B'), pos: s.periPos[0].p.clone(), minL: -7.6, maxL: -6.4 },
    { text: tr('Endocitose (clatrina)'), pos: s.pits[0].p.clone(), minL: -7.3, maxL: -6.0 },
    { text: tr('Dendrito do neurônio em foco, sem espinho'), pos: new V3(420, G.axis - 120, 200), minL: -6.9, maxL: -5.3 },
    { text: tr('Outros terminais cobrem o dendrito'), pos: terminalFrame(G, G.others[0]).c.clone(), minL: -6.4, maxL: -5.3 },
    { text: tr('Terminal excitatório, do núcleo subtalâmico (glutamato)'), pos: s.excitatory.clone(), minL: -6.6, maxL: -5.3 },
    { text: tr('Mitocôndria do dendrito'), pos: s.dendMitos[1].clone().add(new V3(0, -60, 0)), minL: -6.6, maxL: -5.6 },
    { text: tr('Axônio amielínico: segue até o próximo botão'), pos: new V3(-3200, G.axonY + 260, 0), minL: -6.6, maxL: -5.3 },
    { text: tr('Glia: transportadores GAT-3'), pos: s.transp[0].p.clone(), minL: -7.0, maxL: -5.5 },
  ],
};

// ------------------------------------------------------------------ thalamus
const T = SHAFT_SYN.sensory;
const ZONES = [[0, 0], [570, 20], [-560, -25], [1035, -30], [-1030, 30], [290, 430], [-280, 425], [285, -430], [-290, -425]];
const PITS = [[0, 230], [570, 250], [-560, -255], [860, -200], [-830, 210], [80, 400], [-480, 330], [500, -330], [-70, -380]];
const sensorySteps = [
  { t: 0.0, title: '1. Potencial de ação', text: 'O impulso chega por um axônio sensorial: o da retina, no tálamo visual; os do tronco encefálico e da medula, no tálamo do tato; os do colículo inferior, no da audição.' },
  { t: 0.8, title: '2. Entrada de Ca²⁺', text: 'Os canais de Ca²⁺ dependentes de voltagem se abrem ao mesmo tempo em todas as zonas ativas do terminal. O Ca²⁺ entra e forma nanodomínios de alta concentração a poucos nanômetros das vesículas ancoradas.' },
  { t: 1.3, title: '3. Fusão das vesículas', text: 'Cada zona ativa libera ou não, por conta própria: em ratos, a probabilidade foi de 0,37 com 1 mM de Ca²⁺ e de 0,70 com 2 mM (Budisantoso et al. 2012). Como são muitas zonas, sempre há liberação em algumas: a transmissão quase nunca falha.' },
  { t: 1.9, title: '4. Difusão na fenda', text: 'O glutamato atravessa a fenda em menos de 1 µs (aqui em câmera muito lenta). Não há glia entre as zonas ativas vizinhas, e o glutamato de uma chega também às outras.' },
  { t: 2.3, title: '5. Receptores AMPA e NMDA', text: 'Os receptores AMPA abrem e deixam entrar Na⁺; os NMDA se somam quando a membrana já está despolarizada. As correntes de todas as zonas se juntam no mesmo dendrito grosso, perto do soma: por isso poucos axônios destes bastam para fazer o neurônio de relé disparar.' },
  { t: 3.0, title: '6. Inibição ao lado', text: 'O mesmo terminal excita o terminal de um interneurônio, que responde liberando GABA sobre o mesmo dendrito. Esse arranjo de três peças, a tríade, encurta a resposta do neurônio de relé.' },
  { t: 4.2, title: '7. Recaptação', text: 'A glia envolve o conjunto por fora, e é lá que os transportadores EAAT recolhem o glutamato.' },
  { t: 5.2, title: '8. Reciclagem das vesículas', text: 'A membrana das vesículas é recuperada por endocitose, entre uma zona ativa e outra, recarregada com glutamato e devolvida ao terminal. Impulsos muito próximos encontram menos vesículas prontas, e a resposta diminui (depressão).' },
].map((s) => ({ t: s.t, title: tr(s.title), text: tr(s.text) }));

export const SENSORY_SHAFT = {
  kind: 'sensory', turn: TURN, shapes: sensoryShapes, steps: sensorySteps,
  axonY: T.axonY, axonC: axonC(T), axonR: axonR(T), axonTubules: [[-3900, -1700]], naX: [[-3900, -2150, 44]],
  shaftTubules: { list: [[60, -470], [-190, 380], [-480, -120], [70, 540]], from: -1300, to: 1300, at: alongX(T) },
  mitos: () => [[-1150, 720, 160], [-520, 950, -470], [120, 1180, 120], [650, 760, 520], [850, 960, -330], [1240, 900, 170], [-420, 520, 430]].map(([x, y, z], i) => ({ c: new V3(x, y, z), rot: new THREE.Euler(0.2 * Math.sin(i * 2.1), 0.5 * Math.sin(i * 1.7), Math.PI / 2 + 0.35 * Math.sin(i * 2.9)) })),
  mitoColors: [0xf0c0b4, 0xe0a49a, 0xf0b4a8],   // these terminals are known by their pale mitochondria
  zones: ZONES, zoneR: 100, docked: 4, fuse: 1, dockAt: (n, rng) => (n < 1 ? rng.range(0, 20) : rng.range(56, 88)),
  reserve: { n: 440, x: 1850, y: 1300, z: 950, clear: 1500 }, dots: 9, vesicleDetail: [16, 11],
  moreVesicles: (shape, rng) => [...[[-60, 20], [35, -45], [45, 50], [-20, -80]].map(([x, z]) => ({ p: new V3(F2.c[0] + x, 10 + MEM + 27, F2.c[2] + z), docked: true, dot: GABA, oval: true })),
    ...fill(rng, shape.side, [F2.c[0] - 500, 90, F2.c[2] - 420, F2.c[0] + 500, F2.c[1] + 300, F2.c[2] + 420], 60, { dot: GABA, oval: true })],
  moreReceptors: (rng) => { const L = []; for (let k = 0; L.length < 80 && k < 9000; k++) { const a = rng.range(0, 6.2832), r = 105 * Math.sqrt(rng.next()), p = new V3(F2.c[0] + Math.cos(a) * r, SURF, F2.c[2] + Math.sin(a) * r); if (L.every(o => o.p.distanceTo(p) > 11)) L.push({ p, kind: 'GABA' }); } return L; },
  scaffolds: 5, adhesions: 6, adhesionR: [14, 40],
  transmitter: GLUTAMATE, pool: 1000, perFrame: 6, receptors: [['NMDA', 5, 55], ['AMPA', 20, 95]], camkii: 18, zoneIons: 0.35,
  morePools: [['gaba', 150, 0.55, GABA]],
  spread: (x, z) => Math.hypot(x / 1.9, z), contactR: 600, rimR: 850, gap: gapOf(T), confine: confineIn(T),
  release: (rng) => ZONES.map(() => rng.next() < 0.45), firstRelease: ZONES.map((_, i) => i % 2 === 0),
  pits: () => PITS.map(([x, z]) => ({ p: new V3(x, 10, z), n: new V3(0, -1, 0) })),
  transporters: onGlia(46, (rng) => new V3(rng.range(-1700, 1900), rng.range(-420, 700), rng.range(-1300, -560))),
  dendMitos: () => [[-1000, -190, 200, 1100], [900, -330, -230, 1200], [1900, 20, 330, 900]].map(([x, dy, dz, len]) => ({ p: new V3(x, T.axis + dy, dz), len, rot: along(0.02) })),
  buildInside(scene, g, rng) {
    reticulum(T, scene, g, [[190, -200, 28], [-80, 610, 24], [-560, 300, 26]]);
    // the synapse of the sensory terminal on that of the interneuron
    const c = new V3(F2.c[0] - 260, F2.c[1] + 300, F2.c[2]), n = new V3();
    scene.shape.side.project(c, n);
    density(g, rng, scene.shape.side, c, n, 95);
    scene.triad = c;
  },
  // the terminal of the interneuron is excited, and releases GABA on the same dendrite
  animate(s, dt, tau, rng) {
    const ramp = (a, b) => Math.min(1, Math.max(0, (tau - a) / (b - a))), some = tau >= 0 && s.nFuse > 0;
    s.U.ampSide.value = some ? ramp(2.4, 2.8) * (1 - ramp(3.6, 4.4)) : 0;
    s.sideOpen = some ? ramp(3.1, 3.3) * (1 - ramp(4.0, 4.6)) : 0;
    if (some && tau > 2.95 && tau < 3.25) for (let k = 0; k < 4; k++) s.spawn('gaba', new V3(F2.c[0] + rng.range(-60, 60), 8, F2.c[2] + rng.range(-60, 60)), new V3(rng.range(-60, 60), -80, rng.range(-60, 60)), rng.range(1.0, 1.7));
    const d = new V3();
    s.stepParticles('gaba', dt, (p, v) => {
      rng.unit(d); v.addScaledVector(d, 1100 * dt).multiplyScalar(Math.pow(0.04, dt)); p.addScaledVector(v, dt);
      if (p.y > 9) { p.y = 9; v.y = -Math.abs(v.y); }
      if (p.y < -9) { p.y = -9; v.y = Math.abs(v.y); }
      return Math.hypot(p.x - F2.c[0], p.z - F2.c[2]) < 260;
    });
  },
  labels: (s) => [
    { text: tr('Terminal sensorial grande, com muitas zonas ativas'), pos: new V3(-900, 1350, 0), minL: -7.0, maxL: -5.2 },
    { text: tr('Vesículas sinápticas (~40 nm) cheias de glutamato'), pos: new V3(-330, 420, 0), minL: -7.0, maxL: -5.6 },
    { text: tr('Mitocôndrias claras'), pos: new V3(150, 1180, 120), minL: -6.9, maxL: -5.5 },
    { text: tr('Zona ativa: canais de Ca²⁺, SNAREs'), pos: new V3(90, 70, 0), minL: -7.6, maxL: -6.2 },
    { text: tr('Zona ativa vizinha, a ~0,6 µm'), pos: new V3(570, 60, 20), minL: -6.9, maxL: -5.7 },
    { text: tr('Fenda sináptica (~20 nm)'), pos: new V3(-230, 0, 0), minL: -7.6, maxL: -5.9 },
    { text: tr('Membrana: bicamada de fosfolipídios'), pos: new V3(0, 13, -205), minL: -7.6, maxL: -6.7 },
    { text: tr('Receptores AMPA (vermelho) e NMDA (roxo)'), pos: new V3(-50, -6, 0), minL: -7.6, maxL: -6.4 },
    { text: tr('Densidade pós-sináptica (PSD-95, Homer, Shank)'), pos: new V3(-110, -45, 0), minL: -7.3, maxL: -6.3 },
    { text: tr('Neurexina–neuroligina (adesão)'), pos: s.adhesionPos[0].clone(), minL: -7.6, maxL: -6.6 },
    { text: tr('Endocitose (clatrina)'), pos: s.pits[0].p.clone(), minL: -7.3, maxL: -6.2 },
    { text: tr('Dendrito grosso do neurônio de relé'), pos: new V3(-300, T.axis - 200, 300), minL: -6.8, maxL: -5.2 },
    { text: tr('Terminal de um interneurônio (GABA): forma a tríade'), pos: new V3(F2.c[0], F2.c[1] + 90, F2.c[2]), minL: -6.7, maxL: -5.2 },
    { text: tr('Receptores GABA-A (canais de Cl⁻)'), pos: new V3(F2.c[0], -14, F2.c[2]), minL: -6.7, maxL: -5.9 },
    { text: tr('Mitocôndria do dendrito'), pos: s.dendMitos[1].clone().add(new V3(0, -60, 0)), minL: -6.6, maxL: -5.6 },
    { text: tr('Axônio sensorial'), pos: new V3(-3000, T.axonY + 200, 0), minL: -6.6, maxL: -5.2 },
    { text: tr('Glia em volta do conjunto: transportadores EAAT'), pos: s.transp[0].p.clone(), minL: -7.0, maxL: -5.4 },
  ],
};
