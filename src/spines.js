// Dendritic spines and presynaptic boutons at the micrometre scale (units: µm).
//
// Spine shapes are drawn from a continuum, not from fixed classes: in 3D reconstructions of
// ~8000 spines of human layer III pyramidal neurons (cingulate cortex), every parameter has a
// unimodal distribution (Ofer et al. 2022, data of Benavides-Piccione et al. 2013): head volume
// median ~0.3 µm³ (range 0.03–1.6); neck length median 0.57–0.61 µm in the spines whose head and
// neck could be told apart, 0.73–0.88 µm with the repaired ones (Eyal et al. 2018 cite 1.34 ± 0.50 µm
// from the same data); neck diameter ~0.24 ± 0.08 µm (Eyal et al. 2018; ~0.34 µm in light microscopy,
// which blurs thin necks). Used here: head volume median 0.32 µm³, neck length median 0.75 µm, neck
// diameter median 0.22 µm (0.1–0.4).
// Heads are not spheres (mean sphericity ~0.86) and the PSD side is flattened against the bouton.
// A few spines have no neck (stubby), a few are branched with two heads, and rare long thin
// protrusions without a synapse are filopodia (uncommon in the adult cortex).
//
// Boutons are en passant varicosities of thin unmyelinated axons: oblong, ~1 µm long, on an axon
// ~0.15–0.2 µm thick (Shepherd and Harris 1998), with a flat active zone 20 nm from the PSD. The
// axon is drawn a few µm on each side and fades out, as it goes on through the neuropil.
//
// Each shape is a tube swept along a curved centre line with a varying radius, so the neck flares
// into the dendrite and widens into the head without a seam; a low-frequency noise makes the
// membrane uneven.
import * as THREE from 'three';
import { makeNoise, smooth01 } from './cellshape.js';
import { Rng } from './morph.js';

const V3 = THREE.Vector3;
const SPINE_COL = new THREE.Color(0xffdcaa), BOUTON_COL = new THREE.Color(0x5ab8ff);

// Sweeps rings (centre c, radius r, optional ellipticity sx/sz, colour col = [r,g,b,a]) into
// out = { pos, col, idx }. Frames follow the centre line by parallel transport.
function sweep(rings, nRad, out, opts = {}) {
  const n = rings.length, base = out.pos.length / 3;
  const T = rings.map((_, i) => rings[Math.min(n - 1, i + 1)].c.clone().sub(rings[Math.max(0, i - 1)].c).normalize());
  const u = (opts.ref ?? new V3(1, 0, 0)).clone();
  if (Math.abs(u.dot(T[0])) > 0.95) u.set(0, 0, 1);
  const v = new V3(), d = new V3(), p = new V3();
  for (let i = 0; i < n; i++) {
    u.addScaledVector(T[i], -u.dot(T[i])).normalize();
    v.crossVectors(T[i], u);
    const R = rings[i];
    for (let j = 0; j < nRad; j++) {
      const a = (j / nRad) * 2 * Math.PI;
      d.copy(u).multiplyScalar(Math.cos(a) * (R.sx ?? 1)).addScaledVector(v, Math.sin(a) * (R.sz ?? 1));
      p.copy(R.c).addScaledVector(d, R.r);
      if (opts.noise && R.r > 0) p.addScaledVector(d, R.r * (R.amp ?? 0.08) * opts.noise(p.x, p.y, p.z));
      if (opts.flat) {   // clamp onto a plane (the flat synaptic face)
        const { o, nrm, test } = opts.flat;
        if (!test || test(p)) { const s = p.clone().sub(o).dot(nrm); if (s > 0) p.addScaledVector(nrm, -s); }
      }
      out.pos.push(p.x, p.y, p.z);
      out.col.push(...R.col);
    }
  }
  // quads between rings that are not fully opaque go to the second group (drawn transparent)
  for (let i = 0; i < n - 1; i++) {
    const dst = rings[i].col[3] < 0.999 || rings[i + 1].col[3] < 0.999 ? (out.idxF ??= []) : out.idx;
    for (let j = 0; j < nRad; j++) {
      const a = base + i * nRad + j, b = base + i * nRad + (j + 1) % nRad;
      dst.push(a, b, a + nRad, b, b + nRad, a + nRad);
    }
  }
}

function toGeometry(out) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 4));
  const idx = out.idx.concat(out.idxF ?? []);
  g.setIndex(out.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.addGroup(0, out.idx.length, 0);                          // opaque: spine, bouton, axon
  g.addGroup(out.idx.length, idx.length - out.idx.length, 1);   // the axon's faded ends
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

const lerp = (a, b, t) => a + (b - a) * t;
const spineCol = (a = 1) => [SPINE_COL.r, SPINE_COL.g, SPINE_COL.b, a];
const boutonCol = (a = 1) => [BOUTON_COL.r, BOUTON_COL.g, BOUTON_COL.b, a];

// One spine (neck + head) from the base (y = 0, just inside the dendrite) along a bent centre
// line. Returns the contact (centre of the flattened PSD face) and its outward normal.
function spineShape(P, out, nRad, nNeck, nHead, noise, ref) {
  const hy = P.headR * P.elong, th0 = Math.asin(Math.min(0.95, P.neckR / P.headR));
  const neckTop = Math.max(0.02, P.neckL);
  const hc = neckTop + hy * Math.cos(th0), top = hc + hy;
  const centre = (y) => {
    const t = Math.min(1, Math.max(0, y / top));
    const along = P.dir.clone().multiplyScalar(y);
    return along.addScaledVector(P.bendA, Math.sin(Math.PI * t)).addScaledVector(P.bendB, t * t);
  };
  const rings = [];
  const yb = -0.06, flareR = P.neckR * 1.8 + 0.06;
  for (let k = 0; k <= nNeck; k++) {
    const y = lerp(yb, neckTop, k / nNeck);
    const f = Math.exp(-Math.max(0, y - yb) / 0.09);
    const mid = Math.sin(Math.PI * Math.min(1, Math.max(0, y / neckTop)));
    rings.push({ c: centre(y), r: lerp(P.neckR * (1 - 0.15 * mid), flareR, f), col: spineCol(), amp: 0.12 });
  }
  for (let k = 1; k <= nHead; k++) {
    const th = lerp(th0, Math.PI, k / nHead);
    const y = hc - hy * Math.cos(th);
    rings.push({ c: centre(y), r: P.headR * Math.sin(th), sx: 1, sz: P.squash, col: spineCol(), amp: 0.07 });
  }
  const tipC = centre(top), nrm = tipC.clone().sub(centre(top - 0.05)).normalize();
  const o = tipC.clone().addScaledVector(nrm, -hy * (P.psd ?? 0.14));
  sweep(rings, nRad, out, { noise, flat: P.synapse ? { o, nrm } : null, ref });
  return { contact: o, normal: nrm };
}

// An en passant bouton on an axon that passes the contact: in a frame with the active zone on the
// plane y = 0 (facing -y) and the axon along x. M maps that frame into the spine's frame.
function boutonShape(B, M, out, nRad, N, noise) {
  const L = B.reach, rings = [];
  for (let i = 0; i < N; i++) {
    const s = (i / (N - 1)) * 2 - 1, x = Math.sign(s) * Math.pow(Math.abs(s), 1.7) * L;
    // the varicosity: an ellipse in profile, joined smoothly to the axon (soft maximum)
    const e = B.r * Math.sqrt(Math.max(0, 1 - (x / B.half) ** 2)), k = 0.05;
    const r = 0.5 * (e + B.axR + Math.sqrt((e - B.axR) ** 2 + k * k));
    const g = Math.min(1, Math.max(0, (r - B.axR) / (B.r - B.axR)));
    const cy = lerp(B.r * 1.15 + B.dy * smooth01(B.half, L, Math.abs(x)) * Math.sign(x), B.r * 0.9, g);
    const cz = B.dz * smooth01(B.half, L, Math.abs(x)) * Math.sign(x);
    // the axon fades out at its ends
    const a = 1 - smooth01(L * 0.55, L, Math.abs(x));
    rings.push({ c: new V3(x, cy, cz).applyMatrix4(M), r, col: boutonCol(a), amp: g > 0.3 ? 0.08 : 0.05 });
  }
  const o = new V3(0, 0, 0).applyMatrix4(M), nrm = new V3(0, -1, 0).transformDirection(M);
  sweep(rings, nRad, out, { noise, flat: { o, nrm, test: (p) => p.distanceTo(o) < B.r * 1.4 } });
}

// Frame of a bouton at a contact: y along the contact normal, x (the axon) at angle a around it.
function contactFrame(contact, normal, a) {
  const y = normal.clone().normalize();
  let x = new V3(1, 0, 0); if (Math.abs(x.dot(y)) > 0.9) x.set(0, 0, 1);
  x.addScaledVector(y, -x.dot(y)).normalize();
  x.applyAxisAngle(y, a);
  const z = new V3().crossVectors(x, y);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(contact.clone().addScaledVector(y, 0.02));
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const logn = (rng, med, s, a, b) => clamp(med * Math.exp(s * rng.gauss()), a, b);

// Detail of the two versions of each shape: near the point in focus (hi) and elsewhere (lo).
const RES = {
  hi: { rad: 20, neck: 1.75, head: 14, bRad: 12, bN: 40 },
  lo: { rad: 6, neck: 0.75, head: 4, bRad: 5, bN: 14 },
};

// A set of spine shapes (each with the boutons that contact it) and their weights: the instanced
// spines of the focal neuron pick from these. Each shape comes in two levels of detail. Deterministic.
export function buildSpineVariants(count = 28) {
  const rng = new Rng(9137);
  const variants = [];
  for (let v = 0; v < count; v++) {
    const kind = v < 2 ? 'filopodium' : v < 5 ? 'stubby' : v < 7 ? 'branched' : 'spine';
    const noise = makeNoise(rng, 0.7, 5);
    const heads = kind === 'branched' ? 2 : 1;
    const trunk = kind === 'branched' ? rng.range(0.25, 0.45) : 0;
    const parts = [];
    for (let h = 0; h < heads; h++) {
      const headV = kind === 'filopodium' ? 0.004 : logn(rng, kind === 'stubby' ? 0.2 : 0.32, 0.6, 0.03, 1.4) * (heads > 1 ? 0.6 : 1);
      const headR = Math.cbrt(headV * 3 / (4 * Math.PI));
      const neckR = kind === 'filopodium' ? rng.range(0.05, 0.075)
        : kind === 'stubby' ? headR * rng.range(0.7, 0.85)
          : Math.min(headR * 0.7, logn(rng, 0.11, 0.35, 0.05, 0.2));
      const neckL = kind === 'filopodium' ? rng.range(1.6, 2.8) : kind === 'stubby' ? rng.range(0.02, 0.12) : logn(rng, 0.75, 0.55, 0.15, 2.4);
      const tilt = kind === 'branched' ? (h ? 1 : -1) * rng.range(0.45, 0.7) : rng.range(0, 0.35);
      const az = rng.range(0, Math.PI * 2);
      const dir = new V3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az)).normalize();
      const bendScale = kind === 'filopodium' ? 0.35 : 0.12 * (neckL + headR);
      const P = {
        dir, neckR, neckL: neckL + trunk, headR, elong: kind === 'filopodium' ? 1.6 : rng.range(0.95, 1.3), squash: rng.range(0.8, 1.0),
        bendA: rng.unit().multiplyScalar(bendScale * rng.range(0.3, 1)), bendB: rng.unit().multiplyScalar(bendScale * rng.range(0, 0.6)),
        synapse: kind !== 'filopodium', psd: rng.range(0.1, 0.2),
      };
      P.bendA.addScaledVector(dir, -P.bendA.dot(dir)); P.bendB.addScaledVector(dir, -P.bendB.dot(dir));
      const nNeck = kind === 'stubby' ? 2 : kind === 'filopodium' ? 7 : 4;
      const part = { P, nNeck };
      if (P.synapse) {
        const rB = Math.min(0.7, headR * rng.range(0.95, 1.35) + 0.08);   // boutons up to ~1.4 µm across
        part.B = { r: rB, half: rB * rng.range(1.1, 1.5), axR: rng.range(0.07, 0.1), reach: rng.range(2.4, 3.4),
          dy: rng.range(-0.4, 0.4), dz: rng.range(-0.5, 0.5) };
        part.roll = rng.range(0, Math.PI * 2);
      }
      parts.push(part);
    }
    const build = (R) => {
      const out = { pos: [], col: [], idx: [] };
      for (const { P, nNeck, B, roll } of parts) {
        const { contact, normal } = spineShape(P, out, R.rad, Math.max(1, Math.round(nNeck * R.neck)), R.head, noise);
        if (B) boutonShape(B, contactFrame(contact, normal, roll), out, R.bRad, R.bN, noise);
      }
      return toGeometry(out);
    };
    variants.push({ hi: build(RES.hi), lo: build(RES.lo), kind, weight: kind === 'filopodium' ? 0.25 : kind === 'branched' ? 0.6 : 1 });
  }
  return variants;
}

// Synapse-scene geometry, in µm (see synapse.js: cleft at y = 0 there): the spine that the view
// dives into is drawn with the same neck, head and bouton, so that the cross-fade lines up. Its
// base is at y = 0 and the cleft at y = 1.52 here. The axon goes on for ±36 µm along x, with
// further varicosities every few µm.
export function buildDiveGeometry() {
  const C = 1.52;
  const out = { pos: [], col: [], idx: [] };
  const rng = new Rng(523);
  const noise = makeNoise(rng, 0.6, 5);
  // neck (synapse.js: NECK, neckX, neckR) and head (HEAD: centre -0.29, r 0.34, flat at -0.01)
  const rings = [];
  const th0 = Math.asin(0.078 / 0.34), hc = C - 0.29, hr = 0.34, neckTop = hc - hr * Math.cos(th0);
  for (let k = 0; k <= 10; k++) {
    const y = lerp(-0.06, neckTop, k / 10);
    const t = Math.min(1, Math.max(0, (C - 0.6 - y) / 0.88)), s = Math.sin(Math.PI * t);
    const f = Math.exp(-Math.max(0, y + 0.06) / 0.1);
    rings.push({ c: new V3(0.03 * s, y, 0), r: lerp(0.078 - 0.014 * s, 0.22, f), col: spineCol(), amp: 0.06 });
  }
  for (let k = 1; k <= 18; k++) {
    const th = lerp(th0, Math.PI, k / 18);
    rings.push({ c: new V3(0, hc - hr * Math.cos(th), 0), r: hr * Math.sin(th), sx: 1.035, sz: 0.965, col: spineCol(), amp: 0.03 });
  }
  sweep(rings, 24, out, { noise, flat: { o: new V3(0, C - 0.01, 0), nrm: new V3(0, 1, 0) } });

  // axon (synapse.js: axonC, axonR) with the bouton (BOUTON: centre 0.44, r 0.48, sx 1.15) and the
  // next varicosity at x = -3.2; beyond, more varicosities and wider bends
  const fadeAx = (x) => smooth01(0.45, 1.3, Math.abs(x)), far = (x) => smooth01(3.5, 9, Math.abs(x));
  const vars = [[-3.2, 0.43, 0.225]];
  for (let x = 4.2; x < 34; x += rng.range(3.2, 6)) vars.push([x, rng.range(0.3, 0.5), rng.range(0.17, 0.3)]);
  for (let x = -7.8; x > -34; x -= rng.range(3.2, 6)) vars.push([x, rng.range(0.3, 0.5), rng.range(0.17, 0.3)]);
  const arings = [];
  for (let x = -36; x <= 36.001;) {
    const ay = C + 0.56 + 0.038 * Math.sin(x / 0.82 + 1.2) * fadeAx(x) + 0.5 * Math.sin(x / 6.5 + 0.8) * far(x);
    const az = 0.062 * Math.sin(x / 1.15 + 0.3) * fadeAx(x) + 0.7 * Math.sin(x / 8.3 + 2.1) * far(x);
    let r = 0.102 + 0.014 * Math.sin(x / 0.64 + 2) + 0.007 * Math.sin(x / 0.24 + 0.7), cy = ay;
    const eb = Math.abs(x) < 0.552 ? 0.48 * Math.sqrt(1 - (x / 0.552) ** 2) : 0;   // the bouton
    if (eb > r) { const w = smooth01(r, 0.48, eb); cy = lerp(ay, C + 0.44, w); r = eb; }
    for (const [vx, hl, vr] of vars) {
      const dx = x - vx;
      if (Math.abs(dx) < hl) { const e = vr * Math.sqrt(1 - (dx / hl) ** 2); if (e > r) r = e; }
    }
    const fa = 1 - smooth01(26, 36, Math.abs(x));
    arings.push({ c: new V3(x, cy, az), r, col: boutonCol(fa), amp: 0.05 });
    x += Math.abs(x) < 1.2 ? 0.035 : Math.abs(x) < 20 ? 0.09 : 0.4;
  }
  sweep(arings, 16, out, { noise, ref: new V3(0, 0, 1), flat: { o: new V3(0, C + 0.01, 0), nrm: new V3(0, -1, 0), test: (p) => Math.abs(p.x) < 0.7 } });
  return toGeometry(out);
}

// Materials for the spines and boutons (colours per vertex): opaque, and for the faded ends of the
// axons transparent without writing depth (so that they do not hide what lies behind them).
export function spineMaterial() {
  const opts = { color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.05, emissive: 0x1a1006 };
  const fade = new THREE.MeshStandardMaterial({ ...opts, transparent: true, depthWrite: false });
  fade.userData.alwaysTransparent = true; fade.userData.noDepth = true;   // see MicroScene.setFade
  return [new THREE.MeshStandardMaterial(opts), fade];
}
