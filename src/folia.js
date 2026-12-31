// Folia of the cerebellum. The MRI surface of the cerebellum (~1 mm voxels) is only its outer hull:
// the folia are not resolved in it. They are drawn on the hull (brain.js) and on the cut face
// (section.js) from the same function, so a groove of the surface goes on as a sulcus of the section.
//
// Folia run mediolaterally and, in a sagittal section, fan out around the fastigium: a groove is a
// surface of constant angle around a mediolateral axis through that point. On the lateral surface of
// the hemispheres the centre of the fan moves forward, well past the front edge (see brain.js).
// Everything is in mesh coordinates (RAS, mm). The GLSL and the JavaScript versions must stay equal:
// the stain is drawn by the first, the tissue block is placed on it by the second.
import * as THREE from 'three';

export const FOLIA = { center: { value: new THREE.Vector3() }, perRad: { value: 35 / 2.4 }, front: { value: 30 } };
export const FISSURES = [[80, 2.6], [40, 1.8], [2, 2.8], [-35, 1.6], [-58, 2.0], [-105, 2.2]];   // angle (°), depth on the hull (mm)
const MAJOR = FISSURES.map(([deg]) => deg * Math.PI / 180);

// Section: every third groove of the hull is a deep fissure that reaches the central white matter;
// the lamella between two of them carries folia on its crown and on both walls, and keeps a thin
// core of white matter (arbor vitae). Sizes in mm.
const S = {
  LAM: 3,          // grooves of the hull per lamella
  WM_GAP: 1.0,     // the fissures end this far from the white matter of the mesh
  R_MIN: 6,        // ...and this far from the axis of the fan
  CROWN: [1.5, 0.8],   // depth of the folia of the crown: base + random part
  CORE: 1.2,       // what a fold of the wall leaves up to the middle of the lamella (cortex + white core)
  WALL_MAX: 2.4,   // deepest fold of a wall
  WALL_P: 2.2,     // spacing of the folds of a wall
  WALL_FROM: 4.0,  // they start this far below the hull
};
const HASH = 0.7548777;    // fract(n * HASH): the same in float32 and float64 for small whole n
const f = (v) => { const s = String(+v.toFixed(7)); return /[.e]/.test(s) ? s : s + '.0'; };

export const FOLIA_GLSL = /* glsl */`
uniform vec3 uFolC; uniform float uFolN, uFolF;
// angle of a point around the axis of the fan (slightly wavy folia); d: position from the axis
// (moved forward at the sides), k: scale of the angles there, which keeps the spacing
float folAngle(vec3 p, out vec3 d, out float k) {
  d = p - uFolC;
  float sh = uFolF * smoothstep(12.0, 44.0, abs(d.x));
  d.y -= sh; k = 1.0 + sh / 35.0;
  return atan(d.z, -d.y) * k
    + 0.007 * (sin(p.x * 0.23 + 0.7 + 1.1 * sin(p.y * 0.11)) + sin(p.z * 0.19 - p.x * 0.13 + 2.1))
    + 0.005 * sin(p.x * 0.95 + 1.9) * sin(p.y * 0.85 + p.z * 0.6 + 0.4);
}
`;

// Depth below the pia (mm) of a point of the cerebellar cortex in the cut, folds included. h: depth
// below the hull, hd: direction to it in the plane; wm: distance to the white matter of the mesh.
// dir: in-plane direction to the nearest pia. fold: 1 where that pia is a fold and not the hull.
export const FOLIA_DEPTH_GLSL = /* glsl */`
float folDepth(vec3 O, vec3 X, vec3 Y, vec3 M, vec2 q, float h, vec2 hd, float wm, out vec2 dir, out float fold) {
  const float E = 0.1;
  vec3 p = O + X * q.x + Y * q.y, d, t; float k, kk;
  float a = folAngle(p, d, k);
  vec3 g = (vec3(folAngle(p + X * E, t, kk), folAngle(p + Y * E, t, kk), folAngle(p + M * E, t, kk)) - a) / E;
  float G = length(g), best = h;
  dir = hd; fold = 0.0;
  if (G < 1e-5 || G > 1.0) return best;                 // where the angle wraps around (in front of the fan)
  float r = length(d.yz), per = 1.0 / (uFolN * G);       // per: mm between two grooves
  float ext = max(max(${f(S.WM_GAP)} - wm, ${f(S.R_MIN)} - r), 0.0);
  vec2 gd = g.xy / G;
  // deep fissures
  float x = a * uFolN / ${f(S.LAM)}, fr = x - floor(x + 0.5), s = abs(fr) * ${f(S.LAM)} * per, sg = fr > 0.0 ? -1.0 : 1.0, u;
${MAJOR.map(m => `  u = a - (${f(m)}); if (abs(u) / G < s) { s = abs(u) / G; sg = u > 0.0 ? -1.0 : 1.0; }`).join('\n')}
  float D = length(vec2(s, ext));
  if (D < best) { best = D; dir = gd * sg * (s / max(D, 1e-5)); fold = 1.0; }
  // folia of the crown
  float ph = a * uFolN, n0 = floor(ph + 0.5), fc = ph - n0;
  if (abs(n0 - ${f(S.LAM)} * floor(n0 / ${f(S.LAM)} + 0.5)) > 0.5) {
    float sc = abs(fc) * per, dp = h - (${f(S.CROWN[0])} + ${f(S.CROWN[1])} * fract(n0 * ${f(HASH)})), e = max(max(dp, ext), 0.0);
    D = length(vec2(sc, e));
    if (D < best) { best = D; dir = (gd * (fc > 0.0 ? -1.0 : 1.0) * sc + (dp >= ext && dp > 0.0 ? hd * dp : vec2(0.0))) / max(D, 1e-5); fold = 1.0; }
  }
  // folia of the walls
  float Dw = min(0.5 * ${f(S.LAM)} * per - ${f(S.CORE)}, ${f(S.WALL_MAX)});
  if (Dw > 0.2) {
    float y = r / ${f(S.WALL_P)} + fract(floor(x) * ${f(HASH)}) + (fr > 0.0 ? 0.0 : 0.37), fd = y - floor(y + 0.5), sd = abs(fd) * ${f(S.WALL_P)};
    float e = max(max(s - Dw, ext), max(${f(S.WALL_FROM)} - h, 0.0));
    D = length(vec2(sd, e));
    if (D < best) {
      vec3 rh = vec3(0.0, d.yz / max(r, 1e-5));
      best = D; dir = (vec2(dot(rh, X), dot(rh, Y)) * (fd > 0.0 ? -1.0 : 1.0) * sd + (s - Dw > 0.0 && s - Dw >= e ? gd * sg * e : vec2(0.0))) / max(D, 1e-5); fold = 1.0;
    }
  }
  return best;
}
`;

// ------------------------------------------------------------------ the same in JavaScript
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = (v) => v - Math.floor(v);
export function foliaAngle(x, y, z) {
  const c = FOLIA.center.value, dx = x - c.x, sh = FOLIA.front.value * sstep(12, 44, Math.abs(dx));
  const dy = y - c.y - sh, dz = z - c.z, k = 1 + sh / 35;
  const a = Math.atan2(dz, -dy) * k
    + 0.007 * (Math.sin(x * 0.23 + 0.7 + 1.1 * Math.sin(y * 0.11)) + Math.sin(z * 0.19 - x * 0.13 + 2.1))
    + 0.005 * Math.sin(x * 0.95 + 1.9) * Math.sin(y * 0.85 + z * 0.6 + 0.4);
  return { a, dy, dz };
}
/** Gradient of the angle (rad/mm) at a point: across the folia. */
export function foliaGradient(x, y, z, E = 0.1) {
  const a = foliaAngle(x, y, z).a;
  return [foliaAngle(x + E, y, z).a - a, foliaAngle(x, y + E, z).a - a, foliaAngle(x, y, z + E).a - a].map(v => v / E);
}
/** folDepth: cut plane { O, X, Y, M } as arrays, point (qx, qy) in it. Returns { d, dx, dy }. */
export function foliaDepth({ O, X, Y, M }, qx, qy, h, hx, hy, wm) {
  const E = 0.1, N = FOLIA.perRad.value, p = [0, 1, 2].map(i => O[i] + X[i] * qx + Y[i] * qy);
  const at = (v) => foliaAngle(p[0] + v[0] * E, p[1] + v[1] * E, p[2] + v[2] * E).a;
  const { a, dy, dz } = foliaAngle(...p);
  const g0 = (at(X) - a) / E, g1 = (at(Y) - a) / E, G = Math.hypot(g0, g1, (at(M) - a) / E);
  const out = { d: h, dx: hx, dy: hy };
  if (G < 1e-5 || G > 1) return out;
  const r = Math.hypot(dy, dz), per = 1 / (N * G), ext = Math.max(S.WM_GAP - wm, S.R_MIN - r, 0), ux = g0 / G, uy = g1 / G;
  const put = (d, x, y) => { if (d < out.d) { out.d = d; out.dx = x / Math.max(d, 1e-5); out.dy = y / Math.max(d, 1e-5); } };
  const x = a * N / S.LAM, fr = x - Math.floor(x + 0.5);
  let s = Math.abs(fr) * S.LAM * per, sg = fr > 0 ? -1 : 1;
  for (const m of MAJOR) { const u = a - m; if (Math.abs(u) / G < s) { s = Math.abs(u) / G; sg = u > 0 ? -1 : 1; } }
  put(Math.hypot(s, ext), ux * sg * s, uy * sg * s);
  const ph = a * N, n0 = Math.floor(ph + 0.5), fc = ph - n0;
  if (Math.abs(n0 - S.LAM * Math.floor(n0 / S.LAM + 0.5)) > 0.5) {
    const sc = Math.abs(fc) * per, dp = h - (S.CROWN[0] + S.CROWN[1] * fract(n0 * HASH)), sn = fc > 0 ? -1 : 1, on = dp >= ext && dp > 0 ? dp : 0;
    put(Math.hypot(sc, Math.max(dp, ext, 0)), ux * sn * sc + hx * on, uy * sn * sc + hy * on);
  }
  const Dw = Math.min(0.5 * S.LAM * per - S.CORE, S.WALL_MAX);
  if (Dw > 0.2) {
    const y = r / S.WALL_P + fract(Math.floor(x) * HASH) + (fr > 0 ? 0 : 0.37), fd = y - Math.floor(y + 0.5), sd = Math.abs(fd) * S.WALL_P;
    const e = Math.max(s - Dw, ext, S.WALL_FROM - h, 0), sn = fd > 0 ? -1 : 1, ry = dy / Math.max(r, 1e-5), rz = dz / Math.max(r, 1e-5), on = s - Dw > 0 && s - Dw >= e ? e : 0;
    put(Math.hypot(sd, e), (ry * X[1] + rz * X[2]) * sn * sd + ux * sg * on, (ry * Y[1] + rz * Y[2]) * sn * sd + uy * sg * on);
  }
  return out;
}
