// Organic cell surfaces for the synapse scene (nanometres).
//
// Each cell is a signed distance field: tubes with varying calibre along curved centre lines,
// ellipsoids and plane cuts, joined by smooth unions (so the spine neck flares into the head and
// into the dendrite, and the axon swells into the bouton without a seam), plus a gentle
// undulation of the membrane. The field is turned into a mesh with surface nets, one z slice at a
// time, and every vertex is then pulled exactly onto the surface: flat faces (the synaptic
// contact) stay exactly flat.
import * as THREE from 'three';

const BIG = 1e9;
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Smooth undulation, roughly isotropic: a sum of plane waves of random direction (amplitude ~1).
export function makeNoise(rng, lambda, n = 4) {
  const W = [];
  for (let i = 0; i < n; i++) {
    const d = rng.unit(), f = 2 * Math.PI / (lambda * rng.range(0.6, 1.6));
    W.push([d.x * f, d.y * f, d.z * f, rng.range(0, 2 * Math.PI), rng.range(0.5, 1)]);
  }
  const norm = Math.sqrt(2 / n);
  return (x, y, z) => {
    let s = 0;
    for (let i = 0; i < W.length; i++) { const w = W[i]; s += w[4] * Math.sin(x * w[0] + y * w[1] + z * w[2] + w[3]); }
    return s * norm;
  };
}

// Ellipsoid (approximate distance; exact on the surface)
export function ellipsoid(x, y, z, rx, ry, rz) {
  const a = x / rx, b = y / ry, c = z / rz;
  const k0 = Math.sqrt(a * a + b * b + c * c), k1 = Math.sqrt(a * a / (rx * rx) + b * b / (ry * ry) + c * c / (rz * rz));
  return k1 > 1e-12 ? k0 * (k0 - 1) / k1 : -Math.min(rx, ry, rz);
}

// Rounded cone between a (radius ra) and b (radius rb)
export function cone(x, y, z, a, b, ra, rb) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t);
}

// A field: components with a bounding box, joined by smooth union in order. The box given covers
// the shape; it is widened here by the blend radius k, so the blend is never cut. Outside its box a
// component is ignored.
export class Field {
  constructor() { this.comps = []; }
  add(box, f, k = 0) { this.comps.push({ x0: box[0] - k, y0: box[1] - k, z0: box[2] - k, x1: box[3] + k, y1: box[4] + k, z1: box[5] + k, f, k }); return this; }
  eval(x, y, z) {
    let v = BIG;
    for (const c of this.comps) {
      if (x < c.x0 || x > c.x1 || y < c.y0 || y > c.y1 || z < c.z0 || z > c.z1) continue;
      const d = c.f(x, y, z);
      v = c.k > 0 ? smin(v, d, c.k) : Math.min(v, d);
    }
    return v;
  }
  grad(x, y, z, out, e = 0.5, f0 = this.eval(x, y, z)) {
    return out.set(this.eval(x + e, y, z) - f0, this.eval(x, y + e, z) - f0, this.eval(x, y, z + e) - f0).multiplyScalar(1 / e);
  }
  // pull a point onto the surface (Newton steps along the gradient); returns the outward normal
  project(p, n = new THREE.Vector3(), steps = 10, maxStep = 40) {
    for (let s = 0; s < steps; s++) {
      const f = this.eval(p.x, p.y, p.z);
      this.grad(p.x, p.y, p.z, n, 0.5, f);
      const g2 = Math.max(1e-6, n.lengthSq());
      let k = f / g2;
      const len = Math.abs(k) * Math.sqrt(g2);
      if (len > maxStep) k *= maxStep / len;
      p.addScaledVector(n, -k);
      if (Math.abs(f) < 0.01) break;
    }
    return this.grad(p.x, p.y, p.z, n).normalize();
  }
}

// Surface nets over the box [x0,y0,z0,x1,y1,z1] with cell size h. Returns an indexed geometry
// with outward normals (field gradient).
// Synchronous: the whole mesh at once.
export function surfaceNet(field, box, h) {
  const it = surfaceNetSteps(field, box, h);
  let r;
  do r = it.next(); while (!r.done);
  return r.value;
}

// The same work as a generator that pauses (yield) every few slices and every few thousand
// vertices, so a caller can spread it over idle moments; it returns the geometry.
export function* surfaceNetSteps(field, box, h) {
  const [x0, y0, z0] = box;
  const nx = Math.ceil((box[3] - x0) / h) + 1, ny = Math.ceil((box[4] - y0) / h) + 1, nz = Math.ceil((box[5] - z0) / h) + 1;
  const cx = nx - 1, cy = ny - 1;
  let S0 = new Float32Array(nx * ny), S1 = new Float32Array(nx * ny);
  let C0 = new Int32Array(cx * cy).fill(-1), C1 = new Int32Array(cx * cy).fill(-1);
  const pos = [], idx = [];
  const comps = field.comps;

  const at = (list, x, y, z) => {
    let v = BIG;
    for (const c of list) {
      if (x < c.x0 || x > c.x1 || y < c.y0 || y > c.y1) continue;
      const d = c.f(x, y, z);
      v = c.k > 0 ? smin(v, d, c.k) : Math.min(v, d);
    }
    return v;
  };
  // One z slice, in blocks of B x B samples: a block whose centre is far from the surface (more
  // than the field can change across it) is filled with that value, which has the right sign.
  // It also returns the bounds of the samples inside the cell, so that the cell loops below only
  // visit that part of the slice.
  const B = 8;
  const sample = (k, out) => {
    const z = z0 + k * h;
    const zc = comps.filter(c => z >= c.z0 && z <= c.z1);
    const R = [nx, -1, ny, -1];
    const inside = (i0, i1, j0, j1) => { if (i0 < R[0]) R[0] = i0; if (i1 > R[1]) R[1] = i1; if (j0 < R[2]) R[2] = j0; if (j1 > R[3]) R[3] = j1; };
    if (!zc.length) { out.fill(BIG); return R; }
    for (let jb = 0; jb < ny; jb += B) {
      const je = Math.min(ny, jb + B);
      const bc = zc.filter(c => y0 + (je - 1) * h >= c.y0 && y0 + jb * h <= c.y1);
      for (let ib = 0; ib < nx; ib += B) {
        const ie = Math.min(nx, ib + B);
        const v0 = bc.length ? at(bc, x0 + (ib + ie - 1) * h / 2, y0 + (jb + je - 1) * h / 2, z) : BIG;
        if (Math.abs(v0) > 2 * Math.hypot(ie - 1 - ib, je - 1 - jb) * h / 2 + 30) {
          for (let j = jb; j < je; j++) out.fill(v0, j * nx + ib, j * nx + ie);
          if (v0 < 0) inside(ib, ie - 1, jb, je - 1);
          continue;
        }
        for (let j = jb; j < je; j++) {
          const y = y0 + j * h, row = j * nx;
          const rc = bc.filter(c => y >= c.y0 && y <= c.y1);
          for (let i = ib; i < ie; i++) { const v = out[row + i] = at(rc, x0 + i * h, y, z); if (v < 0) inside(i, i, j, j); }
        }
      }
    }
    return R;
  };
  // the 12 edges of a cell, as corner pairs (corner bit 0 = +x, bit 1 = +y, bit 2 = +z)
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const EA = EDGES.map(e => e[0]), EB = EDGES.map(e => e[1]);
  const cv = new Float64Array(8);
  const quad = (a, b, c, d) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; idx.push(a, b, c, a, c, d); };

  const lo = (v, a) => Math.max(a, v), hi = (v, b) => Math.min(b, v);
  let R0 = sample(0, S0);
  for (let k = 0; k < nz - 1; k++) {
    const R1 = sample(k + 1, S1);
    C1.fill(-1);
    const U = [Math.min(R0[0], R1[0]), Math.max(R0[1], R1[1]), Math.min(R0[2], R1[2]), Math.max(R0[3], R1[3])];
    // vertices of the cells between slices k and k+1 (only cells with a corner inside)
    for (let j = lo(U[2] - 1, 0); j <= hi(U[3], cy - 1); j++) for (let i = lo(U[0] - 1, 0); i <= hi(U[1], cx - 1); i++) {
      const o = j * nx + i;
      cv[0] = S0[o]; cv[1] = S0[o + 1]; cv[2] = S0[o + nx]; cv[3] = S0[o + nx + 1];
      cv[4] = S1[o]; cv[5] = S1[o + 1]; cv[6] = S1[o + nx]; cv[7] = S1[o + nx + 1];
      let m = 0;
      for (let c = 0; c < 8; c++) if (cv[c] < 0) m |= 1 << c;
      if (m === 0 || m === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (let e = 0; e < 12; e++) {
        const a = EA[e], b = EB[e], va = cv[a], vb = cv[b];
        if ((va < 0) === (vb < 0)) continue;
        const t = va / (va - vb);
        sx += (a & 1) + ((b & 1) - (a & 1)) * t;
        sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
        sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
        n++;
      }
      C1[j * cx + i] = pos.length / 3;
      pos.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h);
    }
    // z edges between the two slices: the four cells around them are all in this layer
    for (let j = lo(U[2], 1); j <= hi(U[3], cy - 1); j++) for (let i = lo(U[0], 1); i <= hi(U[1], cx - 1); i++) {
      const o = j * nx + i;
      if ((S0[o] < 0) === (S1[o] < 0)) continue;
      quad(C1[(j - 1) * cx + i - 1], C1[(j - 1) * cx + i], C1[j * cx + i], C1[j * cx + i - 1]);
    }
    // x and y edges on slice k: cells in this layer and the previous one
    if (k > 0) {
      for (let j = lo(R0[2], 1); j <= hi(R0[3], cy - 1); j++) for (let i = lo(R0[0] - 1, 0); i <= hi(R0[1], cx - 1); i++) {
        const o = j * nx + i;
        if ((S0[o] < 0) === (S0[o + 1] < 0)) continue;
        quad(C0[(j - 1) * cx + i], C1[(j - 1) * cx + i], C1[j * cx + i], C0[j * cx + i]);
      }
      for (let j = lo(R0[2] - 1, 0); j <= hi(R0[3], cy - 1); j++) for (let i = lo(R0[0], 1); i <= hi(R0[1], cx - 1); i++) {
        const o = j * nx + i;
        if ((S0[o] < 0) === (S0[o + nx] < 0)) continue;
        quad(C0[j * cx + i - 1], C1[j * cx + i - 1], C1[j * cx + i], C0[j * cx + i]);
      }
    }
    [S0, S1] = [S1, S0]; R0 = R1;
    [C0, C1] = [C1, C0];
    if (k % 4 === 3) yield;
  }

  // pull every vertex onto the surface (one Newton step: the vertices are already within a
  // fraction of a cell, and a flat face comes out exact) and take the normal from the field
  const nor = new Float32Array(pos.length), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let v = 0; v < pos.length; v += 3) {
    p.set(pos[v], pos[v + 1], pos[v + 2]);
    const f = field.eval(p.x, p.y, p.z);
    field.grad(p.x, p.y, p.z, n, 0.5, f);
    const g2 = Math.max(1e-6, n.lengthSq());
    let s = f / g2;
    if (Math.abs(s) * Math.sqrt(g2) > h * 0.5) s = Math.sign(s) * h * 0.5 / Math.sqrt(g2);
    p.addScaledVector(n, -s);
    n.normalize();
    pos[v] = p.x; pos[v + 1] = p.y; pos[v + 2] = p.z;
    nor[v] = n.x; nor[v + 1] = n.y; nor[v + 2] = n.z;
    if (v % 24000 === 23997) yield;
  }
  // wind every triangle so that it faces along the normals
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
    if (fx * (nor[a] + nor[b] + nor[c]) + fy * (nor[a + 1] + nor[b + 1] + nor[c + 1]) + fz * (nor[a + 2] + nor[b + 2] + nor[c + 2]) < 0) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  return g;
}
