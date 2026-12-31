// Procedural neuron morphology: branches grown by biased random walks, then rendered
// either as glowing line segments (population) or as tapered tubes (focal neuron).
import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  constructor(seed) { this.r = mulberry32(seed); }
  next() { return this.r(); }
  range(a, b) { return a + (b - a) * this.r(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  gauss() { let u = 0, v = 0; while (!u) u = this.r(); while (!v) v = this.r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  unit(out = new THREE.Vector3()) {
    const z = this.range(-1, 1), t = this.range(0, Math.PI * 2), s = Math.sqrt(1 - z * z);
    return out.set(s * Math.cos(t), z, s * Math.sin(t));
  }
  // random direction in the horizontal plane, optionally tilted
  horiz(tilt = 0, out = new THREE.Vector3()) {
    const t = this.range(0, Math.PI * 2);
    return out.set(Math.cos(t), tilt, Math.sin(t)).normalize();
  }
}

const _tmp = new THREE.Vector3();

/**
 * Grow a branch (and its children) by a biased random walk.
 * o: { step, jitter, bias(Vector3), biasW, branchP, maxDepth, spread, childLen:[a,b],
 *      r0, taper, kind:'dend'|'axon'|'apical', yMin, yMax, planar(Vector3 normal), childOpts }
 * Each branch: { pts:[V3], dists:[num], radii:[num], kind, depth }
 */
export function grow(rng, branches, p0, dir, len, o, depth = 0, d0 = 0, r0 = o.r0 ?? 1) {
  const step = o.step ?? 6;
  const pts = [p0.clone()], dists = [d0], radii = [r0];
  const p = p0.clone(), d = dir.clone().normalize();
  const n = Math.max(2, Math.ceil(len / step));
  const r1 = r0 * (o.taper ?? 0.45);
  for (let i = 1; i <= n; i++) {
    d.addScaledVector(rng.unit(_tmp), o.jitter ?? 0.2);
    if (o.bias && (o.biasAll || depth === 0)) d.addScaledVector(o.bias, o.biasW ?? 0.1);
    if (o.planar) d.addScaledVector(o.planar, -d.dot(o.planar) * 0.9);
    d.normalize();
    p.addScaledVector(d, step);
    if (o.yMax !== undefined && p.y > o.yMax) { p.y = o.yMax - rng.range(0, 3); d.y = -Math.abs(d.y) * 0.5; d.normalize(); }
    if (o.yMin !== undefined && p.y < o.yMin) { p.y = o.yMin + rng.range(0, 3); d.y = Math.abs(d.y) * 0.5; d.normalize(); }
    const t = i / n;
    pts.push(p.clone()); dists.push(d0 + i * step); radii.push(r0 + (r1 - r0) * t);
    if (depth < (o.maxDepth ?? 2) && i < n - 1 && branches.length < 1500 && rng.next() < (o.branchP ?? 0.05)) {
      const co = o.childOpts || o;
      const nd = d.clone().addScaledVector(rng.unit(), o.spread ?? 0.9).normalize();
      const rem = (n - i) * step;
      const cl = co.fixedLen ? rng.range(co.fixedLen[0], co.fixedLen[1]) : rem * rng.range(0.5, 0.95);
      grow(rng, branches, p, nd, cl, co, depth + 1, d0 + i * step, Math.max(0.25, radii[radii.length - 1] * 0.75));
    }
  }
  branches.push({ pts, dists, radii, kind: o.kind || 'dend', depth });
  return p.clone();
}

/** Append neuron branches to line buffers. */
export class LineBuffer {
  constructor() { this.pos = []; this.col = []; this.dist = []; this.phase = []; this.rate = []; this.amp = []; }
  // The action potential starts in the initial segment of the axon (~AIS µm from the soma): along the
  // axon it keeps its size, back over the soma and the dendrites it gets smaller with the distance
  // (cell.backProp, µm). dist: path from the start.
  addCell(cell, phase, rate) {
    const AIS = 25, back = cell.backProp ?? 220;
    const path = (b, d) => (b.kind === 'axon' ? Math.abs(d - AIS) : d + AIS), amp = (b, d) => (b.kind === 'axon' ? 1 : Math.exp(-d / back));
    for (const b of cell.branches) {
      const c = b.kind === 'axon' ? cell.axonColor || cell.color.map(v => v * 0.55) : cell.color;
      const k = b.kind === 'axon' ? 1 : 0.85;
      for (let i = 0; i < b.pts.length - 1; i++) {
        const a = b.pts[i], e = b.pts[i + 1];
        this.pos.push(a.x, a.y, a.z, e.x, e.y, e.z);
        this.col.push(c[0] * k, c[1] * k, c[2] * k, c[0] * k, c[1] * k, c[2] * k);
        this.dist.push(path(b, b.dists[i]), path(b, b.dists[i + 1]));
        this.amp.push(amp(b, b.dists[i]), amp(b, b.dists[i + 1]));
        this.phase.push(phase, phase); this.rate.push(rate, rate);
      }
    }
  }
  addPolyline(pts, color, phase = 0, rate = 0) {
    let d = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], e = pts[i + 1], l = a.distanceTo(e);
      this.pos.push(a.x, a.y, a.z, e.x, e.y, e.z);
      this.col.push(...color, ...color);
      this.dist.push(d, d + l); d += l; this.amp.push(1, 1);
      this.phase.push(phase, phase); this.rate.push(rate, rate);
    }
  }
  build(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('dist', new THREE.Float32BufferAttribute(this.dist, 1));
    g.setAttribute('phase', new THREE.Float32BufferAttribute(this.phase, 1));
    g.setAttribute('rate', new THREE.Float32BufferAttribute(this.rate, 1));
    g.setAttribute('amp', new THREE.Float32BufferAttribute(this.amp, 1));
    const l = new THREE.LineSegments(g, material);
    l.frustumCulled = false;
    return l;
  }
}

/**
 * Neurites drawn like a Golgi impregnation over the Nissl section (dark, tinted by cell type),
 * with action potentials travelling from the start of the axon as bright pulses. Lines fade out near
 * |x| = halfW so the sample of stained neurons blends into the surrounding section. While the
 * overall fade rises, each neuron appears at its own moment (from its pulse phase, see stagger()),
 * so the impregnation fills in cell by cell instead of the whole sample at once.
 */
// GLSL: when a cell with this phase appears as the fade goes 0 → 1 (also used by the somata)
export const STAGGER_GLSL = 'float stagger(float ph, float f) { float s = fract(ph * 7.31 + 0.37) * 0.6; return smoothstep(s, s + 0.4, f); }';

export function makeNeuriteMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, fade: { value: 1 }, halfW: { value: 1e9 }, dark: { value: 0 } },
    vertexShader: /* glsl */`
      attribute vec3 aColor; attribute float dist; attribute float phase; attribute float rate; attribute float amp;
      uniform float time; uniform float halfW; uniform float fade; varying vec3 vColor; varying float vPulse; varying float vEdge;
      varying float vStag;
      ${STAGGER_GLSL}
      void main() {
        vStag = stagger(phase, fade);
        float cycle = fract(time * rate + phase);
        float front = cycle * 3000.0 - 200.0;
        float dd = dist - front;
        vPulse = exp(-dd * dd / 3200.0) * step(0.001, rate) * amp;
        vColor = aColor;
        vEdge = 1.0 - smoothstep(0.7 * halfW, 1.02 * halfW, abs(position.x));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float dark; varying vec3 vColor; varying float vPulse; varying float vEdge; varying float vStag;
      void main() {
        float p = clamp(vPulse * 1.6, 0.0, 1.0);
        // over the pale stained section: dark tinted lines (Golgi); over black: bright, glowing pulses
        vec3 cLight = mix(vColor * 0.34, min(vec3(1.0), vColor * 1.2 + 0.12), p);
        vec3 cDark = mix(vColor * 1.1, vec3(1.0), p * 0.85);
        vec3 c = mix(cLight, cDark, dark);
        // axons and fibres carry dimmer colours than dendrites: draw them fainter
        float lum = clamp(dot(vColor, vec3(0.3, 0.5, 0.2)) * 1.5, 0.0, 1.0);
        float base = mix(mix(0.18, 0.7, lum), mix(0.3, 0.85, lum), dark);
        gl_FragColor = vec4(c, vStag * vEdge * (base + 0.45 * p));
      }`,
    transparent: true, depthWrite: false,
  });
}

/** Round soft points with size in world units (for Nissl-like cell-body clouds). */
export function makeDotMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { pxScale: { value: 800 }, fade: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float size; attribute vec3 aColor; uniform float pxScale;
      varying vec3 vC; varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float s = size * pxScale / max(-mv.z, 0.0001);
        vA = (1.0 - smoothstep(18.0, 60.0, s)) * step(0.0, -mv.z);
        gl_PointSize = clamp(s, 1.5, 90.0);
        vC = aColor;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float fade; varying vec3 vC; varying float vA;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q);
        if (r > 1.0) discard;
        float a = (1.0 - r) * vA * fade;
        gl_FragColor = vec4(vC * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

/** Build a tapered tube mesh geometry from branches (parallel-transport frames). */
export function buildTubes(branches, radial = 8, radiusScale = 1) {
  const pos = [], nor = [], idx = [];
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), v = new THREE.Vector3();
  for (const br of branches) {
    const P = br.pts, n = P.length;
    if (n < 2) continue;
    const base = pos.length / 3;
    T.subVectors(P[1], P[0]).normalize();
    N.set(0, 1, 0); if (Math.abs(T.y) > 0.9) N.set(1, 0, 0);
    N.addScaledVector(T, -N.dot(T)).normalize();
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        const a = P[Math.max(0, i - 1)], c = P[Math.min(n - 1, i + 1)];
        T.subVectors(c, a).normalize();
        N.addScaledVector(T, -N.dot(T)).normalize();
      }
      B.crossVectors(T, N);
      const r = br.radii[i] * radiusScale;
      for (let j = 0; j < radial; j++) {
        const ang = (j / radial) * Math.PI * 2;
        v.copy(N).multiplyScalar(Math.cos(ang)).addScaledVector(B, Math.sin(ang));
        pos.push(P[i].x + v.x * r, P[i].y + v.y * r, P[i].z + v.z * r);
        nor.push(v.x, v.y, v.z);
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = base + i * radial + j, b = base + i * radial + ((j + 1) % radial);
        const c = a + radial, d = b + radial;
        idx.push(a, b, c, b, d, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Pyramidal soma: a rounded base tapering upward into the apical dendrite (unit size). */
export function pyramidSomaGeometry(seg = 20) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = y > 0 ? 1 - 0.78 * Math.pow(y, 0.9) : 1 + 0.08 * y;
    p.setXYZ(i, x * k, y > 0 ? y * 1.7 : y * 0.85, z * k);
  }
  g.computeVertexNormals();
  return g;
}
