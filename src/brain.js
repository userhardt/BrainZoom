// Macro scale (units: millimetres). Real MRI-derived surfaces of one human brain
// (FreeSurfer pial surface + Desikan-Killiany parcellation + aseg subcortical structures).
import * as THREE from 'three';
import { describeMesh, LOBES } from './regions.js';
import { tr } from './i18n.js';
import { FOLIA, FISSURES, FOLIA_GLSL, foliaAngle, foliaGradient } from './folia.js';
import { CORTEX_KEYS, assignTissue } from './tissue.js';

const V3 = THREE.Vector3;

// ---------------------------------------------------------------- fast ray picking
// three.js tests a ray against every triangle of a mesh: 10–25 ms per ray over the ~890 k triangles
// of the brain, on every hover, wheel step and pinch step. Here each mesh gets its triangles sorted
// along a Morton curve (neighbours in space end up next to each other) in chunks of PICK_CHUNK, each
// with a bounding box; a ray only tests the triangles of the boxes it crosses.
const PICK_CHUNK = 64;
function buildPickIndex(geo) {
  const pos = geo.attributes.position.array, idx = geo.index.array, nt = idx.length / 3;
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const sx = 1023 / Math.max(1e-9, max.x - min.x), sy = 1023 / Math.max(1e-9, max.y - min.y), sz = 1023 / Math.max(1e-9, max.z - min.z);
  const spread = (v) => { v = (v | (v << 16)) & 0x030000ff; v = (v | (v << 8)) & 0x0300f00f; v = (v | (v << 4)) & 0x030c30c3; return (v | (v << 2)) & 0x09249249; };
  const keys = new Float64Array(nt);   // morton code (30 bits) * 2^22 + triangle (< 2^22): sorts as one number
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const x = ((pos[a] + pos[b] + pos[c]) / 3 - min.x) * sx, y = ((pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3 - min.y) * sy, z = ((pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - min.z) * sz;
    keys[t] = ((spread(x | 0) | (spread(y | 0) << 1) | (spread(z | 0) << 2)) >>> 0) * 4194304 + t;
  }
  keys.sort();
  const tris = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) tris[t] = keys[t] % 4194304;
  const nc = Math.ceil(nt / PICK_CHUNK), box = new Float32Array(nc * 6);
  for (let c = 0; c < nc; c++) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let k = c * PICK_CHUNK, e = Math.min(nt, k + PICK_CHUNK); k < e; k++) {
      for (let j = 0; j < 3; j++) {
        const v = idx[tris[k] * 3 + j] * 3, x = pos[v], y = pos[v + 1], z = pos[v + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
    }
    box.set([x0, y0, z0, x1, y1, z1], c * 6);
  }
  return { tris, box };
}
const _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _box = new THREE.Box3(), _sphere = new THREE.Sphere();
const _a = new V3(), _b = new V3(), _c = new V3(), _hit = new V3();
// Replaces Mesh.raycast for the brain meshes: same hits (point, distance, object), all of them,
// so that BrainScene.pick can still skip the ones on the removed side of a cut.
function chunkedRaycast(raycaster, intersects) {
  const geo = this.geometry;
  if (!geo.userData.pick) geo.userData.pick = buildPickIndex(geo);
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  _sphere.copy(geo.boundingSphere).applyMatrix4(this.matrixWorld);
  if (!raycaster.ray.intersectsSphere(_sphere)) return;
  _inv.copy(this.matrixWorld).invert();
  _ray.copy(raycaster.ray).applyMatrix4(_inv);
  const { tris, box } = geo.userData.pick, pos = geo.attributes.position.array, idx = geo.index.array, nt = tris.length;
  for (let c = 0, nc = box.length / 6; c < nc; c++) {
    _box.min.set(box[c * 6], box[c * 6 + 1], box[c * 6 + 2]);
    _box.max.set(box[c * 6 + 3], box[c * 6 + 4], box[c * 6 + 5]);
    if (!_ray.intersectsBox(_box)) continue;
    for (let k = c * PICK_CHUNK, e = Math.min(nt, k + PICK_CHUNK); k < e; k++) {
      const t = tris[k] * 3;
      _a.fromArray(pos, idx[t] * 3); _b.fromArray(pos, idx[t + 1] * 3); _c.fromArray(pos, idx[t + 2] * 3);
      if (!_ray.intersectTriangle(_a, _b, _c, false, _hit)) continue;   // double-sided material
      const point = _hit.clone().applyMatrix4(this.matrixWorld);
      const distance = raycaster.ray.origin.distanceTo(point);
      if (distance < raycaster.near || distance > raycaster.far) continue;
      intersects.push({ distance, point, object: this, faceIndex: tris[k] });
    }
  }
}

const NATURAL = {
  cortex: [0.86, 0.70, 0.66], gray: [0.74, 0.60, 0.58], white: [0.93, 0.91, 0.85],
  vent: [0.45, 0.65, 0.95], cbl: [0.84, 0.66, 0.60], stem: [0.88, 0.82, 0.76],
};

// Download the gzip-packed meshes and decompress them in the browser, reporting progress (0..1).
// A server that sends the file with Content-Encoding: gzip has the browser decompress it already:
// the first bytes tell which case it is (gzip starts with 1f 8b).
async function readPacked(res, manifest, progress) {
  if (!res.body) throw new Error(tr('este navegador não lê downloads em partes; atualize-o'));
  const reader = res.body.getReader();
  const first = await reader.read();
  const gz = !first.done && first.value[0] === 0x1f && first.value[1] === 0x8b;
  const total = gz ? manifest.bytes : manifest.rawBytes;
  let got = 0;
  const count = (chunk) => { got += chunk.length; progress(Math.min(1, got / total)); return chunk; };
  let stream = new ReadableStream({
    start(c) { if (first.done) c.close(); else c.enqueue(count(first.value)); },
    async pull(c) { const { done, value } = await reader.read(); if (done) c.close(); else c.enqueue(count(value)); },
    cancel(why) { return reader.cancel(why); },
  });
  if (gz) {
    if (typeof DecompressionStream === 'undefined') throw new Error(tr('este navegador não descompacta gzip (DecompressionStream); atualize-o'));
    stream = stream.pipeThrough(new DecompressionStream('gzip'));
  }
  const out = new Uint8Array(manifest.rawBytes);
  const r = stream.getReader();
  let o = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    if (o + value.length > out.length) { r.cancel(); throw new Error(`${manifest.file}: maior que o esperado`); }
    out.set(value, o);
    o += value.length;
  }
  if (o !== out.length) throw new Error(`${manifest.file}: incompleto (${o} de ${out.length} bytes)`);
  return out;
}

export class BrainScene {
  constructor() {
    this.unit = 1e-3;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070c);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 5000);
    this.scene.add(this.camera);
    this.scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x3a3030, 1.25));
    const head = new THREE.DirectionalLight(0xffffff, 1.9);
    head.position.set(-0.4, 0.6, 1);
    this.camera.add(head);
    this.state = { target: new V3(), yaw: -2.3, pitch: 0.35 };
    this.root = new THREE.Group();          // centred on the brain
    this.ras = new THREE.Group();           // RAS (x right, y anterior, z superior) -> three (y up)
    this.ras.rotation.x = -Math.PI / 2;
    this.root.add(this.ras);
    this.scene.add(this.root);
    this.meshes = [];
    this.colorMode = 'natural';
    this.cortexOpacity = 1;
    this.vis = { lh: true, rh: true, sub: true };
    this.clipPlane = new THREE.Plane(new V3(1, 0, 0), 1e6);
    this.clipOn = false;
    this.sectionPlane = null;   // plane of the histological section (zoom), replaces the user cut
    this.hideAll = false;       // deep zoom: only the section face is drawn
    this.hovered = null; this.selected = null;
    this.labelsSpec = [];
    this.onChange = null;       // called when the look of the scene changes (main.js redraws)
  }

  async load(baseUrl, onProgress) {
    const get = async (name) => {
      const res = await fetch(baseUrl + name);
      if (!res.ok) throw new Error(`${baseUrl + name}: HTTP ${res.status}`);
      return res;
    };
    const manifest = await (await get('brain.json')).json();
    onProgress?.(0.05);
    // the bar moves with the bytes downloaded (0.05 → 0.85)
    const nuclei = manifest.nuclei && get(manifest.nuclei.file);
    nuclei?.catch(() => {});   // (a failure is dealt with when the file is read, below)
    const u = await readPacked(await get(manifest.file), manifest, (f) => onProgress?.(0.05 + 0.8 * f));
    // building the meshes (~0.5 s on a desktop, more on a phone) runs in slices that give the page
    // back to the browser, so the bar keeps moving (0.85 → 1) and nothing looks frozen
    onProgress?.(0.85, 'prep');
    let slice = performance.now();
    const breathe = async (f) => {
      if (performance.now() - slice < 40) return;
      onProgress?.(f, 'prep');
      await new Promise(r => setTimeout(r, 0));
      slice = performance.now();
    };
    await new Promise(r => setTimeout(r, 0));
    this.source = manifest.source;
    // the white matter surface (loaded by the section's worker, see section-worker.js)
    this.white = manifest.white ? { url: new URL(baseUrl + manifest.white.file, document.baseURI).href, rawBytes: manifest.white.rawBytes, scale: manifest.scale } : null;

    await this.addMeshes(manifest.meshes, u, manifest, (f) => breathe(0.85 + 0.09 * f));
    // the nuclei inside the brainstem (tools/convert-nuclei.mjs), a small file in the same format
    // Without it the brain is still whole: the page opens without these nuclei.
    let inner = null;
    if (manifest.nuclei) try { inner = await readPacked(await nuclei, manifest.nuclei, () => {}); } catch (e) { console.warn('nuclei: ' + e.message); }
    if (inner) await this.addMeshes(manifest.nuclei.meshes, inner, manifest.nuclei, (f) => breathe(0.94 + 0.01 * f), manifest.scale);
    // centre the brain at the origin
    const box = new THREE.Box3().setFromObject(this.root);
    this.root.position.sub(box.getCenter(new V3()));
    this.root.updateMatrixWorld(true);
    this.box = new THREE.Box3().setFromObject(this.root);
    this.placeFolia();
    await assignTissue(this.meshes, () => breathe(0.95));
    await this.computeSulcalShading((f) => breathe(0.96 + 0.04 * f));
    this.applyMaterials();
    onProgress?.(1, 'prep');
  }

  // Decodes a packed file (format in tools/compress-brain.ps1) and adds its meshes: per mesh, positions
  // then indices, each value zigzag(v[i] - v[i-1]) as a low-byte plane followed by a high-byte plane.
  async addMeshes(list, u, { file, scale: own }, breathe, scale = own) {
    let o = 0;
    for (const mm of list) {
      const n = mm.vcount, len = n * 3;
      const pos = new Float32Array(len);
      for (let c = 0; c < 3; c++) {
        let v = 0;
        for (let i = 0; i < n; i++) {
          const k = o + c * n + i, z = u[k] | (u[k + len] << 8);
          v += (z >>> 1) ^ -(z & 1);
          pos[i * 3 + c] = v * scale;
        }
      }
      o += len * 2;
      const ni = mm.icount;
      const idx = mm.wide ? new Uint32Array(ni) : new Uint16Array(ni);
      for (let i = 0, v = 0; i < ni; i++) {
        const z = u[o + i] | (u[o + ni + i] << 8);
        v += (z >>> 1) ^ -(z & 1);
        idx[i] = v;
      }
      o += ni * 2;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const info = describeMesh(mm.name);
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.0, vertexColors: true, side: THREE.DoubleSide });
      addSurfaceDetail(mat, info.kind === 'cortex' ? 'cortex' : info.key === 'Cerebellum-Cortex' ? 'cbl' : 'other');
      const mesh = new THREE.Mesh(g, mat);
      mesh.raycast = chunkedRaycast;
      mesh.name = mm.name;
      mesh.userData.info = info;
      this.ras.add(mesh);
      this.meshes.push(mesh);
      await breathe(o / u.length);
    }
    if (o !== u.length) throw new Error(`${file}: tamanho inesperado (${u.length} bytes, esperados ${o})`);
  }

  // Centre of the fan of cerebellar folia (see FOLIA): just behind and above the fourth ventricle,
  // where the folia of the vermis converge in a sagittal section (the fastigium). Mesh coordinates (RAS, mm).
  placeFolia() {
    const v4 = this.meshes.find(m => m.userData.info.key === '4th-Ventricle');
    const cbl = this.meshes.filter(m => m.userData.info.key === 'Cerebellum-Cortex');
    if (!cbl.length) return;
    const box = new THREE.Box3();
    for (const m of cbl) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
    const c = box.getCenter(new V3());
    if (v4) { v4.geometry.computeBoundingBox(); const b = v4.geometry.boundingBox.getCenter(new V3()); c.y = b.y - 4; c.z = b.z + 3; }
    FOLIA.center.value.copy(c);
    FOLIA.front.value = box.max.y - c.y + 50;   // laterally, the fan's centre moves well past the front edge
  }

  // Darken vertices that lie deep inside sulci (distance below the hemisphere's outer envelope),
  // which reproduces the look of gyri and sulci on the pial surface.
  // breathe(fraction done) is awaited between the hemispheres (the page stays responsive at load)
  async computeSulcalShading(breathe = async () => {}) {
    const NT = 72, NP = 144;
    for (const [h, hemi] of ['lh', 'rh'].entries()) {
      await breathe(h / 2);
      const ms = this.meshes.filter(m => m.name.startsWith('ctx.' + hemi));
      const c = new V3(); let n = 0;
      for (const m of ms) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += 7) { c.x += p.getX(i); c.y += p.getY(i); c.z += p.getZ(i); n++; } }
      c.multiplyScalar(1 / n);
      const env = new Float32Array(NT * NP);
      // envelope bin of a vertex; its distance to the centre is left in binR (no array per vertex)
      let binR = 0;
      const bin = (x, y, z) => {
        const dx = x - c.x, dy = y - c.y, dz = z - c.z, r = Math.hypot(dx, dy, dz) || 1;
        const t = Math.min(NT - 1, Math.floor((Math.acos(dz / r) / Math.PI) * NT));
        const ph = Math.min(NP - 1, Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * NP));
        binR = r;
        return t * NP + ph;
      };
      for (const m of ms) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const b = bin(p.getX(i), p.getY(i), p.getZ(i)); if (binR > env[b]) env[b] = binR; } }
      await breathe(h / 2 + 0.2);
      // dilate then blur the envelope
      const dil = new Float32Array(env.length);
      for (let t = 0; t < NT; t++) for (let ph = 0; ph < NP; ph++) {
        let mx = 0;
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
          const tt = Math.min(NT - 1, Math.max(0, t + a)), pp = (ph + b + NP) % NP;
          mx = Math.max(mx, env[tt * NP + pp]);
        }
        dil[t * NP + ph] = mx;
      }
      const blur = new Float32Array(env.length);
      for (let t = 0; t < NT; t++) for (let ph = 0; ph < NP; ph++) {
        let s = 0, k = 0;
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
          const tt = Math.min(NT - 1, Math.max(0, t + a)), pp = (ph + b + NP) % NP;
          s += dil[tt * NP + pp]; k++;
        }
        blur[t * NP + ph] = s / k;
      }
      for (const m of ms) {
        const p = m.geometry.attributes.position;
        const col = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
          const b = bin(p.getX(i), p.getY(i), p.getZ(i));
          const depth = Math.max(0, blur[b] - binR);
          const s = 1 - 0.62 * THREE.MathUtils.smoothstep(depth, 1.5, 16);
          col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = s;
        }
        m.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
    }
    for (const m of this.meshes) {
      if (m.geometry.attributes.color) continue;
      const n = m.geometry.attributes.position.count;
      m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    }
  }

  baseColor(info) {
    if (this.colorMode === 'regions') return info.lut.map(v => v / 255);
    if (info.nested) return info.lut.map(v => 0.25 + 0.65 * v / 255);   // small and close together: each keeps its colour
    if (this.colorMode === 'lobes') return info.kind === 'cortex' ? LOBES[info.lobe].color : info.lut.map(v => 0.35 + 0.5 * v / 255);
    if (info.kind === 'cortex') return NATURAL.cortex;
    if (info.isVentricle) return NATURAL.vent;
    if (info.isWhite) return NATURAL.white;
    if (info.key === 'Cerebellum-Cortex') return NATURAL.cbl;
    if (info.key === 'Brain-Stem') return NATURAL.stem;
    return NATURAL.gray;
  }

  applyMaterials() {
    // a nucleus inside the brainstem is chosen: everything around it turns to glass, and its neighbours show
    const inside = !!this.selected?.userData.info.nested, cut = !!this.activePlane();
    for (const m of this.meshes) {
      const info = m.userData.info, mat = m.material;
      const c = this.baseColor(info);
      mat.color.setRGB(c[0], c[1], c[2]);
      const isCtx = info.kind === 'cortex';
      const op = isCtx ? (inside ? Math.min(0.03, this.cortexOpacity) : this.cortexOpacity)
        : inside && !info.nested ? (['Brain-Stem', 'VentralDC'].includes(info.key) ? 0.16 : 0.05)
          : inside && m !== this.selected ? 0.38 : info.isVentricle ? 0.55 : 1;
      mat.opacity = op;
      mat.transparent = op < 0.999;
      mat.depthWrite = op > 0.6;
      m.renderOrder = isCtx ? 2 : 1;
      const isSel = m === this.selected, isHov = m === this.hovered;
      mat.emissive.setRGB(isSel ? 0.22 : isHov ? 0.1 : 0, isSel ? 0.16 : isHov ? 0.08 : 0, isSel ? 0.02 : isHov ? 0.04 : 0);
      const plane = this.activePlane();
      mat.clippingPlanes = plane ? [plane] : [];
      // A wall seen almost edge on: the samples of a pixel at the cut can lie in front of the plane, and the
      // wall would show through the stained face as a dotted line. The offset grows with the slope.
      mat.polygonOffset = !!plane; mat.polygonOffsetFactor = 2; mat.polygonOffsetUnits = 0;
      mat.needsUpdate = true;
      m.visible = !this.hideAll && (isCtx ? this.vis[info.hemi === 'L' ? 'lh' : 'rh'] && op > 0.01 : this.vis.sub && (!info.nested || inside || cut));
    }
    this.onChange?.();   // every change of colour, selection, hover or cut passes here: redraw
  }

  activePlane() { return this.sectionPlane || (this.clipOn ? this.clipPlane : null); }

  setSectionPlane(p) { if (p !== this.sectionPlane) { this.sectionPlane = p; this.applyMaterials(); } }
  setHideAll(h) { if (h !== this.hideAll) { this.hideAll = h; this.applyMaterials(); } }

  // meshes the histological section should cut (what the user chose to show)
  sectionVisibility() {
    return this.meshes.map(m => {
      const i = m.userData.info;
      return i.kind === 'cortex' ? this.vis[i.hemi === 'L' ? 'lh' : 'rh'] : this.vis.sub;
    });
  }

  setHover(m) { if (m !== this.hovered) { this.hovered = m; this.applyMaterials(); } }
  setSelected(m) { this.selected = m; this.applyMaterials(); }

  setClip(axis, t) {
    // t in [-1, 1] across the brain's extent along the axis
    if (axis === 'none') { this.clipOn = false; this.applyMaterials(); return; }
    const n = { sag: new V3(-1, 0, 0), cor: new V3(0, 0, -1), axi: new V3(0, -1, 0) }[axis];
    const ext = { sag: 'x', cor: 'z', axi: 'y' }[axis];
    const half = (this.box.max[ext] - this.box.min[ext]) / 2;
    this.clipPlane.normal.copy(n);
    this.clipPlane.constant = t * half * 1.02;
    this.clipOn = true;
    this.applyMaterials();
  }

  // Builds the picking index of every mesh ahead (one mesh per idle moment), so the first hover
  // over a structure does not pay for it.
  buildPickIndexIdle(idle) {
    const todo = this.meshes.map(m => m.geometry);
    const step = () => {
      const g = todo.shift();
      if (!g) return;
      if (!g.userData.pick) g.userData.pick = buildPickIndex(g);
      idle(step);
    };
    idle(step);
  }

  pickables() {
    return this.meshes.filter(m => m.visible && m.material.opacity > 0.3);
  }

  // Outward surface normal around a point of a mesh: mean of the vertex normals within `radius` mm.
  surfaceNormal(mesh, point, radius = 4) { return this.meanNormal(mesh, point, radius)?.n ?? null; }
  // ...and how much those normals agree (0 to 1: 1 on a flat face, low on a sharp fold)
  meanNormal(mesh, point, radius) {
    const local = mesh.worldToLocal(point.clone());
    const p = mesh.geometry.attributes.position.array, n = mesh.geometry.attributes.normal.array;
    const acc = new V3(), r2 = radius * radius;
    let k = 0;
    for (let i = 0; i < p.length; i += 3) {
      const dx = p[i] - local.x, dy = p[i + 1] - local.y, dz = p[i + 2] - local.z;
      if (dx * dx + dy * dy + dz * dz < r2) { acc.x += n[i]; acc.y += n[i + 1]; acc.z += n[i + 2]; k++; }
    }
    if (acc.lengthSq() < 1e-9) return null;
    const agree = acc.length() / k;
    return { n: acc.transformDirection(mesh.matrixWorld), agree };
  }

  pick(raycaster) {
    const hits = raycaster.intersectObjects(this.pickables(), false);
    const plane = this.activePlane();
    for (const h of hits) {
      if (plane && plane.distanceToPoint(h.point) < 0) continue;
      return h;
    }
    return null;
  }

  // Where a dive enters a structure: a point of its own surface (not of whatever lies in front of
  // it), the outward normal there and the direction to look from. Cortex: away from the borders of
  // the region. Other structures: where the tissue behind the surface is thick enough for a block.
  // The hippocampus is entered by the face of the ventricle, seen along its long axis (a coronal
  // section, more or less), and the cerebellum on the crown of a folium, seen along the folium.
  entryOf(mesh) {
    if (mesh.userData.entry) return mesh.userData.entry;
    const f = this.focusOf(mesh), info = mesh.userData.info, geo = mesh.geometry;
    const a = geo.attributes.position.array, nr = geo.attributes.normal.array;
    const world = (i) => mesh.localToWorld(new V3(a[i], a[i + 1], a[i + 2]));
    const normalAt = (i) => new V3(nr[i], nr[i + 1], nr[i + 2]).transformDirection(mesh.matrixWorld);
    const side = info.hemi === 'L' ? -1 : 1;
    const hippo = info.micro === 'hippocampus', cbl = info.micro === 'cerebellum';
    // hippocampus: the lateral wall, seen from the ventricle, where CA1 is (see hippoField in section.js)
    const face = hippo ? new V3(side, 0.35, 0).normalize() : cbl ? new V3(side * 0.2, 0.85, 0.5).normalize() : f.dir;
    const reach = (p) => { const d = p.clone().sub(f.center); return d.dot(face) - 0.3 * d.projectOnPlane(face).length(); };
    let list = [];
    if (info.kind === 'cortex') {
      // away from the borders of the region and, where it holds more than one kind of cortex, from
      // the vertices of the other kinds: a dive into the precentral gyrus goes to area 4
      const own = mesh.userData.tissue, kind = CORTEX_KEYS.indexOf(info.micro), edge = borderPoints(geo);
      for (let i = 0; i < own.length; i += 2) if (own[i] !== kind) edge.push(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
      const toBorder = (p) => {
        const q = mesh.worldToLocal(p.clone());
        let b = Infinity;
        for (let i = 0; i < edge.length; i += 3) b = Math.min(b, (edge[i] - q.x) ** 2 + (edge[i + 1] - q.y) ** 2 + (edge[i + 2] - q.z) ** 2);
        return Math.sqrt(b);
      };
      const m0 = this.meanNormal(mesh, f.surface, 4);
      if (m0 && toBorder(f.surface) > 3 && m0.agree * m0.n.dot(face) > 0.6) return (mesh.userData.entry = { point: f.surface, n: m0.n, dir: f.dir });
      for (let i = 0; i < a.length; i += 9) { if (own[i / 3] !== kind) continue; const p = world(i); const b = toBorder(p); list.push({ p, s: reach(p) - 2 * Math.max(0, 3 - b) - 20 * Math.max(0, 2 - b) }); }   // a cut along the border could miss the region
    } else {
      const axis = hippo ? longAxis(a).transformDirection(mesh.matrixWorld) : null;
      const need = hippo ? 4 : cbl ? 2 : 2.2, rc = new THREE.Raycaster();   // mm of tissue
      const stride = 3 * Math.max(1, Math.floor(a.length / 3 / (cbl ? 6000 : 700)));
      for (let i = 0; i < a.length; i += stride) {
        const n = normalAt(i);
        if (n.dot(face) < 0.25) continue;
        if (cbl) {   // the crown of a folium, well inside the hemisphere
          const x = Math.abs(a[i] - FOLIA.center.value.x), ph = foliaAngle(a[i], a[i + 1], a[i + 2]).a * FOLIA.perRad.value;
          if (x < 8 || x > 22 || Math.abs(ph - Math.floor(ph) - 0.5) > 0.12) continue;
        }
        const p = world(i);
        let s = reach(p);
        if (hippo) s -= 0.7 * Math.max(0, Math.abs(p.clone().sub(f.center).dot(axis)) - 6);   // the body, not the head or the tail
        rc.set(p.clone().addScaledVector(n, -0.05), n.clone().negate());
        const hit = rc.intersectObject(mesh, false).find(h => h.distance > 0.2);
        s -= 6 * Math.max(0, need - (hit ? hit.distance : 0));
        list.push({ p, s });
      }
      if (axis) list.axis = axis;
    }
    let best = null;
    const { axis } = list;
    for (const c of list.sort((x, y) => y.s - x.s).slice(0, 40)) {
      const m = this.meanNormal(mesh, c.p, info.kind === 'cortex' ? 4 : 2.5);
      if (!m) continue;
      const s = c.s + 4 * m.agree * m.n.dot(face);
      if (!best || s > best.s) best = { s, point: c.p, n: m.n };
    }
    if (!best) best = { point: f.surface, n: this.surfaceNormal(mesh, f.surface) ?? f.dir.clone() };
    let along = axis;
    if (cbl) {   // along the folium: across the normal and across the direction in which the grooves follow each other
      const q = mesh.worldToLocal(best.point.clone());
      along = new V3(...foliaGradient(q.x, q.y, q.z)).transformDirection(mesh.matrixWorld).cross(best.n);
      if (along.x * side < 0) along.negate();
    } else if (hippo && along.z > 0) along.negate();   // from the front
    const dir = along ? along.clone().projectOnPlane(best.n).normalize().multiplyScalar(0.9).addScaledVector(best.n, 0.44).normalize() : f.dir;
    return (mesh.userData.entry = { point: best.point, n: best.n, dir });
  }

  focusOf(mesh) {
    const bs = mesh.geometry.boundingSphere;
    const c = bs.center.clone(); mesh.localToWorld(c);
    const info = mesh.userData.info;
    let dir;
    if (info.kind === 'cortex') {
      // mean surface normal = the direction this region faces (lateral, medial, ventral...)
      const nrm = mesh.geometry.attributes.normal.array;
      dir = new V3();
      for (let i = 0; i < nrm.length; i += 3) { dir.x += nrm[i]; dir.y += nrm[i + 1]; dir.z += nrm[i + 2]; }
      dir.transformDirection(mesh.matrixWorld);
      if (dir.lengthSq() < 1e-6) dir.copy(c).normalize();
    } else {
      dir = new V3(info.hemi === 'L' ? -1 : info.hemi === 'R' ? 1 : -1, 0.5, -0.4).normalize();
    }
    const a = mesh.geometry.attributes.position.array, v = new V3();
    let best = c.clone(), bd = -Infinity;
    for (let i = 0; i < a.length; i += 9) {
      v.set(a[i], a[i + 1], a[i + 2]); mesh.localToWorld(v);
      const d = v.clone().sub(c).dot(dir) - 0.3 * v.clone().sub(c).projectOnPlane(dir).length();
      if (d > bd) { bd = d; best.copy(v); }
    }
    const medial = info.kind === 'cortex' && Math.sign(dir.x) !== (info.hemi === 'L' ? -1 : 1) && Math.abs(dir.x) > 0.3;
    return { center: c, surface: best, radius: bs.radius, dir, medial };
  }
}

// Vertices on the open edges of a cortical region: its borders with the neighbours (mesh coordinates).
function borderPoints(geo) {
  const idx = geo.index.array, a = geo.attributes.position.array, n = a.length / 3, seen = new Map();
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const i = idx[t + k], j = idx[t + (k + 1) % 3], e = i < j ? i * n + j : j * n + i;
    seen.set(e, (seen.get(e) ?? 0) + 1);
  }
  const out = [];
  for (const [e, c] of seen) if (c === 1) { const i = Math.floor(e / n) * 3; out.push(a[i], a[i + 1], a[i + 2]); }
  return out;
}

// Direction of the greatest extent of a set of points (first principal axis, by power iteration).
function longAxis(a) {
  const c = new V3(), n = a.length / 3;
  for (let i = 0; i < a.length; i += 3) { c.x += a[i] / n; c.y += a[i + 1] / n; c.z += a[i + 2] / n; }
  const v = new V3(0, 1, 0), d = new V3(), s = new V3();
  for (let k = 0; k < 12; k++) {
    s.set(0, 0, 0);
    for (let i = 0; i < a.length; i += 3) { d.set(a[i], a[i + 1], a[i + 2]).sub(c); s.addScaledVector(d, d.dot(v)); }
    v.copy(s).normalize();
  }
  return v;
}

// Cerebellar folia. The MRI surface of the cerebellum (~1 mm voxels) is only its outer hull: the
// folia, "typically only a few mm across" and tightly packed, are not resolved, and the real cortex
// (1590 cm², almost 80% of the neocortex) has about four times the area of that hull (Sereno et al.
// 2020). The shader draws them on the hull: folia run mediolaterally and, in a sagittal section,
// fan out around the fastigium, so a groove is a line of constant angle around a mediolateral axis
// through that point; deeper and wider grooves mark the main fissures (angles approximate, measured
// from straight back, upward positive): primary (+80°, between the anterior and posterior lobes on
// the upper surface), superior posterior (+40°), horizontal (+2°, around the lateral margin),
// prepyramidal (-35°), secondary (-58°) and posterolateral (-105°, between the posterior lobe and the
// flocculonodular lobe).
// On the lateral surface of the hemispheres the folia run back from the front edge, near the middle
// cerebellar peduncle, in nearly horizontal arcs: there the centre of the fan moves forward, well
// past that edge, so that the folia only converge gently toward it.
// Spacing: ~2.4 mm at 35 mm from the axis (closer near it, wider far from it); the folia are made a
// little wavy and uneven in depth. The angle of a point and these constants are in folia.js, which
// the stained section uses too, so that the grooves go on as sulci on the cut face.

// Close up, the surface of the meshes (~1 mm resolution) would look smooth and blurred. Below a few
// hundredths of a millimetre per pixel the shader adds what the pia mater looks like: a fine relief
// and, on the cortex, a network of small surface vessels. Fixed to the tissue (world position, mm).
function addSurfaceDetail(mat, kind) {
  const cortex = kind === 'cortex', cbl = kind === 'cbl';
  mat.customProgramCacheKey = () => 'detail-' + kind;   // same source, three variants
  mat.onBeforeCompile = (sh) => {
    if (cbl) { sh.uniforms.uFolC = FOLIA.center; sh.uniforms.uFolN = FOLIA.perRad; sh.uniforms.uFolF = FOLIA.front; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetW;' + (cbl ? '\nvarying vec3 vFolL, vSupV, vPostV;' : ''))
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDetW = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        + (cbl ? '\nvFolL = transformed; vSupV = normalMatrix * vec3(0.0, 0.0, 1.0); vPostV = normalMatrix * vec3(0.0, -1.0, 0.0);' : ''));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vDetW;
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1, 0, 0)), f.x), mix(dHash(i + vec3(0, 1, 0)), dHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0, 0, 1)), dHash(i + vec3(1, 0, 1)), f.x), mix(dHash(i + vec3(0, 1, 1)), dHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float dFbm(vec3 p) { return 0.5 * dNoise(p) + 0.3 * dNoise(p * 2.03 + 7.1) + 0.2 * dNoise(p * 4.1 + 3.3); }
float dVein(vec3 p, float w) { float r = abs(dFbm(p) - 0.5); return 1.0 - smoothstep(w * 0.5, w, r); }
${cbl ? `${FOLIA_GLSL}
varying vec3 vFolL, vSupV, vPostV;
// depth of the fissures (mm) at angle a around the folia axis, and its derivative (mm per radian)
vec2 folFis(float a) {
  vec2 f = vec2(0.0);
  float x, e;
  ${FISSURES.map(([deg, d]) => `x = (a - ${(deg * Math.PI / 180).toFixed(4)}) / 0.035; e = ${d.toFixed(2)} * exp(-x * x); f += vec2(e, e * -2.0 * x / 0.035);`).join('\n  ')}
  return f;
}
// depth of a folium groove (mm, >= 0) and its derivative (mm per radian): narrow grooves, rounded crests
vec2 folG(float a) {
  float ph = a * uFolN, s = fract(ph), t = 2.0 * min(s, 1.0 - s);   // t: 0 in a groove, 1 on a crest
  float D = 0.6 + 0.6 * dHash(vec3(floor(ph), 3.1, 7.7)), m = 1.0 - t;
  float dt = s < 0.5 ? 2.0 : -2.0;
  return vec2(D * m * m * m, -3.0 * D * m * m * dt * uFolN);
}` : ''}
`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float detPx = length(fwidth(vDetW));                       // mm per pixel
float detK = 1.0 - smoothstep(0.025, 0.11, detPx);
if (detK > 0.0 && ${cortex ? 'true' : 'false'}) {
  float big = dVein(vDetW / 2.6, 0.022 + detPx * 0.35);     // small arteries and veins of the pia
  float cap = dVein(vDetW / 0.7 + 11.0, 0.03 + detPx);       // finer branches
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.30, 0.32), big * 0.55 * detK);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.46, 0.46), cap * 0.28 * detK);
}
`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${cbl ? `{
  vec3 d = vFolL - uFolC, d1;
  // no folia where the cerebellum faces the brainstem (peduncles), near the axis of the fan and in
  // front of it (where the angle wraps around)
  float fade = smoothstep(9.0, 20.0, length(d.yz)) * (1.0 - smoothstep(2.5, 3.0, abs(atan(d.z, -d.y))));
  float k, a = folAngle(vFolL, d1, k);                           // lateral surface: fan centre past the front edge (folia.js)
  float u = d1.z, v = -d1.y, r2 = max(1.0, u * u + v * v);
  float fw = fwidth(a * uFolN);                                  // folia per pixel
  float lod = (1.0 - smoothstep(0.22, 0.55, fw)) * fade;         // fade out before they alias
  float lodF = (1.0 - smoothstep(0.08, 0.3, fwidth(a) / 0.035)) * fade;   // fissures stay visible further
  if (fade > 0.001) {
    vec2 g = folG(a), F = folFis(a);
    // surface height h = -(groove + fissure); where the folia fade, only the fissures stay
    // (the slope is softened: the light sees the groove as a few pixels wide, not as a sharp crease)
    float dh = -(0.4 * g.y * lod + F.y * lodF);
    vec3 ga = k * (v * vSupV - u * vPostV) / r2;                 // gradient of the angle, view space
    vec3 gv = dh * ga;
    normal = normalize(normal - (gv - dot(gv, normal) * normal));
    float groove = clamp(g.x / 0.95, 0.0, 1.0);
    float shade = mix(0.16 * fade, 0.5 * groove, lod) + 0.55 * clamp(F.x / 2.0, 0.0, 1.0) * lodF;
    diffuseColor.rgb *= 1.0 - min(0.7, shade);
  }
}` : ''}
if (detK > 0.0) {
  const float E = 0.05, LAM = 0.55;
  vec3 q = vDetW / LAM;
  float h0 = dFbm(q);
  vec3 gw = vec3(dFbm(q + vec3(E / LAM, 0, 0)) - h0, dFbm(q + vec3(0, E / LAM, 0)) - h0, dFbm(q + vec3(0, 0, E / LAM)) - h0) / E;
  vec3 gv = mat3(viewMatrix) * gw;                         // to view space, like normal
  normal = normalize(normal - 0.09 * detK * (gv - dot(gv, normal) * normal));
}
`);
  };
}
