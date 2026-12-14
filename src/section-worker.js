// Web Worker of the histological section: cuts the brain meshes with a plane and builds the
// acceleration grid that the stain shader reads. Runs off the main thread so that moving the cut
// (the knife sliding in while zooming) never stalls rendering.

const GRID = 96;          // cells per side of the grid over the cut face
const DMAX = 5.5;         // mm: farthest distance to a contour the stain needs (thickest cortex + margin)
const TEXW = 2048;

let M = null;             // { pos[], idx[], sign[], kind[], prof[] } per mesh
let C = null;             // culling chunks
let W = null;             // oriented area and centroid of each cortical chunk (winding number)

self.onmessage = (e) => {
  const d = e.data;
  if (d.type === 'init') { M = d.meshes; C = d.chunks; W = windingChunks(); return; }
  if (d.type === 'slice') {
    const t0 = performance.now();
    const r = slice(d);
    r.ms = performance.now() - t0;
    self.postMessage(r, [r.seg.buffer, r.listF.buffer, r.cell.buffer, r.segs.buffer, r.list.buffer]);
  }
};

function slice({ id, point, m, e2, R, visible }) {
  // e1 = e2 × m
  const e1 = norm([e2[1] * m[2] - e2[2] * m[1], e2[2] * m[0] - e2[0] * m[2], e2[0] * m[1] - e2[1] * m[0]]);
  const [mx, my, mz] = m, [ax, ay, az] = e1, [bx, by, bz] = e2, [ox, oy, oz] = point;
  const d0 = mx * ox + my * oy + mz * oz;
  const ext = R + DMAX;
  const segs = [];
  const P = [0, 0, 0, 0, 0, 0];
  for (let c = 0; c < C.cm.length; c++) {
    const mi = C.cm[c];
    if (!visible[mi]) continue;
    const dist = mx * C.cx[c] + my * C.cy[c] + mz * C.cz[c] - d0, r = C.cr[c];
    if (dist > r || dist < -r) continue;
    const rx = C.cx[c] - ox, ry = C.cy[c] - oy, rz = C.cz[c] - oz;
    if (Math.abs(ax * rx + ay * ry + az * rz) > ext + r || Math.abs(bx * rx + by * ry + bz * rz) > ext + r) continue;
    const pos = M.pos[mi], idx = M.idx[mi], sign = M.sign[mi];
    for (let t = C.c0[c]; t < C.c1[c]; t++) {
      const ia = idx[t * 3] * 3, ib = idx[t * 3 + 1] * 3, ic = idx[t * 3 + 2] * 3;
      const da = mx * pos[ia] + my * pos[ia + 1] + mz * pos[ia + 2] - d0;
      const db = mx * pos[ib] + my * pos[ib + 1] + mz * pos[ib + 2] - d0;
      const dc = mx * pos[ic] + my * pos[ic + 1] + mz * pos[ic + 2] - d0;
      if ((da > 0 && db > 0 && dc > 0) || (da < 0 && db < 0 && dc < 0)) continue;
      let n = 0;
      const edge = (p, q, dp, dq) => {
        if (n < 2 && (dp < 0) !== (dq < 0)) {
          const f = dp / (dp - dq), o = n * 3;
          P[o] = pos[p] + (pos[q] - pos[p]) * f; P[o + 1] = pos[p + 1] + (pos[q + 1] - pos[p + 1]) * f; P[o + 2] = pos[p + 2] + (pos[q + 2] - pos[p + 2]) * f;
          n++;
        }
      };
      edge(ia, ib, da, db); edge(ib, ic, db, dc); edge(ic, ia, dc, da);
      if (n < 2) continue;
      let x0 = ax * (P[0] - ox) + ay * (P[1] - oy) + az * (P[2] - oz);
      let y0 = bx * (P[0] - ox) + by * (P[1] - oy) + bz * (P[2] - oz);
      let x1 = ax * (P[3] - ox) + ay * (P[4] - oy) + az * (P[5] - oz);
      let y1 = bx * (P[3] - ox) + by * (P[4] - oy) + bz * (P[5] - oz);
      if ((x0 > ext && x1 > ext) || (x0 < -ext && x1 < -ext) || (y0 > ext && y1 > ext) || (y0 < -ext && y1 < -ext)) continue;
      const dx = x1 - x0, dy = y1 - y0;
      if (dx * dx + dy * dy < 1e-12) continue;
      // face normal (oriented out of the tissue) projected on the plane decides the segment direction
      const ux = pos[ib] - pos[ia], uy = pos[ib + 1] - pos[ia + 1], uz = pos[ib + 2] - pos[ia + 2];
      const vx = pos[ic] - pos[ia], vy = pos[ic + 1] - pos[ia + 1], vz = pos[ic + 2] - pos[ia + 2];
      const Nx = (uy * vz - uz * vy) * sign, Ny = (uz * vx - ux * vz) * sign, Nz = (ux * vy - uy * vx) * sign;
      const nx = Nx * ax + Ny * ay + Nz * az, ny = Nx * bx + Ny * by + Nz * bz;
      if (dy * nx - dx * ny < 0) { const tx = x0, ty = y0; x0 = x1; y0 = y1; x1 = tx; y1 = ty; }
      segs.push(x0, y0, x1, y1, mi);
    }
  }
  // inside the pial surface, for points far from every contour (see winding)
  const visKey = visible.join('');
  if (visKey !== windKey) { windKey = visKey; windCache.clear(); }
  const inPial = (x, y) => insideAt(ox + ax * x + bx * y, oy + ay * x + by * y, oz + az * x + bz * y, visible);
  return { id, e1, ...buildGrid(segs, R, inPial) };
}

// The pial surface is open: the medial wall (which has no region in the atlas) is missing. Whether
// a point is inside the brain is therefore decided by the generalised winding number (sum of the
// solid angles of the oriented triangles / 4 pi), which stays ~1 inside and ~0 outside even with a
// hole, instead of propagating inside/outside from the contours (that leaked through the hole and
// left straight bands of "outside" deep in the brain). Far chunks count as one oriented area.
function windingChunks() {
  const n = C.cm.length, w = { ax: new Float64Array(n), ay: new Float64Array(n), az: new Float64Array(n), px: new Float64Array(n), py: new Float64Array(n), pz: new Float64Array(n), ok: new Uint8Array(n) };
  for (let c = 0; c < n; c++) {
    const mi = C.cm[c];
    if (M.kind[mi] !== 0) continue;
    const pos = M.pos[mi], idx = M.idx[mi], sg = M.sign[mi];
    let sx = 0, sy = 0, sz = 0, wx = 0, wy = 0, wz = 0, sa = 0;
    for (let t = C.c0[c]; t < C.c1[c]; t++) {
      const ia = idx[t * 3] * 3, ib = idx[t * 3 + 1] * 3, ic = idx[t * 3 + 2] * 3;
      const ux = pos[ib] - pos[ia], uy = pos[ib + 1] - pos[ia + 1], uz = pos[ib + 2] - pos[ia + 2];
      const vx = pos[ic] - pos[ia], vy = pos[ic + 1] - pos[ia + 1], vz = pos[ic + 2] - pos[ia + 2];
      const nx = (uy * vz - uz * vy) * 0.5 * sg, ny = (uz * vx - ux * vz) * 0.5 * sg, nz = (ux * vy - uy * vx) * 0.5 * sg;
      const a = Math.sqrt(nx * nx + ny * ny + nz * nz);
      sx += nx; sy += ny; sz += nz; sa += a;
      wx += a * (pos[ia] + pos[ib] + pos[ic]) / 3; wy += a * (pos[ia + 1] + pos[ib + 1] + pos[ic + 1]) / 3; wz += a * (pos[ia + 2] + pos[ib + 2] + pos[ic + 2]) / 3;
    }
    if (sa <= 0) continue;
    w.ax[c] = sx; w.ay[c] = sy; w.az[c] = sz; w.px[c] = wx / sa; w.py[c] = wy / sa; w.pz[c] = wz / sa; w.ok[c] = 1;
  }
  // per triangle of the cortex (near chunks): centroid, oriented area, squared size
  w.tri = M.idx.map((idx, mi) => {
    if (M.kind[mi] !== 0) return null;
    const pos = M.pos[mi], sg = M.sign[mi], nt = idx.length / 3, T = new Float32Array(nt * 7);
    for (let t = 0; t < nt; t++) {
      const ia = idx[t * 3] * 3, ib = idx[t * 3 + 1] * 3, ic = idx[t * 3 + 2] * 3;
      const ux = pos[ib] - pos[ia], uy = pos[ib + 1] - pos[ia + 1], uz = pos[ib + 2] - pos[ia + 2];
      const vx = pos[ic] - pos[ia], vy = pos[ic + 1] - pos[ia + 1], vz = pos[ic + 2] - pos[ia + 2];
      const o = t * 7;
      T[o] = (pos[ia] + pos[ib] + pos[ic]) / 3; T[o + 1] = (pos[ia + 1] + pos[ib + 1] + pos[ic + 1]) / 3; T[o + 2] = (pos[ia + 2] + pos[ib + 2] + pos[ic + 2]) / 3;
      T[o + 3] = (uy * vz - uz * vy) * 0.5 * sg; T[o + 4] = (uz * vx - ux * vz) * 0.5 * sg; T[o + 5] = (ux * vy - uy * vx) * 0.5 * sg;
      T[o + 6] = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz);
    }
    return T;
  });
  return w;
}
// The answer does not depend on the cut: it is kept per 2 mm voxel, so the slices that follow
// (the knife moving a little while zooming) reuse almost all of it.
const VOX = 2, windCache = new Map();
let windKey = '';
function insideAt(x, y, z, visible) {
  const i = Math.round(x / VOX), j = Math.round(y / VOX), k = Math.round(z / VOX);
  const key = ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  let v = windCache.get(key);
  if (v === undefined) { v = winding(i * VOX, j * VOX, k * VOX, visible) > 0.5; windCache.set(key, v); }
  return v;
}
function winding(x, y, z, visible) {
  let om = 0;
  for (let c = 0; c < C.cm.length; c++) {
    if (!W.ok[c] || !visible[C.cm[c]]) continue;
    const dx = W.px[c] - x, dy = W.py[c] - y, dz = W.pz[c] - z, d2 = dx * dx + dy * dy + dz * dz, r = C.cr[c] * 1.3;
    if (d2 > r * r) { om += (W.ax[c] * dx + W.ay[c] * dy + W.az[c] * dz) / (d2 * Math.sqrt(d2)); continue; }
    // near: triangle by triangle, each as an oriented area unless the point is close to it, then
    // its exact solid angle (Van Oosterom and Strackee)
    const mi = C.cm[c], pos = M.pos[mi], idx = M.idx[mi], sg = M.sign[mi], T = W.tri[mi];
    for (let t = C.c0[c]; t < C.c1[c]; t++) {
      const o = t * 7, ex = T[o] - x, ey = T[o + 1] - y, ez = T[o + 2] - z, e2 = ex * ex + ey * ey + ez * ez;
      if (e2 > 9 * T[o + 6]) { om += (T[o + 3] * ex + T[o + 4] * ey + T[o + 5] * ez) / (e2 * Math.sqrt(e2)); continue; }
      const ia = idx[t * 3] * 3, ib = idx[t * 3 + 1] * 3, ic = idx[t * 3 + 2] * 3;
      const a0 = pos[ia] - x, a1 = pos[ia + 1] - y, a2 = pos[ia + 2] - z;
      const b0 = pos[ib] - x, b1 = pos[ib + 1] - y, b2 = pos[ib + 2] - z;
      const c0 = pos[ic] - x, c1 = pos[ic + 1] - y, c2 = pos[ic + 2] - z;
      const la = Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2), lb = Math.sqrt(b0 * b0 + b1 * b1 + b2 * b2), lc = Math.sqrt(c0 * c0 + c1 * c1 + c2 * c2);
      const det = a0 * (b1 * c2 - b2 * c1) - a1 * (b0 * c2 - b2 * c0) + a2 * (b0 * c1 - b1 * c0);
      const den = la * lb * lc + (a0 * b0 + a1 * b1 + a2 * b2) * lc + (a0 * c0 + a1 * c1 + a2 * c2) * lb + (b0 * c0 + b1 * c1 + b2 * c2) * la;
      om += 2 * Math.atan2(det, den) * sg;
    }
  }
  return om / (4 * Math.PI);
}

function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

// Per cell, the list of segments the shader must test. The shader only needs, at every pixel, the
// nearest pial segment and the nearest segment of each subcortical mesh, so a segment is kept in a
// cell only if it can be that nearest one somewhere in the cell: its distance to the cell centre is
// at most (nearest distance of its group at the centre) + cell diagonal. This keeps the lists short.
function buildGrid(segs, R, inPial) {
  const S = segs.length / 5, N = GRID, cs = (2 * R) / N, h = cs * 0.7072, reach = DMAX + h;
  const candS = new Array(N * N), candD = new Array(N * N);
  const near = new Map();       // sub mesh -> { d, s } nearest distance / sign at cell centres
  const pialD = new Float32Array(N * N).fill(1e9), pialS = new Float32Array(N * N);
  for (let i = 0; i < S; i++) {
    const x0 = segs[i * 5], y0 = segs[i * 5 + 1], x1 = segs[i * 5 + 2], y1 = segs[i * 5 + 3], mi = segs[i * 5 + 4];
    const sub = M.kind[mi] === 1;
    let D = pialD, Sg = pialS;
    if (sub) { let rec = near.get(mi); if (!rec) { rec = { d: new Float32Array(N * N).fill(1e9), s: new Float32Array(N * N) }; near.set(mi, rec); } D = rec.d; Sg = rec.s; }
    const ia = Math.max(0, Math.floor((Math.min(x0, x1) - reach + R) / cs)), ib = Math.min(N - 1, Math.floor((Math.max(x0, x1) + reach + R) / cs));
    const ja = Math.max(0, Math.floor((Math.min(y0, y1) - reach + R) / cs)), jb = Math.min(N - 1, Math.floor((Math.max(y0, y1) + reach + R) / cs));
    const dx = x1 - x0, dy = y1 - y0, ll = dx * dx + dy * dy;
    for (let j = ja; j <= jb; j++) {
      const py = -R + (j + 0.5) * cs;
      for (let ii = ia; ii <= ib; ii++) {
        const px = -R + (ii + 0.5) * cs;
        let t = ((px - x0) * dx + (py - y0) * dy) / ll; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const vx = px - x0 - dx * t, vy = py - y0 - dy * t;
        const d = Math.sqrt(vx * vx + vy * vy);
        if (d > reach) continue;
        const k = j * N + ii;
        (candS[k] || (candS[k] = [])).push(i);
        (candD[k] || (candD[k] = [])).push(d);
        const sg = vx * dy - vy * dx;
        if (d < D[k] - 1e-9 || (Math.abs(d - D[k]) <= 1e-9 && Math.abs(sg) > Math.abs(Sg[k]))) { D[k] = d; Sg[k] = sg; }
      }
    }
  }
  // Inside/outside at cell centres without a nearby contour: flood-fill from cells that have one.
  const flood = (D, Sg) => {
    const st = new Int8Array(N * N).fill(-1), q = new Int32Array(N * N);
    let qh = 0, qt = 0;
    for (let k = 0; k < N * N; k++) if (D[k] < 1e8) { st[k] = Sg[k] < 0 ? 1 : 0; q[qt++] = k; }
    if (!qt) return null;
    while (qh < qt) {
      const k = q[qh++], i = k % N, j = (k / N) | 0, s = st[k];
      if (i > 0 && st[k - 1] < 0) { st[k - 1] = s; q[qt++] = k - 1; }
      if (i < N - 1 && st[k + 1] < 0) { st[k + 1] = s; q[qt++] = k + 1; }
      if (j > 0 && st[k - N] < 0) { st[k - N] = s; q[qt++] = k - N; }
      if (j < N - 1 && st[k + N] < 0) { st[k + N] = s; q[qt++] = k + N; }
    }
    return st;
  };
  // pial: cells with a contour nearby keep its side; the others ask the winding number
  // number (computed on a coarser grid: it only changes across a surface, and those cells have a
  // contour; the hole is wide)
  const pialIn = new Int8Array(N * N), G = 4, coarse = new Map();
  for (let k = 0; k < N * N; k++) {
    if (pialD[k] < 1e8) { pialIn[k] = pialS[k] < 0 ? 1 : 0; continue; }
    const ci = Math.min(N - 1, ((k % N) / G | 0) * G + (G >> 1)), cj = Math.min(N - 1, (((k / N) | 0) / G | 0) * G + (G >> 1)), ck = cj * N + ci;
    let v = coarse.get(ck);
    if (v === undefined) { v = inPial(-R + (ci + 0.5) * cs, -R + (cj + 0.5) * cs) ? 1 : 0; coarse.set(ck, v); }
    pialIn[k] = v;
  }
  const subDefault = new Float32Array(N * N).fill(-1);
  for (const [mi, rec] of near) {
    const st = flood(rec.d, rec.s);
    if (!st) continue;
    for (let k = 0; k < N * N; k++) if (st[k] === 1 && rec.d[k] >= 1e8 && subDefault[k] < 0) subDefault[k] = mi;
  }

  // prune and pack
  const keep = [];
  const cell = new Float32Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    const L = candS[k], start = keep.length;
    if (L) {
      const Ld = candD[k];
      for (let n = 0; n < L.length; n++) {
        const mi = segs[L[n] * 5 + 4];
        const best = M.kind[mi] === 1 ? near.get(mi).d[k] : pialD[k];
        if (Ld[n] <= best + 2 * h + 1e-6) keep.push(L[n]);
      }
    }
    cell[k * 4] = start; cell[k * 4 + 1] = keep.length - start;
    cell[k * 4 + 2] = pialIn[k]; cell[k * 4 + 3] = subDefault[k];
  }
  const arc = pialArclength(segs, S);
  const total = keep.length, list = Int32Array.from(keep);
  const segRows = Math.max(1, Math.ceil((2 * S) / TEXW)), seg = new Float32Array(TEXW * segRows * 4);
  for (let i = 0; i < S; i++) {
    const mi = segs[i * 5 + 4], o = i * 8;
    seg[o] = segs[i * 5]; seg[o + 1] = segs[i * 5 + 1]; seg[o + 2] = segs[i * 5 + 2]; seg[o + 3] = segs[i * 5 + 3];
    seg[o + 4] = arc[i]; seg[o + 5] = M.prof[mi]; seg[o + 6] = M.kind[mi]; seg[o + 7] = mi;
  }
  const listRows = Math.max(1, Math.ceil(total / TEXW)), listF = new Float32Array(TEXW * listRows);
  for (let i = 0; i < total; i++) listF[i] = list[i];
  return { seg, segRows, listF, listRows, cell, segs: Float32Array.from(segs), arc, list, R, N, cs };
}

// Arclength along the pial contour at the start of each segment (mm). The stain lines the cells up
// in radial columns across the cortex: the column coordinate is the position along the pia of the
// nearest pial point, so the columns stay perpendicular to the surface on the crowns, the banks
// and the fundi alike. Segments are chained by their shared end points; each chain counts from
// its point nearest to the centre of the cut.
function pialArclength(segs, S) {
  const arc = new Float32Array(S);
  const key = (x, y) => Math.round(x * 2e4) + ',' + Math.round(y * 2e4);
  const byStart = new Map(), byEnd = new Map();
  for (let i = 0; i < S; i++) {
    if (M.kind[segs[i * 5 + 4]] !== 0) continue;
    byStart.set(key(segs[i * 5], segs[i * 5 + 1]), i);
    byEnd.set(key(segs[i * 5 + 2], segs[i * 5 + 3]), i);
  }
  const seen = new Uint8Array(S);
  for (let i = 0; i < S; i++) {
    if (seen[i] || M.kind[segs[i * 5 + 4]] !== 0) continue;
    // back to the start of the chain (or once around a closed loop)
    let j = i;
    for (let n = 0; n < S; n++) {
      const p = byEnd.get(key(segs[j * 5], segs[j * 5 + 1]));
      if (p === undefined || p === i || seen[p]) break;
      j = p;
    }
    const chain = [];
    let s = 0, best = Infinity, s0 = 0;
    while (j !== undefined && !seen[j]) {
      seen[j] = 1; chain.push(j); arc[j] = s;
      const x0 = segs[j * 5], y0 = segs[j * 5 + 1], dx = segs[j * 5 + 2] - x0, dy = segs[j * 5 + 3] - y0, l = Math.sqrt(dx * dx + dy * dy);
      let t = -(x0 * dx + y0 * dy) / Math.max(l * l, 1e-14); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x0 + dx * t, y0 + dy * t);
      if (d < best) { best = d; s0 = s + t * l; }
      s += l;
      j = byStart.get(key(segs[j * 5 + 2], segs[j * 5 + 3]));
    }
    for (const k of chain) arc[k] -= s0;
  }
  return arc;
}
