// Web Worker of the histological section: cuts the brain meshes with a plane and builds the
// acceleration grid that the stain shader reads. Runs off the main thread so that moving the cut
// (the knife sliding in while zooming) never stalls rendering.

const GRID = 96;          // cells per side of the grid over the cut face
const DMAX = 5.5;         // mm: farthest distance to a contour the stain needs (thickest cortex + margin)
const TEXW = 2048;

let M = null;             // { pos[], idx[], sign[], kind[], prof[], tis[], cbl[], nested[] } per mesh; kind: 0 pia, 1 subcortical, 2 white surface
let nPia = 0;             // meshes of the brain (the white surfaces of the cortex are added after them)
let H = null;             // per mesh, 1 for the triangles of the outer surface of the cerebellum (null: another mesh)
let C = null;             // culling chunks
let W = null;             // oriented area and centroid of each chunk (winding number)
let B = null;             // subcortical meshes: { mi, chunks[], box }
let white = null;         // promise: the white surface is in place (true) or could not be loaded (false)

self.onmessage = async (e) => {
  const d = e.data;
  if (d.type === 'init') {
    M = d.meshes; C = d.chunks; nPia = M.pos.length;
    M.of = {};               // white surface -> the region of the cortex it belongs to
    W = windingChunks(); H = cerebellarHull(); B = subcorticalBoxes();
    white = d.white ? loadWhite(d.white).then(() => true, (err) => { console.warn('white surface:', err); return false; }) : Promise.resolve(false);
    return;
  }
  if (d.type === 'slice') {
    const hasWhite = await white;       // the first cut waits for it, so that the tissue never changes under the view
    const t0 = performance.now();
    let r;
    try { r = slice(d); } catch (err) { self.postMessage({ id: d.id, error: String(err?.stack ?? err) }); return; }   // (this handler is async: worker.onerror would not see it)
    r.ms = performance.now() - t0; r.white = hasWhite;
    self.postMessage(r, [r.seg.buffer, r.listF.buffer, r.cell.buffer, r.segs.buffer, r.list.buffer, r.role.buffer, r.tis.buffer, r.tilt.buffer, r.ends.buffer]);
  }
};

// The white matter surface of this brain (tools/convert-white.ps1): the inner limit of the cortex. It has
// the vertices and triangles of the pial surface, so only the positions are loaded. Each of its pieces
// is added as one more mesh (kind 2). m: the matrix from mesh coordinates to the world (column-major).
async function loadWhite({ url, rawBytes, scale, m }) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  // some servers send .gz files already unpacked
  let u = new Uint8Array(await res.arrayBuffer());
  if (u[0] === 0x1f && u[1] === 0x8b) u = new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if (u.length !== rawBytes) throw new Error(`${u.length} bytes, ${rawBytes} expected`);
  const add = { cx: [], cy: [], cz: [], cr: [], cm: [], c0: [], c1: [] }, meshes = [];
  let o = 0;
  for (let mi = 0; mi < nPia; mi++) {
    if (M.kind[mi] !== 0) continue;
    const n = M.pos[mi].length / 3, len = n * 3, q = new Float32Array(len), pos = new Float32Array(len);
    for (let c = 0; c < 3; c++) for (let i = 0, v = 0; i < n; i++) { const k = o + c * n + i, z = u[k] | (u[k + len] << 8); v += (z >>> 1) ^ -(z & 1); q[i * 3 + c] = v * scale; }
    o += len * 2;
    for (let i = 0; i < len; i += 3) for (let a = 0; a < 3; a++) pos[i + a] = m[a] * q[i] + m[4 + a] * q[i + 1] + m[8 + a] * q[i + 2] + m[12 + a];
    meshes.push({ pos, of: mi });
  }
  if (o !== u.length) throw new Error('unexpected size');
  for (const { pos, of } of meshes) {
    const k = M.pos.length, idx = M.idx[of];
    M.pos.push(pos); M.idx.push(idx); M.sign.push(M.sign[of]); M.kind.push(2); M.prof.push(0); M.tis.push(null); M.cbl.push(0); M.of[k] = of;
    for (let t0 = 0; t0 < idx.length / 3; t0 += 256) {
      const t1 = Math.min(idx.length / 3, t0 + 256), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let j = t0 * 3; j < t1 * 3; j++) for (let a = 0; a < 3; a++) { const v = pos[idx[j] * 3 + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
      add.cx.push((lo[0] + hi[0]) / 2); add.cy.push((lo[1] + hi[1]) / 2); add.cz.push((lo[2] + hi[2]) / 2);
      add.cr.push(Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2); add.cm.push(k); add.c0.push(t0); add.c1.push(t1);
    }
  }
  for (const k in add) { const a = C[k], b = new a.constructor(a.length + add[k].length); b.set(a); b.set(add[k], a.length); C[k] = b; }
  W = windingChunks();   // again, with the new surface
}

function slice({ id, point, m, e2, R, visible }) {
  const shown = (mi) => visible[M.of[mi] ?? mi];
  // e1 = e2 × m
  const e1 = norm([e2[1] * m[2] - e2[2] * m[1], e2[2] * m[0] - e2[0] * m[2], e2[0] * m[1] - e2[1] * m[0]]);
  const [mx, my, mz] = m, [ax, ay, az] = e1, [bx, by, bz] = e2, [ox, oy, oz] = point;
  const d0 = mx * ox + my * oy + mz * oz;
  const ext = R + DMAX;
  // role: 1 = pia of the cerebellum, 2 = its white matter, 3 = white surface of the cortex, 0 = any other;
  // tis: tissue of the pia (index in CORTEX_KEYS); tilt: sine of the angle between the surface and the cut
  const segs = [], role = [], tis = [], tilt = [];
  const P = [0, 0, 0, 0, 0, 0];
  for (let c = 0; c < C.cm.length; c++) {
    const mi = C.cm[c];
    if (!shown(mi)) continue;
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
      if (dx * dx + dy * dy < 4e-6) continue;   // under 2 µm it has no reliable direction; joinEnds closes the gap
      // face normal (oriented out of the tissue) projected on the plane decides the segment direction
      const ux = pos[ib] - pos[ia], uy = pos[ib + 1] - pos[ia + 1], uz = pos[ib + 2] - pos[ia + 2];
      const vx = pos[ic] - pos[ia], vy = pos[ic + 1] - pos[ia + 1], vz = pos[ic + 2] - pos[ia + 2];
      const Nx = (uy * vz - uz * vy) * sign, Ny = (uz * vx - ux * vz) * sign, Nz = (ux * vy - uy * vx) * sign;
      const nx = Nx * ax + Ny * ay + Nz * az, ny = Nx * bx + Ny * by + Nz * bz;
      if (dy * nx - dx * ny < 0) { const tx = x0, ty = y0; x0 = x1; y0 = y1; x1 = tx; y1 = ty; }
      segs.push(x0, y0, x1, y1, mi);
      role.push(M.kind[mi] === 2 ? 3 : H[mi] ? H[mi][t] : M.cbl[mi] === 2 ? 2 : 0);
      tis.push(M.tis[mi] ? M.tis[mi][t] : M.prof[mi]);
      tilt.push(Math.sqrt((nx * nx + ny * ny) / Math.max(1e-20, Nx * Nx + Ny * Ny + Nz * Nz)));
    }
  }
  // inside the pial surface, for points far from every contour (see winding)
  const visKey = visible.join('');
  if (visKey !== windKey) { windKey = visKey; windCache.clear(); }
  const inside = (x, y, kind) => insideAt(ox + ax * x + bx * y, oy + ay * x + by * y, oz + az * x + bz * y, visible, kind);
  const world = (x, y) => [ox + ax * x + bx * y, oy + ay * x + by * y, oz + az * x + bz * y];
  return { id, e1, ...buildGrid(segs, role, tis, tilt, R, inside, world, visible), tilt: Float32Array.from(tilt), thick3: thicknessInSpace(segs, tilt, world, shown) };
}

// Thickness of the cortex at the point of the pia nearest to the centre of the cut (within 5 mm of it), measured in 3D
// instead of in the plane: the mean of the shortest way to the white matter surface and of the shortest way
// back to the pia (Fischl and Dale 2000). For the places where the cut runs along the cortex and the plane has
// no white matter near.
function thicknessInSpace(segs, tilt, world, shown) {
  let best = null, bd = 25;
  for (let i = 0; i < segs.length; i += 5) {
    if (M.kind[segs[i + 4]] !== 0) continue;
    const x0 = segs[i], y0 = segs[i + 1], dx = segs[i + 2] - x0, dy = segs[i + 3] - y0;
    const t = Math.min(1, Math.max(0, -(x0 * dx + y0 * dy) / Math.max(dx * dx + dy * dy, 1e-14))), x = x0 + dx * t, y = y0 + dy * t, d = x * x + y * y;
    if (d < bd) { bd = d; best = { x, y, tilt: tilt[i / 5] }; }
  }
  if (!best) return null;
  const w = nearestInSpace(2, world(best.x, best.y), shown), p = w && nearestInSpace(0, w.p, shown);
  return p ? { ...best, t: (w.d + p.d) / 2 } : null;
}
// The point of the visible surfaces of one kind nearest to p, within 12 mm
function nearestInSpace(kind, p, shown) {
  let bd = 12, bp = null;
  const near = [];
  for (let c = 0; c < C.cm.length; c++) {
    if (M.kind[C.cm[c]] !== kind || !shown(C.cm[c])) continue;
    const low = Math.hypot(C.cx[c] - p[0], C.cy[c] - p[1], C.cz[c] - p[2]) - C.cr[c];
    if (low < bd) near.push([low, c]);
  }
  near.sort((a, b) => a[0] - b[0]);
  const A = [0, 0, 0], B = [0, 0, 0], V = [0, 0, 0];
  for (const [low, c] of near) {
    if (low >= bd) break;
    const pos = M.pos[C.cm[c]], idx = M.idx[C.cm[c]];
    for (let t = C.c0[c]; t < C.c1[c]; t++) {
      const o = idx[t * 3] * 3, a = idx[t * 3 + 1] * 3, b = idx[t * 3 + 2] * 3;
      for (let k = 0; k < 3; k++) { A[k] = pos[a + k] - pos[o + k]; B[k] = pos[b + k] - pos[o + k]; V[k] = p[k] - pos[o + k]; }
      // nearest point o + u A + v B of the triangle
      const aa = A[0] * A[0] + A[1] * A[1] + A[2] * A[2], ab = A[0] * B[0] + A[1] * B[1] + A[2] * B[2], bb = B[0] * B[0] + B[1] * B[1] + B[2] * B[2];
      const av = A[0] * V[0] + A[1] * V[1] + A[2] * V[2], bv = B[0] * V[0] + B[1] * V[1] + B[2] * V[2], det = aa * bb - ab * ab;
      let u = (bb * av - ab * bv) / (det || 1e-20), v = (aa * bv - ab * av) / (det || 1e-20);
      if (u < 0 || v < 0 || u + v > 1 || det < 1e-14) {   // outside: on the nearest of the three sides
        let e = Infinity;
        const side = (u0, v0, du, dv) => {
          const lx = du * du * aa + 2 * du * dv * ab + dv * dv * bb, r = (du * (av - u0 * aa - v0 * ab) + dv * (bv - u0 * ab - v0 * bb)) / (lx || 1e-20), s = Math.min(1, Math.max(0, r));
          const uu = u0 + du * s, vv = v0 + dv * s, f = uu * uu * aa + 2 * uu * vv * ab + vv * vv * bb - 2 * uu * av - 2 * vv * bv;
          if (f < e) { e = f; u = uu; v = vv; }
        };
        side(0, 0, 1, 0); side(0, 0, 0, 1); side(1, 0, -1, 1);
      }
      const x = pos[o] + u * A[0] + v * B[0], y = pos[o + 1] + u * A[1] + v * B[1], z = pos[o + 2] + u * A[2] + v * B[2], d = Math.hypot(x - p[0], y - p[1], z - p[2]);
      if (d < bd) { bd = d; bp = [x, y, z]; }
    }
  }
  return bp ? { d: bd, p: bp } : null;
}

function subcorticalBoxes() {
  const out = [];
  M.pos.forEach((pos, mi) => {
    if (M.kind[mi] !== 1) return;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], chunks = [];
    for (let i = 0; i < pos.length; i++) { const a = i % 3; if (pos[i] < lo[a]) lo[a] = pos[i]; if (pos[i] > hi[a]) hi[a] = pos[i]; }
    for (let c = 0; c < C.cm.length; c++) if (C.cm[c] === mi) chunks.push(c);
    out.push({ mi, chunks, lo, hi });
  });
  // a point can be in two meshes (a nucleus, and the brainstem around it): the inner ones are asked first
  return out.sort((a, b) => (M.nested[b.mi] ? 1 : 0) - (M.nested[a.mi] ? 1 : 0));
}

// The mesh of the cerebellar cortex is a shell: besides the outer surface (under the pia) it has an
// inner wall, against the white matter, and a flat wall on the midline, where the atlas splits the
// vermis into left and right. Neither is a surface of the brain: the layers of the cortex are only
// counted from the triangles that face neither the white matter nor the other half.
function cerebellarHull() {
  const VOX = 1.5, REACH = 1.3;
  const key = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  return M.pos.map((pos, mi) => {
    if (M.cbl[mi] !== 1) return null;
    const grid = new Map();   // vertices of the white matter and of the other half
    M.pos.forEach((q, o) => {
      if (o === mi || !M.cbl[o]) return;
      for (let i = 0; i < q.length; i += 3) {
        const k = key(Math.floor(q[i] / VOX), Math.floor(q[i + 1] / VOX), Math.floor(q[i + 2] / VOX));
        (grid.get(k) ?? grid.set(k, []).get(k)).push(q[i], q[i + 1], q[i + 2]);
      }
    });
    const idx = M.idx[mi], sg = M.sign[mi], out = new Uint8Array(idx.length / 3).fill(1);
    for (let t = 0; t < out.length; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const x = (pos[a] + pos[b] + pos[c]) / 3, y = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
      const gi = Math.floor(x / VOX), gj = Math.floor(y / VOX), gk = Math.floor(z / VOX);
      let bd = REACH * REACH, vx = 0, vy = 0, vz = 0, hit = false;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const L = grid.get(key(gi + i, gj + j, gk + k));
        if (!L) continue;
        for (let n = 0; n < L.length; n += 3) {
          const dx = L[n] - x, dy = L[n + 1] - y, dz = L[n + 2] - z, d = dx * dx + dy * dy + dz * dz;
          if (d < bd) { bd = d; vx = dx; vy = dy; vz = dz; hit = true; }
        }
      }
      if (!hit) continue;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
      const facing = ((uy * wz - uz * wy) * vx + (uz * wx - ux * wz) * vy + (ux * wy - uy * wx) * vz) * sg;
      if (bd < 0.5 * 0.5 || facing > 0) out[t] = 0;
    }
    return out;
  });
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
    if (M.kind[mi] === 1) return null;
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
function insideAt(x, y, z, visible, kind) {
  const i = Math.round(x / VOX), j = Math.round(y / VOX), k = Math.round(z / VOX);
  const key = (((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512)) * 4 + kind;
  let v = windCache.get(key);
  if (v === undefined) { v = winding(i * VOX, j * VOX, k * VOX, visible, kind) > 0.5; windCache.set(key, v); }
  return v;
}
// all the visible surfaces of one kind (0: pia, 2: white matter surface) or one subcortical mesh (its chunks)
function winding(x, y, z, visible, kind, chunks = null) {
  let om = 0;
  for (let n = 0, N = chunks ? chunks.length : W.ok.length; n < N; n++) {
    const c = chunks ? chunks[n] : n;
    if (!W.ok[c] || (!chunks && (M.kind[C.cm[c]] !== kind || !visible[M.of[C.cm[c]] ?? C.cm[c]]))) continue;
    const dx = W.px[c] - x, dy = W.py[c] - y, dz = W.pz[c] - z, d2 = dx * dx + dy * dy + dz * dz, r = C.cr[c] * 1.3;
    if (d2 > r * r) { om += (W.ax[c] * dx + W.ay[c] * dy + W.az[c] * dz) / (d2 * Math.sqrt(d2)); continue; }
    // near: triangle by triangle, each as an oriented area unless the point is close to it, then
    // its exact solid angle (Van Oosterom and Strackee)
    const mi = C.cm[c], pos = M.pos[mi], idx = M.idx[mi], sg = M.sign[mi], T = W.tri[mi];
    for (let t = C.c0[c]; t < C.c1[c]; t++) {
      if (T) {
        const o = t * 7, ex = T[o] - x, ey = T[o + 1] - y, ez = T[o + 2] - z, e2 = ex * ex + ey * ey + ez * ez;
        if (e2 > 9 * T[o + 6]) { om += (T[o + 3] * ex + T[o + 4] * ey + T[o + 5] * ez) / (e2 * Math.sqrt(e2)); continue; }
      }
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
// (The pia, a little more: the position along it is blended over the segments within ~0.6 mm of the nearest.)
function buildGrid(segs, role, tis, tilt, R, inside, world, visible) {
  const S = segs.length / 5, N = GRID, cs = (2 * R) / N, h = cs * 0.7072, reach = DMAX + h;
  const { ends, close, whole } = joinEnds(segs, S, R);
  const centre = (i) => -R + (i + 0.5) * cs;
  const candS = new Array(N * N), candD = new Array(N * N);
  const near = new Map();       // sub mesh -> { d, s } nearest distance / sign at cell centres
  const hullD = new Float32Array(N * N).fill(1e9);   // nearest pia of the cerebellum (role 1)
  const pialS = new Int32Array(N * N).fill(-1);      // the nearest segment of the pia
  const pialD = new Float32Array(N * N).fill(1e9), whiteD = new Float32Array(N * N).fill(1e9);   // white: of the cortex
  for (let i = 0; i < S; i++) {
    const x0 = segs[i * 5], y0 = segs[i * 5 + 1], x1 = segs[i * 5 + 2], y1 = segs[i * 5 + 3], mi = segs[i * 5 + 4];
    const sub = M.kind[mi] === 1;
    let D = M.kind[mi] === 2 ? whiteD : pialD, Sg = null;   // nearest distance and, for the subcortical meshes, side
    if (sub) { let rec = near.get(mi); if (!rec) { rec = { d: new Float32Array(N * N).fill(1e9), s: new Float32Array(N * N) }; near.set(mi, rec); } D = rec.d; Sg = rec.s; }
    const ia = Math.max(0, Math.floor((Math.min(x0, x1) - reach + R) / cs)), ib = Math.min(N - 1, Math.floor((Math.max(x0, x1) + reach + R) / cs));
    const ja = Math.max(0, Math.floor((Math.min(y0, y1) - reach + R) / cs)), jb = Math.min(N - 1, Math.floor((Math.max(y0, y1) + reach + R) / cs));
    const dx = x1 - x0, dy = y1 - y0, ll = dx * dx + dy * dy, l1 = Math.sqrt(ll);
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
        if (role[i] === 1 && d < hullD[k]) hullD[k] = d;
        if (!sub) { if (d < D[k]) { D[k] = d; if (D === pialD) pialS[k] = i; } continue; }
        const sg = (vx * dy - vy * dx) / l1;      // at a corner, two segments are equally near: the one seen more from the front tells the side
        if (d < D[k] - 1e-9 || (Math.abs(d - D[k]) <= 1e-9 && Math.abs(sg) > Math.abs(Sg[k]))) { D[k] = d; Sg[k] = sg; }
      }
    }
  }
  // the lines that close the open contours: only the cells that they cross need them
  close.forEach(({ x0, y0, x1, y1 }, n) => {
    const dx = x1 - x0, dy = y1 - y0, l2 = Math.max(dx * dx + dy * dy, 1e-14);
    for (let k = 0; k < N * N; k++) {
      const px = centre(k % N), py = centre((k / N) | 0), t = Math.min(1, Math.max(0, ((px - x0) * dx + (py - y0) * dy) / l2));
      if (Math.hypot(px - x0 - dx * t, py - y0 - dy * t) <= h) { (candS[k] || (candS[k] = [])).push(S + n); (candD[k] || (candD[k] = [])).push(0); }
    }
  });

  // Winding number of the contours of a surface (kind 0: the pia, 2: the white matter surface) at the centre
  // of every cell: 0 outside, 1 inside, more where the surface folds over itself or the hemispheres touch.
  // From a cell to the next it changes by the contours that lie between their centres; the 3D winding
  // number of the surface at a few cells far from it tells where the count starts. The side of a point
  // follows from that of its cell in the same way (in the shader, and in Section.contoursAt).
  const windingOf = (kind, D) => {
    const ex = new Int8Array(N * N), ey = new Int8Array(N * N), out = new Int8Array(N * N);   // change to the next cell in x, and in y
    const at = (v) => (v + R) / cs - 0.5;
    const cross = (x0, y0, x1, y1) => {
      const u0 = at(x0), v0 = at(y0), u1 = at(x1), v1 = at(y1);
      for (let j = Math.max(0, Math.floor(Math.min(v0, v1))), e = Math.min(N - 1, Math.ceil(Math.max(v0, v1))); j <= e; j++) {
        if ((v0 <= j) === (v1 <= j)) continue;
        const i = Math.ceil(u0 + (j - v0) / (v1 - v0) * (u1 - u0)) - 1;
        if (i >= 0 && i < N - 1) ex[j * N + i] += v1 > v0 ? -1 : 1;
      }
      for (let i = Math.max(0, Math.floor(Math.min(u0, u1))), e = Math.min(N - 1, Math.ceil(Math.max(u0, u1))); i <= e; i++) {
        if ((u0 <= i) === (u1 <= i)) continue;
        const j = Math.ceil(v0 + (i - u0) / (u1 - u0) * (v1 - v0)) - 1;
        if (j >= 0 && j < N - 1) ey[j * N + i] += u1 > u0 ? 1 : -1;
      }
    };
    for (let i = 0; i < S; i++) if (M.kind[segs[i * 5 + 4]] === kind) cross(segs[i * 5], segs[i * 5 + 1], segs[i * 5 + 2], segs[i * 5 + 3]);
    for (const c of close) if (c.kind === kind) cross(c.x0, c.y0, c.x1, c.y1);
    // where to ask: a lattice of cells more than 2.5 mm from the contour (the answers are kept per voxel of 2 mm), and the farthest of all
    const seeds = [];
    let far = 0;
    for (let k = 0; k < N * N; k++) { if (D[k] > D[far]) far = k; if (k % N % 8 === 4 && ((k / N) | 0) % 8 === 4 && D[k] > 2.5) seeds.push({ k, n: 1, v: inside(centre(k % N), centre((k / N) | 0), kind) }); }
    seeds.push({ k: far, n: 3, v: winding(...world(centre(far % N), centre((far / N) | 0)), visible, kind) > 0.5 });
    if (whole[kind]) {
      for (let j = 0; j < N; j++) { if (j) out[j * N] = out[(j - 1) * N] + ey[(j - 1) * N]; for (let i = 1; i < N; i++) out[j * N + i] = out[j * N + i - 1] + ex[j * N + i - 1]; }
      let best = 0, bs = -1;
      for (let o = -3; o <= 3; o++) { let s = 0; for (const q of seeds) if ((out[q.k] + o > 0) === q.v) s += q.n; if (s > bs) { bs = s; best = o; } }
      for (let k = 0; k < N * N; k++) out[k] += best;
      return out;
    }
    // an open contour leaves the count without an answer on its own: each cell takes it from the nearest seed
    const seen = new Uint8Array(N * N), queue = [];
    for (const q of seeds) if (!seen[q.k]) { seen[q.k] = 1; out[q.k] = q.v ? 1 : 0; queue.push(q.k); }
    for (let n = 0; n < queue.length; n++) {
      const k = queue[n], i = k % N, j = (k / N) | 0;
      const go = (q, w) => { if (!seen[q]) { seen[q] = 1; out[q] = w; queue.push(q); } };
      if (i < N - 1) go(k + 1, out[k] + ex[k]);
      if (i > 0) go(k - 1, out[k] - ex[k - 1]);
      if (j < N - 1) go(k + N, out[k] + ey[k]);
      if (j > 0) go(k - N, out[k] - ey[k - N]);
    }
    return out;
  };
  const pialW = windingOf(0, pialD), whiteW = windingOf(2, whiteD);
  // Cortex farther than `reach` from the pia (where the cut runs along it): each cell takes the nearest
  // piece of pia of its neighbours, so that the type of cortex does not depend on which cells have a list.
  const farther = (k, q) => {
    const s = pialS[q];
    if (s < 0 || s === pialS[k]) return;
    const x0 = segs[s * 5], y0 = segs[s * 5 + 1], dx = segs[s * 5 + 2] - x0, dy = segs[s * 5 + 3] - y0, px = centre(k % N) - x0, py = centre((k / N) | 0) - y0;
    const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy))), d = Math.hypot(px - dx * t, py - dy * t);
    if (d < farD[k]) { farD[k] = d; pialS[k] = s; }
  };
  const farD = pialD.slice();
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; if (pialD[k] > reach) { if (i) farther(k, k - 1); if (j) { farther(k, k - N); if (i) farther(k, k - N - 1); if (i < N - 1) farther(k, k - N + 1); } } }
    for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = j * N + i; if (pialD[k] > reach) { if (i < N - 1) farther(k, k + 1); if (j < N - 1) { farther(k, k + N); if (i) farther(k, k + N - 1); if (i < N - 1) farther(k, k + N + 1); } } }
  }
  for (let k = 0; k < N * N; k++) {
    if (pialD[k] <= reach || pialS[k] < 0 || pialW[k] <= 0 || (whiteW[k] > 0 && whiteD[k] > 2 * h)) continue;
    (candS[k] || (candS[k] = [])).push(pialS[k]); (candD[k] || (candD[k] = [])).push(0);
  }

  // subcortical meshes: the winding number of each one too, once per block. (Spreading the side
  // of the nearest cells with a contour let one wrong sign at the edge of a nucleus run out of the brain
  // as a straight bar.)
  const G = 4, subDefault = new Float32Array(N * N).fill(-1);
  for (const { mi, chunks, lo, hi } of B) {
    if (!visible[mi]) continue;
    const d = near.get(mi)?.d;
    for (let bj = 0; bj < N; bj += G) for (let bi = 0; bi < N; bi += G) {
      let v = -1;
      for (let j = bj; j < bj + G; j++) for (let i = bi; i < bi + G; i++) {
        const k = j * N + i;
        if ((d && d[k] < 1e8) || subDefault[k] >= 0) continue;
        if (v < 0) {
          const p = world(centre(i), centre(j)), out = p[0] < lo[0] || p[1] < lo[1] || p[2] < lo[2] || p[0] > hi[0] || p[1] > hi[1] || p[2] > hi[2];
          v = !out && winding(p[0], p[1], p[2], visible, 1, chunks) > 0.5 ? 1 : 0;
        }
        if (v) subDefault[k] = mi;
      }
    }
  }

  // prune and pack
  const wn = (w) => Math.min(15, Math.max(0, w + 4));   // winding number, from -4 to 11, as 0 to 15
  const keep = [];
  const cell = new Float32Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    const L = candS[k], start = keep.length;
    if (L) {
      const Ld = candD[k];
      for (let n = 0; n < L.length; n++) {
        const mi = segs[L[n] * 5 + 4];
        if (L[n] >= S) { keep.push(L[n]); continue; }
        // a structure that the whole cell lies outside of (the shader has room for a few per cell)
        if (M.kind[mi] === 1 && !role[L[n]] && near.get(mi).d[k] > h && near.get(mi).s[k] >= 0) continue;
        const best = M.kind[mi] === 1 ? near.get(mi).d[k] : M.kind[mi] === 2 ? whiteD[k] : pialD[k];
        if (Ld[n] <= best + 2 * h + (M.kind[mi] === 0 ? 0.6 : 1e-6) || (role[L[n]] === 1 && Ld[n] <= hullD[k] + 2 * h + 1e-6)) keep.push(L[n]);
      }
    }
    cell[k * 4] = start; cell[k * 4 + 1] = keep.length - start;
    cell[k * 4 + 2] = wn(pialW[k]) + 16 * wn(whiteW[k]); cell[k * 4 + 3] = subDefault[k] < 0 ? -1 : subDefault[k] + 1000 * M.prof[subDefault[k]];   // mesh and tissue
  }
  const arc = pialArclength(segs, S);
  const total = keep.length, list = Int32Array.from(keep), S1 = S + close.length;
  const segRows = Math.max(1, Math.ceil((2 * S1) / TEXW)), seg = new Float32Array(TEXW * segRows * 4);
  for (let i = 0; i < S; i++) {
    const mi = segs[i * 5 + 4], o = i * 8;
    seg[o] = segs[i * 5]; seg[o + 1] = segs[i * 5 + 1]; seg[o + 2] = segs[i * 5 + 2]; seg[o + 3] = segs[i * 5 + 3];
    // pia: position along it, tissue + 10 × open ends, kind, tilt; white surface: the same, without position and tissue; subcortical: tissue, role, kind, mesh
    seg[o + 4] = M.kind[mi] === 1 ? M.prof[mi] : arc[i]; seg[o + 5] = M.kind[mi] === 1 ? role[i] : tis[i] + 10 * ends[i]; seg[o + 6] = M.kind[mi]; seg[o + 7] = M.kind[mi] === 1 ? mi : tilt[i];
  }
  close.forEach((c, n) => { seg.set([c.x0, c.y0, c.x1, c.y1, 0, 0, 3 + c.kind / 2, 0], (S + n) * 8); });   // kind 3: closes the pia; 4: the white surface
  const listRows = Math.max(1, Math.ceil(total / TEXW)), listF = new Float32Array(TEXW * listRows);
  for (let i = 0; i < total; i++) listF[i] = list[i];
  return { seg, segRows, listF, listRows, cell, segs: Float32Array.from(segs), role: Uint8Array.from(role), tis: Uint8Array.from(tis), ends, close, arc, list, R, N, cs };
}

// Loose ends of the contours. The meshes have cracks of a few µm (vertices that should be one), and at each
// the contour is broken: near a corner, the nearest piece alone would not tell inside from outside. Ends
// closer than JOIN are brought together, in `segs`. The others are real: the surfaces of the cortex are
// open at the medial wall. There straight lines close them, from an end to the nearest one: above and
// below the medial wall, from one hemisphere to the other, so that what lies between them (the corpus
// callosum, the walls of the third ventricle) counts as inside the brain.
// Returns ends: per segment of the cortex, 1: its start is loose; 2: its end; 3: both; close: the lines;
// whole: for each kind of surface, whether its contours are now closed (within the cut).
const JOIN = 0.06;   // mm
const endKey = (x, y) => Math.round(x * 2e4) + ',' + Math.round(y * 2e4);
function joinEnds(segs, S, R) {
  const group = (i) => { const mi = segs[i * 5 + 4]; return M.kind[mi] === 1 ? mi : -M.kind[mi] - 1; };   // pieces that make up one surface
  const n = new Map(), out = new Uint8Array(S), loose = [], grid = new Map();
  const at = (i, o) => group(i) + ':' + endKey(segs[i * 5 + o], segs[i * 5 + o + 1]);
  for (let i = 0; i < S; i++) for (const o of [0, 2]) { const k = at(i, o); n.set(k, (n.get(k) ?? 0) + 1); }
  for (let i = 0; i < S; i++) for (const o of [0, 2]) if (n.get(at(i, o)) === 1) loose.push({ i, o, g: group(i), x: segs[i * 5 + o], y: segs[i * 5 + o + 1], used: false });
  const cell = (x, y) => Math.floor(x / JOIN) * 65536 + Math.floor(y / JOIN);
  for (const e of loose) { const k = cell(e.x, e.y); (grid.get(k) ?? grid.set(k, []).get(k)).push(e); }
  for (const e of loose) {
    if (e.used) continue;
    let best = null, bd = JOIN;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const f of grid.get(cell(e.x + a * JOIN, e.y + b * JOIN)) ?? []) {
      const d = Math.hypot(f.x - e.x, f.y - e.y);
      if (f !== e && !f.used && f.g === e.g && f.o !== e.o && f.i !== e.i && d < bd) { bd = d; best = f; }
    }
    if (!best) { if (M.kind[segs[e.i * 5 + 4]] !== 1) out[e.i] |= e.o ? 2 : 1; continue; }
    e.used = best.used = true;
    const x = (e.x + best.x) / 2, y = (e.y + best.y) / 2;
    for (const q of [e, best]) { segs[q.i * 5 + q.o] = x; segs[q.i * 5 + q.o + 1] = y; }
  }
  // (the ends beyond the cut are where the contours were left out, not real ones)
  const close = [], whole = { 0: true, 2: true }, open = loose.filter(e => !e.used && e.g < 0 && Math.abs(e.x) < R && Math.abs(e.y) < R);
  for (;;) {
    let best = null, bd = Infinity;
    for (const a of open) if (a.o === 2) for (const b of open) if (b.o === 0 && b.g === a.g) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (d < bd) { bd = d; best = [a, b]; } }
    if (!best) break;
    const [a, b] = best;
    close.push({ kind: M.kind[segs[a.i * 5 + 4]], x0: a.x, y0: a.y, x1: b.x, y1: b.y });
    for (const e of best) open.splice(open.indexOf(e), 1);
  }
  for (const e of open) whole[M.kind[segs[e.i * 5 + 4]]] = false;
  return { ends: out, close, whole };
}

// Arclength along the pial contour at the start of each segment (mm). The stain lines the cells up
// in radial columns across the cortex: the column coordinate is the position along the pia of the
// nearest pial point, so the columns stay perpendicular to the surface on the crowns, the banks
// and the fundi alike. Segments are chained by their shared end points; each chain counts from
// its point nearest to the centre of the cut.
function pialArclength(segs, S) {
  const arc = new Float32Array(S);
  const key = endKey;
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
