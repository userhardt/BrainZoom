// Macro scale (units: millimetres). Real MRI-derived surfaces of one human brain
// (FreeSurfer pial surface + Desikan-Killiany parcellation + aseg subcortical structures).
import * as THREE from 'three';
import { describeMesh, LOBES } from './regions.js';

const V3 = THREE.Vector3;
const NATURAL = {
  cortex: [0.86, 0.70, 0.66], gray: [0.74, 0.60, 0.58], white: [0.93, 0.91, 0.85],
  vent: [0.45, 0.65, 0.95], cbl: [0.84, 0.66, 0.60], stem: [0.88, 0.82, 0.76],
};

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
  }

  async load(baseUrl, onProgress) {
    const get = async (name) => {
      const res = await fetch(baseUrl + name);
      if (!res.ok) throw new Error(`${baseUrl + name}: HTTP ${res.status}`);
      return res;
    };
    const manifest = await (await get('brain.json')).json();
    onProgress?.(0.05);
    // download the binary in pieces so the bar moves with the bytes (0.05 → 0.85); the size comes
    // from the index, because Content-Length is missing or compressed on some servers
    const res = await get('brain.bin');
    const total = manifest.meshes.reduce((s, mm) => Math.max(s, mm.idxOffset + mm.icount * (mm.wide ? 4 : 2)), 0);
    let ab;
    if (res.body && total > 0) {
      const reader = res.body.getReader();
      let buf = new Uint8Array(total), got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (got + value.length > buf.length) { const b2 = new Uint8Array(Math.max(buf.length * 2, got + value.length)); b2.set(buf); buf = b2; }
        buf.set(value, got);
        got += value.length;
        onProgress?.(0.05 + 0.8 * Math.min(1, got / total));
      }
      ab = buf.length === got ? buf.buffer : buf.buffer.slice(0, got);
    } else ab = await res.arrayBuffer();
    onProgress?.(0.85);
    await new Promise(r => setTimeout(r, 0));
    this.source = manifest.source;

    for (const mm of manifest.meshes) {
      const raw = new Int16Array(ab, mm.posOffset, mm.vcount * 3);
      const pos = new Float32Array(mm.vcount * 3);
      for (let i = 0; i < pos.length; i++) pos[i] = raw[i] * manifest.scale;
      const idx = mm.wide ? new Uint32Array(ab, mm.idxOffset, mm.icount) : new Uint16Array(ab, mm.idxOffset, mm.icount);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(new THREE.BufferAttribute(idx.slice(), 1));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const info = describeMesh(mm.name);
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.0, vertexColors: true, side: THREE.DoubleSide });
      addSurfaceDetail(mat, info.kind === 'cortex');
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = mm.name;
      mesh.userData.info = info;
      this.ras.add(mesh);
      this.meshes.push(mesh);
    }
    // centre the brain at the origin
    const box = new THREE.Box3().setFromObject(this.root);
    this.root.position.sub(box.getCenter(new V3()));
    this.root.updateMatrixWorld(true);
    this.box = new THREE.Box3().setFromObject(this.root);
    this.computeSulcalShading();
    this.applyMaterials();
  }

  // Darken vertices that lie deep inside sulci (distance below the hemisphere's outer envelope),
  // which reproduces the look of gyri and sulci on the pial surface.
  computeSulcalShading() {
    const NT = 72, NP = 144;
    for (const hemi of ['lh', 'rh']) {
      const ms = this.meshes.filter(m => m.name.startsWith('ctx.' + hemi));
      const c = new V3(); let n = 0;
      for (const m of ms) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += 7) { c.x += p.getX(i); c.y += p.getY(i); c.z += p.getZ(i); n++; } }
      c.multiplyScalar(1 / n);
      const env = new Float32Array(NT * NP);
      const bin = (x, y, z) => {
        const dx = x - c.x, dy = y - c.y, dz = z - c.z, r = Math.hypot(dx, dy, dz) || 1;
        const t = Math.min(NT - 1, Math.floor((Math.acos(dz / r) / Math.PI) * NT));
        const ph = Math.min(NP - 1, Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * NP));
        return [t * NP + ph, r];
      };
      for (const m of ms) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const [b, r] = bin(p.getX(i), p.getY(i), p.getZ(i)); if (r > env[b]) env[b] = r; } }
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
          const [b, r] = bin(p.getX(i), p.getY(i), p.getZ(i));
          const depth = Math.max(0, blur[b] - r);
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
    if (this.colorMode === 'lobes') return info.kind === 'cortex' ? LOBES[info.lobe].color : info.lut.map(v => 0.35 + 0.5 * v / 255);
    if (info.kind === 'cortex') return NATURAL.cortex;
    if (info.isVentricle) return NATURAL.vent;
    if (info.isWhite) return NATURAL.white;
    if (info.key === 'Cerebellum-Cortex') return NATURAL.cbl;
    if (info.key === 'Brain-Stem') return NATURAL.stem;
    return NATURAL.gray;
  }

  applyMaterials() {
    for (const m of this.meshes) {
      const info = m.userData.info, mat = m.material;
      const c = this.baseColor(info);
      mat.color.setRGB(c[0], c[1], c[2]);
      const isCtx = info.kind === 'cortex';
      let op = isCtx ? this.cortexOpacity : info.isVentricle ? 0.55 : 1;
      mat.opacity = op;
      mat.transparent = op < 0.999;
      mat.depthWrite = op > 0.6;
      m.renderOrder = isCtx ? 2 : 1;
      const isSel = m === this.selected, isHov = m === this.hovered;
      mat.emissive.setRGB(isSel ? 0.22 : isHov ? 0.1 : 0, isSel ? 0.16 : isHov ? 0.08 : 0, isSel ? 0.02 : isHov ? 0.04 : 0);
      const plane = this.activePlane();
      mat.clippingPlanes = plane ? [plane] : [];
      mat.needsUpdate = true;
      m.visible = !this.hideAll && (isCtx ? this.vis[info.hemi === 'L' ? 'lh' : 'rh'] && op > 0.01 : this.vis.sub);
    }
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

  pickables() {
    return this.meshes.filter(m => m.visible && m.material.opacity > 0.3);
  }

  // Outward surface normal around a point of a mesh: mean of the vertex normals within `radius` mm.
  surfaceNormal(mesh, point, radius = 4) {
    const local = mesh.worldToLocal(point.clone());
    const p = mesh.geometry.attributes.position.array, n = mesh.geometry.attributes.normal.array;
    const acc = new V3(), r2 = radius * radius;
    for (let i = 0; i < p.length; i += 3) {
      const dx = p[i] - local.x, dy = p[i + 1] - local.y, dz = p[i + 2] - local.z;
      if (dx * dx + dy * dy + dz * dz < r2) { acc.x += n[i]; acc.y += n[i + 1]; acc.z += n[i + 2]; }
    }
    if (acc.lengthSq() < 1e-9) return null;
    return acc.transformDirection(mesh.matrixWorld);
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

  // nearest visible structure to a world point (used to decide what tissue to show when diving)
  nearestStructure(p, prefer = null) {
    if (prefer && prefer.visible) {
      const r = this.nearestStructure(p);
      if (!r || r.mesh === prefer) return r;
      const own = this.distanceTo(prefer, p);
      return own < r.dist + 2 ? { mesh: prefer, info: prefer.userData.info, dist: own } : r;
    }
    let best = null, bd = Infinity;
    const local = new V3();
    for (const m of this.meshes) {
      if (!m.visible) continue;
      local.copy(p); m.worldToLocal(local);
      const bs = m.geometry.boundingSphere;
      const dc = bs.center.distanceTo(local) - bs.radius;
      if (dc > Math.sqrt(bd)) continue;
      const a = m.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        const dx = a[i] - local.x, dy = a[i + 1] - local.y, dz = a[i + 2] - local.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = m; }
      }
    }
    return best ? { mesh: best, info: best.userData.info, dist: Math.sqrt(bd) } : null;
  }

  distanceTo(mesh, p) {
    const local = p.clone(); mesh.worldToLocal(local);
    const a = mesh.geometry.attributes.position.array;
    let bd = Infinity;
    for (let i = 0; i < a.length; i += 3) {
      const d = (a[i] - local.x) ** 2 + (a[i + 1] - local.y) ** 2 + (a[i + 2] - local.z) ** 2;
      if (d < bd) bd = d;
    }
    return Math.sqrt(bd);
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

// Close up, the surface of the meshes (~1 mm resolution) would look smooth and blurred. Below a few
// hundredths of a millimetre per pixel the shader adds what the pia mater looks like: a fine relief
// and, on the cortex, a network of small surface vessels. Fixed to the tissue (world position, mm).
function addSurfaceDetail(mat, cortex) {
  mat.customProgramCacheKey = () => cortex ? 'detail-cortex' : 'detail';   // same source, two variants
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDetW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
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
