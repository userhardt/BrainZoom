// Which kind of cortex lies at each point of the surface. The regions of the Desikan-Killiany atlas
// follow the gyri, not the cytoarchitecture: the precentral gyrus holds area 4 (primary motor, with
// Betz cells) but also area 6 (premotor), the paracentral lobule is motor in front and somatosensory
// behind, and so on. MRI does not show those borders, so they are placed here by position, from what
// is known of these areas (schematic: the real borders vary between people by many millimetres).
export const CORTEX_KEYS = ['association', 'motor', 'sensory', 'v1', 'premotor', 'limbic', 'entorhinal'];

// Vertices of some meshes in a grid of cells of `size` mm, to ask how far a point is from them.
function nearIndex(meshes, size, stride = 2) {
  const grid = new Map(), key = (i, j, k) => ((i + 256) * 512 + (j + 256)) * 512 + (k + 256);
  for (const m of meshes) {
    const a = m.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i += 3 * stride) {
      const k = key(Math.floor(a[i] / size), Math.floor(a[i + 1] / size), Math.floor(a[i + 2] / size));
      (grid.get(k) ?? grid.set(k, []).get(k)).push(a[i], a[i + 1], a[i + 2]);
    }
  }
  // distance (mm), or Infinity beyond `size`
  return (x, y, z) => {
    const ci = Math.floor(x / size), cj = Math.floor(y / size), ck = Math.floor(z / size);
    let b = size * size;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const L = grid.get(key(ci + i, cj + j, ck + k));
      if (!L) continue;
      for (let n = 0; n < L.length; n += 3) { const d = (L[n] - x) ** 2 + (L[n + 1] - y) ** 2 + (L[n + 2] - z) ** 2; if (d < b) b = d; }
    }
    return b < size * size ? Math.sqrt(b) : Infinity;
  };
}
const lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));

// Value below which a fraction q of the vertices lie, for a measure f(x, y, z)
function quantile(a, f, q) {
  const v = [];
  for (let i = 0; i < a.length; i += 9) v.push(f(a[i], a[i + 1], a[i + 2]));
  v.sort((x, y) => x - y);
  return v[Math.floor(q * (v.length - 1))];
}

/**
 * Tissue of every vertex of the cortical meshes: mesh.userData.tissue (index in CORTEX_KEYS). Positions
 * are those of the meshes (RAS, mm: x right, y anterior, z superior). breathe: awaited between the regions.
 */
export async function assignTissue(meshes, breathe = async () => {}) {
  const T = Object.fromEntries(CORTEX_KEYS.map((k, i) => [k, i]));
  for (const hemi of ['L', 'R']) {
    const cortex = meshes.filter(m => m.userData.info.kind === 'cortex' && m.userData.info.hemi === hemi);
    const get = (...keys) => cortex.filter(m => keys.includes(m.userData.info.key));
    const post = nearIndex(get('postcentral'), 14), pre = nearIndex(get('precentral'), 14), motor = nearIndex(get('precentral', 'paracentral'), 28, 6);
    await breathe();
    // rule(position array of the region) -> tissue at (x, y, z); the regions that are not here are of one kind only
    const RULES = {
      // area 4: the anterior wall of the central sulcus and, more and more toward the midline, part of the crown
      precentral: (a) => {
        const z0 = quantile(a, (x, y, z) => z, 0.1), z1 = quantile(a, (x, y, z) => z, 0.92);
        return (x, y, z) => (post(x, y, z) < lerp(4, 12, (z - z0) / (z1 - z0)) ? T.motor : T.premotor);
      },
      // koniocortex is area 3b, on the posterior wall of the central sulcus; areas 1 and 2, on the crown and behind it, are not
      postcentral: () => (x, y, z) => (pre(x, y, z) < 6 ? T.sensory : T.association),
      // the medial end of both gyri
      paracentral: () => (x, y, z) => { const p = post(x, y, z), f = pre(x, y, z); return p < f ? T.sensory : T.motor; },
      // supplementary motor area and dorsal premotor cortex: area 6, in front of area 4
      superiorfrontal: () => (x, y, z) => (motor(x, y, z) < 26 ? T.premotor : T.association),
      // the posterior part of the orbital surface has no proper layer IV
      medialorbitofrontal: (a) => { const y0 = quantile(a, (x, y) => y, 0.35); return (x, y) => (y < y0 ? T.limbic : T.association); },
      lateralorbitofrontal: (a) => { const y0 = quantile(a, (x, y) => y, 0.25); return (x, y) => (y < y0 ? T.limbic : T.association); },
      // agranular in front and below, granular behind and above
      insula: (a) => { const f = (x, y, z) => y - 0.6 * z, v = quantile(a, f, 0.35); return (x, y, z) => (f(x, y, z) < v ? T.association : T.limbic); },
      // the anterior half belongs to the middle cingulate cortex (area 24); area 23 has a layer IV
      posteriorcingulate: (a) => { const y0 = quantile(a, (x, y) => y, 0.5); return (x, y) => (y > y0 ? T.limbic : T.association); },
    };
    for (const m of cortex) {
      const info = m.userData.info, a = m.geometry.attributes.position.array, out = new Uint8Array(a.length / 3).fill(T[info.micro] ?? 0);
      const rule = RULES[info.key]?.(a);
      if (rule) for (let i = 0; i < out.length; i++) out[i] = rule(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
      m.userData.tissue = out;
      if (rule) await breathe();
    }
  }
}
