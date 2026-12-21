import * as THREE from 'three';
import { BrainScene } from './brain.js';
import { MicroScene, PROFILES, CELL_TYPES } from './micro.js';
import { SynapseScene, STEPS } from './synapse.js';
import { Section, grayThickness } from './section.js';
import { tr, decimal, LANG } from './i18n.js';

// One camera for every scale. The view is defined in brain space (millimetres, float64 in JS);
// the tissue block (µm) and the synapse (nm) are coordinate frames placed at their real position
// inside this brain, and each scene's camera is derived from the same view. Nothing is swapped:
// zooming in tilts the view toward a cut through the cortex, the cut face is stained (Nissl),
// then Golgi-stained neurons, the focal neuron, a spine and its synapse appear in place.

const V3 = THREE.Vector3;
const Y = new V3(0, 1, 0);
const { clamp, smoothstep } = THREE.MathUtils;

// ------------------------------------------------------------------ setup
const canvas = document.getElementById('view');
// window.showLoadError vem do index.html: troca o "Carregando…" pela mensagem e um botão de recarregar.
const NO_WEBGL = tr('Este navegador ou computador não oferece WebGL, necessário para a visualização 3D. Tente um Chrome, Edge, Firefox ou Safari atualizado e verifique se a aceleração por hardware está ligada.');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  window.showLoadError?.(NO_WEBGL);
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.localClippingEnabled = true;
renderer.autoClear = false;

const brain = new BrainScene();
const micro = new MicroScene();
const syn = new SynapseScene();
// "Reduce motion" in the system settings: the synapse fires only when asked, the impulses along the
// neurites stand still and flights are shorter (the logo of the loading screen stops in style.css)
const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)');
const applyReduce = () => { syn.auto = !REDUCE.matches; const c = document.getElementById('autoFire'); if (c) c.checked = syn.auto; };
applyReduce();
REDUCE.addEventListener('change', applyReduce);
let section = null;

// Zoom is a single continuous value: L = log10(height of the field of view in metres).
const L_MAX = -0.45, L_MIN = -7.35;
const FOV = 45, TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const LOCAL_IN = -1.45, LOCAL_OUT = -1.35;   // orbit around the cortical surface instead of the brain
const CUT = [-1.45, -1.95];                   // the cutting plane slides in up to the target
const TILT = [-1.45, -2.3];                   // zooming in here turns the view to face the cut
const FREEZE_IN = -2.3, FREEZE_OUT = -2.22;   // cut fixed; tissue block placed at the target
// Section → circuit: over ~0.6 decade (about 2 mm → 0.5 mm of field) the Golgi-stained neurons
// fill in one by one over the Nissl section (see STAGGER_GLSL in morph.js), and only once most of
// them are there does the section dim to black. Wide, overlapping bands keep the change gradual.
const MICRO_BAND = [-2.3, -2.9];              // Golgi-stained neurons fade in, cell by cell
const DARK = [-2.48, -2.98];                  // ...while the section and the brain fade to black (circuit on black)
const BRAIN_HIDE = -3.5;                      // below this only the cut face of the brain is drawn
const BC = [-5.3, -5.75];                     // dendritic spine -> synapse (nanometre model)
const DIVE_AT = -4.15;                        // below this the view locks onto a dendritic spine
const band = (l, a, b) => smoothstep(a - l, 0, a - b);   // 0 at a, 1 at b (b < a)

const view = { T: new V3(), yaw: -2.3, pitch: 0.35, L: -0.55, frame: null };  // frame: { q, n } at the surface
let Lgoal = view.L, prevL = view.L;
const upCur = new V3(0, 1, 0);
const cam = { P: new V3(), q: new THREE.Quaternion(), d: 1 };
let anchor = null;          // brain-space point kept under the cursor while zooming
let flying = null;
let tourToken = 0;
let frozen = null;          // { O, n, m, q, key, region, mesh }: frame of the tissue block (µm)
let selectedCell = null;
let panelKey = '';
let secReq = null, predictAt = 0, secInfo = null, secInfoAt = 0;
let lastWSyn = 0;
let pendingDepth = null, debugL = null;   // debug URL: depth below the surface, final zoom level
let pendingPitch = null;                  // view link: pitch to restore once the descent to debugL is done
let pendingBlock = null;                  // view link: tissue block to place at the next freeze { O, n, m, key, mesh }
const sectionPlane = new THREE.Plane();

const viewH = (l = view.L) => Math.pow(10, l) * 1e3;   // field of view height in mm

function dirYawPitch(yaw, pitch) { const c = Math.cos(pitch); return new V3(c * Math.sin(yaw), Math.sin(pitch), c * Math.cos(yaw)); }
function offsetDir() {
  const o = dirYawPitch(view.yaw, view.pitch);
  return view.frame ? o.applyQuaternion(view.frame.q) : o;
}
function setOffsetDir(w) {
  const l = w.clone().normalize();
  if (view.frame) l.applyQuaternion(view.frame.q.clone().invert());
  view.yaw = Math.atan2(l.x, l.z);
  view.pitch = clamp(Math.asin(clamp(l.y, -1, 1)), -1.5, 1.5);
}
const cameraPos = () => view.T.clone().addScaledVector(offsetDir(), viewH() / (2 * TAN));

const _look = new THREE.Matrix4();
function computeCamera(dt) {
  cam.d = viewH() / (2 * TAN);
  const o = offsetDir();
  cam.P.copy(view.T).addScaledVector(o, cam.d);
  const n = frozen ? frozen.n : view.frame ? view.frame.n : null;
  const want = Y.clone();
  if (n) { want.lerp(n, band(view.L, LOCAL_IN, -2.1)); if (want.lengthSq() < 0.01) want.copy(n); want.normalize(); }
  if (dt <= 0) upCur.copy(want); else upCur.lerp(want, 1 - Math.exp(-dt * 5)).normalize();
  if (Math.abs(o.dot(upCur)) < 0.999) { _look.lookAt(cam.P, view.T, upCur); cam.q.setFromRotationMatrix(_look); }
}

// Place a scene's camera from the shared view. Scene coordinates: p_brain = O + R * (p * scale).
function pose(s, O, R, scale, extent) {
  const c = s.camera;
  c.position.copy(cam.P);
  if (O) c.position.sub(O);
  c.position.divideScalar(scale);
  c.quaternion.copy(cam.q);
  if (R) { const inv = R.clone().invert(); c.position.applyQuaternion(inv); c.quaternion.premultiply(inv); }
  const d = cam.d / scale;
  c.near = d * 0.02; c.far = d * 60 + extent;
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
}
const m2b = (p) => p.clone().multiplyScalar(1e-3).applyQuaternion(frozen.q).add(frozen.O);
const b2m = (p) => p.clone().sub(frozen.O).applyQuaternion(frozen.q.clone().invert()).multiplyScalar(1e3);

// cross-fade compositor (only between the stained tissue and the nanometre synapse model)
const rtOpts = { samples: 4, type: THREE.HalfFloatType };
const rtA = new THREE.WebGLRenderTarget(1, 1, rtOpts), rtB = new THREE.WebGLRenderTarget(1, 1, rtOpts);
const compMat = new THREE.ShaderMaterial({
  uniforms: { a: { value: rtA.texture }, b: { value: rtB.texture }, t: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'uniform sampler2D a; uniform sampler2D b; uniform float t; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(a, vUv), texture2D(b, vUv), t); \n#include <colorspace_fragment>\n }',
  depthTest: false, depthWrite: false,
});
const compScene = new THREE.Scene();
compScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compMat));
const compCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
// full-screen black veil: the stained section and the brain fade out at the layers level
const darkMat = new THREE.ShaderMaterial({
  uniforms: { opacity: { value: 0 } },
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'uniform float opacity; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, opacity); }',
  transparent: true, depthTest: false, depthWrite: false,
});
const darkScene = new THREE.Scene();
darkScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), darkMat));

// ------------------------------------------------------------------ redraw only on change
// The brain and the stained section have no animation of their own: once the camera stops and
// nothing else changes, the last frame stays on the canvas and the GPU rests (laptop and phone
// batteries). The neurons (action-potential pulses) and the synapse are animated: always drawn.
// What changes the picture: the camera (compared with the last drawn frame, so a slow drift still
// adds up), the stained face appearing, and the scenes' own onChange (materials, selection, hover,
// cuts, a new slice from the worker), plus a resize, which clears the canvas.
let dirty = 2;                       // frames still to draw after a change
const invalidate = () => { dirty = 2; };
const lastDrawn = { P: new V3(1e9, 1e9, 1e9), q: new THREE.Quaternion(), L: 1e9, sec: false };
const drawStats = { drawn: 0, skipped: 0 };
brain.onChange = invalidate;
function needsDraw(animated) {
  if (animated || dirty > 0) return true;
  if (!!section?.mesh.visible !== lastDrawn.sec || Math.abs(view.L - lastDrawn.L) > 1e-6) return true;
  // below ~1/100 of a pixel the move would not show
  return cam.P.distanceTo(lastDrawn.P) > viewH() / window.innerHeight * 0.01 || cam.q.angleTo(lastDrawn.q) > 1e-5;
}
function markDrawn() {
  dirty = Math.max(0, dirty - 1);
  lastDrawn.P.copy(cam.P); lastDrawn.q.copy(cam.q); lastDrawn.L = view.L; lastDrawn.sec = !!section?.mesh.visible;
  drawStats.drawn++;
}
document.addEventListener('visibilitychange', invalidate);
// phones drop the WebGL context of background tabs; three.js keeps it restorable and re-uploads its
// resources when it comes back, but the scene is static: nothing would be drawn until the next touch
renderer.domElement.addEventListener('webglcontextrestored', invalidate);

function resize() {
  invalidate();
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  const pr = renderer.getPixelRatio();
  rtA.setSize(w * pr, h * pr); rtB.setSize(w * pr, h * pr);
  for (const s of [brain, micro, syn]) { s.camera.aspect = w / h; s.camera.updateProjectionMatrix(); }
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ DOM helpers
const $ = (id) => document.getElementById(id);
const panelBox = $('panel'), panel = $('panelBody'), tooltip = $('tooltip'), labelsEl = $('labels');
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fmtLen(m) {
  if (m >= 0.01) return +(m * 100).toPrecision(3) + ' cm';
  if (m >= 1e-3) return +(m * 1e3).toPrecision(3) + ' mm';
  if (m >= 1e-6) return +(m * 1e6).toPrecision(3) + ' µm';
  return +(m * 1e9).toPrecision(3) + ' nm';
}

const LEVELS = [
  { name: 'Cérebro inteiro', scale: '15 cm', L: -0.55, max: 0, min: -1.2 },
  { name: 'Região — giros e sulcos', scale: '2–6 cm', L: -1.42, max: -1.2, min: -1.75 },
  { name: 'Corte — faixa do córtex', scale: '4–20 mm', L: -2.0, max: -1.75, min: -2.45 },
  { name: 'Camadas e colunas', scale: '0.4–3 mm', L: -2.8, max: -2.45, min: -3.4 },
  { name: 'Neurônio', scale: '30–400 µm', L: -3.85, max: -3.4, min: -4.4 },
  { name: 'Dendrito e espinhos', scale: '2–30 µm', L: -4.85, max: -4.4, min: -5.45 },
  { name: 'Sinapse', scale: '20 nm–2 µm', L: -6.0, max: -5.45, min: -9 },
];
for (const lv of LEVELS) { lv.name = tr(lv.name); lv.scale = decimal(lv.scale); }
function levelIndex(l) { return LEVELS.findIndex(v => l <= v.max && l > v.min); }

const levelsEl = $('levels');
LEVELS.forEach((lv, i) => {
  const b = document.createElement('button');
  b.className = 'lvl';
  b.innerHTML = `<span class="dot"></span><span class="ln">${lv.name}</span><span class="ls">${lv.scale}</span>`;
  b.onclick = () => {
    // small screens: the levels are a pill with the current one; a tap opens the list
    if (COMPACT.matches && !levelsEl.classList.contains('open')) { closePopups('levels'); setOpen('levels', true); return; }
    setOpen('levels', false);
    goLevel(i);
  };
  levelsEl.appendChild(b);
});

// ------------------------------------------------------------------ small screens
// Same query as the compact layout in style.css. The levels list, the "⋯" menu and the brain
// controls open on demand; a tap elsewhere or Esc closes them. The info panel can be reduced to its
// title (it starts that way on phones, so the brain is in view).
const COMPACT = window.matchMedia('(max-width: 900px), (max-height: 560px)');
const popups = { levels: levelsEl, more: $('more'), ctl: $('brainCtl') };
const popupBtns = { more: $('moreBtn'), ctl: $('ctlBtn') };
function setOpen(name, open) {
  popups[name].classList.toggle('open', open);
  popupBtns[name]?.setAttribute('aria-expanded', open);
}
function closePopups(except) { for (const k in popups) if (k !== except) setOpen(k, false); }
const anyPopupOpen = () => Object.values(popups).some(p => p.classList.contains('open'));
for (const k of ['more', 'ctl']) popupBtns[k].onclick = () => { const o = !popups[k].classList.contains('open'); closePopups(k); setOpen(k, o); };
$('more').addEventListener('click', (e) => { if (e.target.closest('#more button')) setOpen('more', false); });
document.addEventListener('pointerdown', (e) => {
  if (!anyPopupOpen()) return;
  const inside = Object.entries(popups).some(([k, p]) => p.contains(e.target) || popupBtns[k]?.contains(e.target));
  if (!inside) closePopups();
}, true);
COMPACT.addEventListener('change', () => closePopups());

const panelToggle = $('panelToggle');
function setPanelMin(min) {
  panelBox.classList.toggle('min', min);
  panelToggle.textContent = min ? '▴' : '▾';
  panelToggle.setAttribute('aria-expanded', !min);
  panelToggle.setAttribute('aria-label', min ? tr('Mostrar as informações') : tr('Recolher as informações'));
}
panelToggle.onclick = () => setPanelMin(!panelBox.classList.contains('min'));
// reduced: a tap on the title opens it again
panel.addEventListener('click', (e) => { if (panelBox.classList.contains('min') && e.target.closest('h2, .sub')) setPanelMin(false); });
setPanelMin(window.matchMedia('(max-width: 600px)').matches);

// ------------------------------------------------------------------ screen readers
// The panel is long and changes often (moving over the cut, every step of the synapse), so it is
// not a live region itself: a hidden live region (#announce) reads a short summary instead. It
// speaks once the view settles (zooming through several levels gives one message, not five) and
// only what changed since the last message.
const announcer = $('announce');
let annTimer = 0, annPending = {};
const annLast = {};
function announce(part, text) {
  annPending[part] = text;
  clearTimeout(annTimer);
  annTimer = setTimeout(() => {
    const out = [];
    for (const k of ['level', 'panel', 'msg']) {
      const t = annPending[k];
      if (t && t !== annLast[k]) out.push(t);
      if (t !== undefined) annLast[k] = k === 'msg' ? null : t;   // a message may be repeated later
    }
    annPending = {};
    if (!out.length) return;
    announcer.textContent = '';   // cleared first, so the same text is read again when repeated
    setTimeout(() => { announcer.textContent = out.join('. '); }, 60);
  }, 700);
}

// ------------------------------------------------------------------ info panel
function showPanel(html, key) {
  panelKey = key; panel.innerHTML = html; panelBox.scrollTop = 0;
  const txt = (sel) => panel.querySelector(sel)?.textContent.trim().replace(/\s+/g, ' ');
  announce('panel', [txt('h2'), txt('.sub'), txt('.card h3')].filter(Boolean).join(' — '));
}

function brainPanel() {
  const m = brain.selected;
  if (!m) {
    showPanel(tr`<h2>Cérebro humano</h2>
      <p class="sub">Superfícies reconstruídas de ressonância magnética de um cérebro real (FreeSurfer).</p>
      <p>~86 bilhões de neurônios (69 bilhões no cerebelo e só 16 bilhões no córtex cerebral) e ~85 bilhões de outras células, sobretudo glia; ~1,5 kg, ~1.200 cm³. O córtex cerebral é uma lâmina dobrada de 1,7 a 4,5 mm de espessura (2,5 mm em média) com ~2.000 cm² de área.</p>
      <ul class="tips"><li><b>Roda do mouse</b>: zoom em direção ao cursor. Ao chegar perto do córtex, a vista se inclina e um corte atravessa o tecido; continue para ver as camadas, as colunas e os neurônios.</li>
      <li><b>Arrastar</b>: girar · <b>Botão direito / Shift</b>: mover</li>
      <li><b>Clique</b> numa estrutura para ver detalhes · <b>Duplo clique</b>: aproximar.</li></ul>
      <p class="muted">${esc(brain.source || '')}</p>`, 'brain');
    return;
  }
  const i = m.userData.info;
  showPanel(`<h2>${esc(i.title)}</h2>
    <p class="sub">${esc(i.hemiName)} · ${esc(i.lobeName)}${i.ba ? ' · ' + tr('Áreas de Brodmann') + ' ' + esc(i.ba) : ''}</p>
    <p>${esc(i.desc)}</p>
    <p class="muted">${tr`Tecido microscópico: ${esc(PROFILES[i.micro].name)}`}</p>
    <button class="btn" id="diveBtn">${tr('Mergulhar nesta região ↓')}</button>`, 'brain:' + m.name);
  $('diveBtn').onclick = () => diveInto(m);
}

function layersHtml(key) {
  const P = PROFILES[key];
  return `<ul class="layers">${P.layers.map(l => `<li><b>${esc(l.name)}</b> <span class="muted">${l.t} µm</span><br>${esc(l.desc)}</li>`).join('')}</ul>`;
}

function sectionPanel() {
  const now = performance.now();
  if (now - secInfoAt > 300 || !panelKey.startsWith('section')) { secInfoAt = now; secInfo = section ? section.classify(view.T) : null; }
  const info = secInfo;
  let region = null, kind = 'out';
  if (info) {
    if (info.sub >= 0) { region = brain.meshes[info.sub].userData.info; kind = info.subKey === 'ventricle' ? 'csf' : region.isWhite ? 'white' : 'nucleus'; }
    else if (info.inPial) {
      if (info.pialMesh >= 0) region = brain.meshes[info.pialMesh].userData.info;
      kind = region && info.depth < grayThickness(region.micro) ? 'cortex' : 'white';
    }
  }
  const key = 'section:' + kind + ':' + (region ? region.title + region.hemi : '');
  if (key === panelKey) return;
  const where = region ? `${esc(region.title)}${region.hemiName ? ' · ' + esc(region.hemiName) : ''}` : '';
  const intro = tr`<p>O plano de corte atravessa este cérebro real no ponto que você está olhando. A coloração de Nissl (violeta de cresila) tinge os corpos celulares: a faixa arroxeada junto à superfície é o córtex; por dentro, a substância branca quase não se cora.</p>`;
  let body;
  if (kind === 'cortex') {
    body = `<p class="sub">${where}</p>${intro}
      <h3>${esc(PROFILES[region.micro].name)}</h3>
      <p class="muted">${tr`Espessura neste tipo de córtex: ~${decimal(grayThickness(region.micro).toFixed(1))} mm. Continue o zoom: as camadas se separam, as células se alinham em minicolunas radiais (~40 µm) e, perto de 1 mm de campo, aparecem neurônios completos, como numa coloração de Golgi.`}</p>
      ${layersHtml(region.micro)}`;
  } else if (kind === 'white') {
    body = `<p class="sub">${region ? tr`Substância branca · sob ${where}` : tr('Substância branca')}</p>${intro}
      <p>${tr('Feixes de axônios mielinizados. A mielina não se cora pelo Nissl; os pontos escuros são núcleos de oligodendrócitos e astrócitos.')}</p>`;
  } else if (kind === 'nucleus') {
    body = `<p class="sub">${where}</p>${intro}
      <h3>${esc(PROFILES[region.micro].name)}</h3><p>${esc(PROFILES[region.micro].note)}</p>`;
  } else if (kind === 'csf') {
    body = `<p class="sub">${where}</p><p>${tr('Cavidade cheia de líquido cefalorraquidiano: não há tecido para corar. Arraste para mover a vista até o tecido.')}</p>`;
  } else {
    body = tr`<p>O centro da vista está fora do tecido, num sulco ou cisterna com líquido cefalorraquidiano. Arraste com o botão direito (ou Shift) para levar o corte até o córtex.</p>`;
  }
  showPanel(`<h2>${tr('Corte histológico — Nissl')}</h2>${body}`, key);
}

function microPanel() {
  const P = PROFILES[micro.profileKey];
  if (!P) return;
  const types = new Set();
  P.layers.forEach(l => l.cells.forEach(([t]) => types.add(t)));
  if (P.focal) types.add(P.focal.type);
  const legend = [...types].map(t => `<li><span class="sw" style="background:rgb(${CELL_TYPES[t].color.map(v => v * 255 | 0)})"></span>${esc(CELL_TYPES[t].pt)}</li>`).join('');
  const cell = selectedCell ? `<div class="card"><h3>${esc(CELL_TYPES[selectedCell.type].pt)}</h3><p>${esc(CELL_TYPES[selectedCell.type].desc)}</p><p class="muted">${tr`Soma: ~${Math.round(selectedCell.r * 2)} µm de diâmetro`}</p></div>` : '';
  showPanel(`<h2>${esc(P.name)}</h2>
    <p class="sub">${frozen?.region ? tr`Tecido de: ${esc(frozen.region.title)}` : ''}</p>
    ${cell}
    <p>${esc(P.note)}</p>
    ${['association', 'motor', 'sensory', 'v1'].includes(micro.profileKey) ? `<h3>${tr('Circuito da coluna')}</h3><p>${tr('O tálamo entrega a informação sobretudo à camada IV; a IV a passa às camadas II e III, que falam com outras áreas do córtex e excitam a camada V; os piramidais da V saem do córtex para o tronco encefálico, a medula e os núcleos da base, e a VI devolve projeções ao tálamo. A entrada do tálamo é minoria das sinapses e é amplificada pelo circuito recorrente local. Interneurônios PV (cesto e candelabro) inibem o soma e o segmento inicial do axônio; os SST (Martinotti) inibem os dendritos distais na camada I.')}</p>` : ''}
    ${P.focal ? `<h3>${tr('Fisiologia do neurônio')}</h3><p>${tr('O potencial de ação nasce no segmento inicial do axônio, onde os canais de Na⁺ são densos (Kole et al. 2008), e também volta pelos dendritos perdendo amplitude. Nos piramidais humanos das camadas II e III, a membrana tem ~0,5 µF/cm², metade do valor usual, o que acelera a chegada dos PPSEs ao soma (Eyal et al. 2016), e os dendritos geram potenciais de ação de Ca²⁺ de ~44 mV e ~4 ms (Gidon et al. 2020).')}</p>${['pyr5', 'betz'].includes(P.focal.type) ? `<p>${tr('Nos piramidais da camada V humana, os dendritos chegam a mais de 1,5 mm do soma, e o tufo distal fica eletricamente mais isolado que no rato: resistência de entrada de ~35 MΩ contra ~16 MΩ e menos corrente HCN (Beaulieu-Laroche et al. 2018).')}</p>` : ''}` : ''}
    ${tr`<p class="muted">Como numa coloração de Golgi, uma pequena amostra de neurônios aparece completa sobre fundo preto, o que deixa o circuito à vista (a cor indica o tipo celular). Pulsos claros = potenciais de ação. Afaste o zoom para voltar ao corte corado por Nissl.</p>
    <h3>Camadas</h3>`}${layersHtml(micro.profileKey)}
    ${tr`<h3>Tipos celulares</h3>`}<ul class="legend">${legend}<li><span class="sw" style="background:#8c1418"></span>${tr('Vasos sanguíneos')}</li></ul>`, 'micro:' + micro.profileKey + ':' + (selectedCell ? selectedCell.pos.x : ''));
}

let lastStep = -2;
function synPanel(force) {
  const k = syn.step();
  if (!force && k === lastStep && panelKey === 'syn') return;
  lastStep = k;
  const steps = STEPS.map((s, i) => `<li class="${i === k ? 'on' : ''}"><b>${esc(s.title)}</b><br>${esc(s.text)}</li>`).join('');
  showPanel(tr`<h2>Sinapse química excitatória</h2>
    <p class="sub">Botão de um axônio → espinho dendrítico do neurônio em foco</p>
    <p>Um piramidal das camadas II e III do córtex humano recebe ~15 a 30 mil sinapses excitatórias; só o neocórtex tem ~150 trilhões de sinapses. A transmissão abaixo dura ~1 ms na realidade (animação desacelerada).</p>
    <p>Entre dois piramidais humanos das camadas II e III, uma conexão tem ~4 contatos, quase nunca falha (0% das vezes, contra 25% no camundongo) e gera no soma um PPSE de ~1 mV, três vezes maior que no camundongo; os receptores NMDA aumentam e prolongam esse PPSE (Hunt et al. 2022).</p>
    <div class="row"><button class="btn" id="fireBtn">⚡ Disparar potencial de ação</button>
    <label class="chk"><input type="checkbox" id="autoFire" ${syn.auto ? 'checked' : ''}> automático</label></div>
    ${synTimeHtml()}
    <ol class="steps">${steps}</ol>
    <ul class="legend"><li><span class="sw" style="background:#ffa020"></span>Glutamato (nas vesículas e na fenda)</li><li><span class="sw" style="background:#8cff5a"></span>Ca²⁺ e canais de Ca²⁺</li><li><span class="sw" style="background:#5ab4ff"></span>Na⁺ e canais de Na⁺ do axônio</li><li><span class="sw" style="background:#eef2ff"></span>Mg²⁺ (bloqueio do NMDA)</li><li><span class="sw" style="background:#e8664c"></span>Receptores AMPA</li><li><span class="sw" style="background:#8c62e0"></span>Receptores NMDA</li><li><span class="sw" style="background:#46b0e8"></span>Receptores metabotrópicos (mGluR)</li><li><span class="sw" style="background:#e04848"></span>SNAREs: sintaxina · <span style="color:#58c060">SNAP-25</span> · <span style="color:#4a86e8">sinaptobrevina</span></li><li><span class="sw" style="background:#f0a030"></span>Sinaptotagmina (sensor de Ca²⁺)</li><li><span class="sw" style="background:#f08a30"></span>CaMKII</li><li><span class="sw" style="background:#c07028"></span>Densidade pós-sináptica (PSD-95, Homer, Shank)</li><li><span class="sw" style="background:#2aa8a0"></span>Neuroligina–<span style="color:#9a6ad8">neurexina</span></li><li><span class="sw" style="background:#3cc08c"></span>Transportadores EAAT (astrócito)</li><li><span class="sw" style="background:#e6d27a"></span>Clatrina</li><li><span class="sw" style="background:#86d0a6"></span>Microtúbulos · <span style="color:#d05050">actina</span></li></ul>`, 'syn');
  $('fireBtn').onclick = () => syn.fire();
  $('autoFire').onchange = (e) => { syn.auto = e.target.checked; };
}

function stage(wSyn) {
  if (wSyn > 0.5) return 'syn';
  if (view.L > -1.75) return 'brain';
  if (frozen && frozen.key && view.L < -2.7) return 'micro';
  return 'section';
}
function refreshPanel(wSyn) {
  const s = stage(wSyn);
  if (s === 'brain') { if (!panelKey.startsWith('brain')) brainPanel(); }
  else if (s === 'section') sectionPanel();
  else if (s === 'micro') { if (!panelKey.startsWith('micro')) microPanel(); }
  else { synPanel(panelKey !== 'syn'); drawSynTime(); }
}

// Real durations of one transmission, on a log axis (ms), with the moment shown by the animation.
// The animated cycle (s) is mapped onto real time by anchors at the steps: action potential at 0,
// fusion ~60 µs after Ca²⁺ entry, receptors ~150 µs (Sabatini and Regehr 1996), somatic EPSP peak
// ~3 ms and decay ~31 ms (Hunt et al. 2022), vesicle recycling in seconds.
const SYN_TIME = [[0, 0.01], [0.8, 0.05], [1.3, 0.11], [1.9, 0.12], [2.3, 0.15], [4.2, 3], [5.2, 30], [9.2, 10000]];
function tauToMs(tau) {
  for (let i = 0; i < SYN_TIME.length - 1; i++) {
    const [a, ma] = SYN_TIME[i], [b, mb] = SYN_TIME[i + 1];
    if (tau <= b) { const t = Math.max(0, (tau - a) / (b - a)); return Math.pow(10, Math.log10(ma) + t * (Math.log10(mb) - Math.log10(ma))); }
  }
  return 10000;
}
const epspAt = (ms) => {   // somatic unitary EPSP (mV): onset 0.15 ms, rise τ 0.85 ms, decay τ 31 ms, peak 1.1 mV
  const t = ms - 0.15;
  if (t <= 0) return 0;
  const f = (x) => (1 - Math.exp(-x / 0.85)) * Math.exp(-x / 31);
  return 1.1 * f(t) / f(0.85 * Math.log(1 + 31 / 0.85));
};
const synTimeHtml = () => `<h3>${tr('Tempo real')}</h3><canvas id="synTime" class="timeline" width="640" height="250" role="img" aria-label="${tr('Linha do tempo real da transmissão sináptica')}"></canvas>
    <p class="muted">${tr('Escala logarítmica, de 10 µs a 10 s. O ciclo animado dura 9 s, mas a transmissão leva ~0,15 ms; o PPSE no soma sobe em ~3 ms e decai em dezenas de ms; recuperar a vesícula leva segundos. Curva: PPSE unitário mediano entre piramidais humanos (1,1 mV, subida ~2,6 ms, decaimento ~31 ms; Hunt et al. 2022). A linha clara marca o momento da animação.')}</p>`;
function drawSynTime() {
  const c = $('synTime');
  if (!c) return;
  const g = c.getContext('2d'), W = c.width, H = c.height, padL = 16, padR = 16, top = 22, bot = H - 52;
  const x = (ms) => padL + (Math.log10(ms) + 2) / 6 * (W - padL - padR);   // 0.01 ms … 10 s
  const y = (mv) => bot - mv / 1.25 * (bot - top);
  g.clearRect(0, 0, W, H);
  g.font = '20px system-ui, sans-serif'; g.textAlign = 'center';
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.fillStyle = '#9aa4b8'; g.lineWidth = 1;
  [[0.01, '10 µs'], [0.1, '0,1 ms'], [1, '1 ms'], [10, '10 ms'], [100, '0,1 s'], [1000, '1 s'], [10000, '10 s']].forEach(([ms, l], i, all) => {
    g.beginPath(); g.moveTo(x(ms), top); g.lineTo(x(ms), bot); g.stroke();
    g.textAlign = i === 0 ? 'left' : i === all.length - 1 ? 'right' : 'center';   // the end labels stay inside
    g.fillText(decimal(l.replace(',', '.')), i === 0 ? 2 : i === all.length - 1 ? W - 2 : x(ms), bot + 24);
  });
  // events
  g.fillStyle = '#ffcf7a'; g.font = '18px system-ui, sans-serif';
  [[0.11, tr('fusão')], [3, tr('pico do PPSE')], [10000, tr('vesícula de volta')]].forEach(([ms, l], i) => {
    g.textAlign = i === 2 ? 'right' : 'center'; g.fillText(l, Math.min(W - 4, x(ms)), bot + 46);
  });
  // EPSP
  g.strokeStyle = '#7fd0ff'; g.lineWidth = 3; g.beginPath();
  for (let i = 0; i <= 300; i++) { const ms = Math.pow(10, -2 + i / 50); const px = x(ms), py = y(epspAt(ms)); i ? g.lineTo(px, py) : g.moveTo(px, py); }
  g.stroke();
  g.fillStyle = '#7fd0ff'; g.textAlign = 'left'; g.fillText(tr('PPSE no soma (mV)') + ' · 1,1'.replace(',', LANG === 'en' ? '.' : ','), padL + 4, top - 2);
  // the animation's moment
  if (syn.tau >= 0) {
    const px = x(tauToMs(syn.tau));
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2; g.beginPath(); g.moveTo(px, top); g.lineTo(px, bot); g.stroke();
  }
}

// ------------------------------------------------------------------ surface frame and section
const raycaster = new THREE.Raycaster();

// Below LOCAL_IN the orbit is around the point of the cortex in the centre of the view, with the
// surface normal as "up". The camera does not move when the frame changes.
function enterLocal() {
  const P = cameraPos(), o = offsetDir();
  raycaster.set(P, o.clone().negate());
  const h = brain.pick(raycaster);
  let n = Y.clone(), T = null;
  if (h) {
    n = brain.surfaceNormal(h.object, h.point) || o.clone();
    if (n.dot(o) < 0) n.negate();
    n.normalize();
    T = h.point.clone();
  }
  view.frame = { q: new THREE.Quaternion().setFromUnitVectors(Y, n), n };
  if (T) {
    const L1 = Math.log10(P.distanceTo(T) * 2 * TAN * 1e-3);
    Lgoal += L1 - view.L; prevL += L1 - view.L; view.L = L1;
    view.T.copy(T);
  }
  setOffsetDir(P.sub(view.T));
  if (view.L < -1.9) view.pitch = 0;
}
function leaveLocal() { const o = offsetDir(); view.frame = null; setOffsetDir(o); }

function sectionWanted() {
  const cut = band(view.L, CUT[0], CUT[1]);
  const R = clamp(viewH() * 2.2, 8, 110);
  if (cut > 0.001 || frozen) {
    let m, n, point;
    if (frozen) {
      // The cut stays parallel to itself but always passes through the point in focus, so the
      // stained face remains behind what is being looked at (the neurons have depth: a spine
      // can lie a little in front of or behind the original cut).
      m = frozen.m.clone(); n = frozen.n.clone();
      point = view.T.clone();
    } else {
      m = new V3(Math.sin(view.yaw), 0, Math.cos(view.yaw));
      n = Y.clone();
      if (view.frame) { m.applyQuaternion(view.frame.q); n.copy(view.frame.n); }
      n.addScaledVector(m, -n.dot(m));
      if (n.lengthSq() < 1e-6) n.set(0, 0, 1).addScaledVector(m, -m.z);
      n.normalize();
      // The plane slides in from the viewer's side, but never past the camera: with the view
      // still tilted the camera is closer to the target (along m) than 0.9 view heights, and a
      // plane behind it would show the inside of the meshes in pieces.
      const along = cameraPos().sub(view.T).dot(m);
      point = view.T.clone().addScaledVector(m, Math.min((1 - cut) * viewH() * 0.9, Math.max(0, along) * 0.6));
    }
    return { point, m, e2: n, R, own: true };
  }
  if (brain.clipOn) {   // the user's sagittal/coronal/axial cut is stained too
    const pl = brain.clipPlane, m = pl.normal.clone().negate();
    const point = view.T.clone().addScaledVector(pl.normal, -pl.distanceToPoint(view.T));
    const e2 = Math.abs(m.y) < 0.9 ? Y.clone() : new V3(0, 0, 1);
    e2.addScaledVector(m, -e2.dot(m)).normalize();
    return { point, m, e2, R: Math.max(R, 110), own: false };
  }
  return null;
}

function syncSection(now, force = false) {
  if (!section) return;
  const w = sectionWanted();
  if (!w) {
    if (secReq) { secReq = null; section.reset(); section.mesh.visible = false; brain.setSectionPlane(null); }
    return;
  }
  const vis = brain.sectionVisibility(), visKey = vis.join();
  const a = secReq;
  let need = force || !a || a.visKey !== visKey || a.own !== w.own;
  if (!need) {
    const dp = w.point.clone().sub(a.point);
    need = a.m.angleTo(w.m) > 0.004 || a.e2.angleTo(w.e2) > 0.02 || Math.abs(dp.dot(a.m)) > viewH() * 0.004
      || dp.length() > a.R * 0.3 || w.R > a.R * 1.02 || a.R > w.R * 6;
  }
  // the slicing runs in a worker that always takes the newest request, so there is no throttle here
  if (need && DEBUG) window.__why = !a ? "new" : a.visKey !== visKey ? "vis" : a.own !== w.own ? "own" : `ang=${a.m.angleTo(w.m).toFixed(4)} e2=${a.e2.angleTo(w.e2).toFixed(3)} dn=${(Math.abs(w.point.clone().sub(a.point).dot(a.m)) / viewH()).toFixed(4)} dl=${(w.point.distanceTo(a.point) / a.R).toFixed(3)} R=${(w.R / a.R).toFixed(3)}`;
  if (need) {
    section.update({ point: w.point, m: w.m, e2: w.e2, R: w.R, visible: vis, own: w.own });
    secReq = { point: w.point.clone(), m: w.m.clone(), e2: w.e2.clone(), R: w.R, visKey, own: w.own };
  }
  section.mesh.visible = !!section.applied;
}
// The brain's clip plane moves together with the stained face, when the worker's slice arrives.
function onSectionApplied(a) {
  if (!secReq) return;
  if (a.own) { sectionPlane.normal.copy(a.m).negate(); sectionPlane.constant = a.m.dot(a.point); brain.setSectionPlane(sectionPlane); }
  else brain.setSectionPlane(null);
  section.mesh.visible = true;
}
function clearMicroLabels() {
  for (const sp of micro.labelsSpec || []) { sp._el?.remove(); sp._el = null; }
}

// Fix the cut and place the tissue block where the view is: its y axis along the local normal of
// the pia (in the plane of the cut), its z axis toward the viewer.
function freeze() {
  const A = section.applied;
  // use the cut on screen (the worker's newest slice), once it passes through the point in focus
  if (!A || !A.own || Math.abs(view.T.clone().sub(A.point).dot(A.m)) > viewH() * 0.02) return;
  if (pendingBlock) { freezeAt(pendingBlock); pendingBlock = null; return; }
  const m = A.m.clone();
  const info = section.classify(view.T);
  let key = null, O = view.T.clone(), n = A.e2.clone(), region = null, mesh = null, centred = true;
  if (info) {
    if (info.sub >= 0) {
      mesh = brain.meshes[info.sub]; region = mesh.userData.info;
      key = info.subKey === 'ventricle' ? null : region.micro;
    } else if (info.inPial) {
      if (info.pialMesh >= 0) { mesh = brain.meshes[info.pialMesh]; region = mesh.userData.info; }
      if (region && info.depth < grayThickness(region.micro) + 0.2) { key = region.micro; O = info.pialPoint; n = info.pialNormal.clone(); centred = false; }
      else key = 'whitematter';
    } else if (info.pialMesh >= 0 && info.depth < 3) {
      // the view is in the CSF of a sulcus or just above the pia: use the nearest cortical bank
      mesh = brain.meshes[info.pialMesh]; region = mesh.userData.info;
      if (region?.micro) { key = region.micro; O = info.pialPoint; n = info.pialNormal.clone(); centred = false; }
    }
  }
  n.addScaledVector(m, -n.dot(m)).normalize();
  const x = new V3().crossVectors(n, m);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, n, m));
  if (key && centred) O.addScaledVector(n, PROFILES[key].layers.reduce((s, l) => s + l.t, 0) * 0.5e-3);
  placeBlock({ O, n, m, x, q, key, region, mesh });
}
// a view link brings the block of the original view: same place, same orientation, same tissue
// (the cut then follows it, because the cut of a frozen view is parallel to the block)
function freezeAt(B) {
  const n = B.n.clone(), m = B.m.clone().normalize();
  n.addScaledVector(m, -n.dot(m)).normalize();
  const x = new V3().crossVectors(n, m);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, n, m));
  const mesh = brain.meshes.find(mm => mm.name === B.mesh) || null;
  const key = B.key && PROFILES[B.key] ? B.key : null;
  placeBlock({ O: B.O.clone(), n, m, x, q, key, region: mesh?.userData.info ?? null, mesh });
}
function placeBlock({ O, n, m, x, q, key, region, mesh }) {
  frozen = { O, n, m, q, key, region, mesh };
  clearMicroLabels();
  if (key) { micro.build(key); clearMicroLabels(); }
  setDive(-1);
  section.setUV(O, x);
  selectedCell = null; panelKey = '';
}
function unfreeze() {
  setDive(-1);
  clearMicroLabels();
  frozen = null;
  section?.setUV(null, null);
  panelKey = '';
}

let diveLabels = [];
function setDive(i) {
  if (!micro.focal || !frozen || !frozen.key) i = -1;
  if (micro.diveIndex !== i) micro.setDiveSpine(i);
  for (const l of diveLabels) l._el?.remove();
  diveLabels = [];
  if (i < 0) return;
  const sp = micro.focal.spines[i];
  // the axon of the bouton runs along the spine's x axis: the two labels go to either side
  const x = new V3(1, 0, 0).applyQuaternion(sp.quat);
  diveLabels = [
    { text: tr('Espinho dendrítico'), pos: sp.base.clone().addScaledVector(sp.axis, 0.6 * sp.scale).addScaledVector(x, -1.1 * sp.scale), minL: -5.4, maxL: -4.4 },
    { text: tr('Botão pré-sináptico (axônio de outro neurônio)'), pos: sp.base.clone().addScaledVector(sp.axis, 2.1 * sp.scale).addScaledVector(x, 1.8 * sp.scale), minL: -5.4, maxL: -4.4 },
  ];
}

function minL() {
  // below the cut band the zoom waits (a few frames at most) for the tissue block to be placed
  if (!frozen) return view.frame ? -2.5 : L_MIN;
  if (!frozen.key) return -3.6;
  if (!micro.focal) return -4.6;
  return L_MIN;
}

// ------------------------------------------------------------------ flights
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

function fly({ L: L1 = view.L, target = null, dir = null, duration = 2.5 } = {}) {
  return new Promise((resolve) => {
    anchor = null;
    pendingBlock = pendingPitch = debugL = null;   // a flight replaces a view link still on its way down
    if (REDUCE.matches) duration *= 0.4;
    flying = { t: 0, duration, L0: view.L, L1, resolve, T0: view.T.clone(), target: target ? target.clone() : null, o0: offsetDir(), dir: dir ? dir.clone().normalize() : null };
  });
}
function stepFlight(dt) {
  const f = flying;
  f.t = Math.min(1, f.t + dt / f.duration);
  const e = ease(f.t);
  view.L = Lgoal = Math.max(f.L0 + (f.L1 - f.L0) * e, Math.min(f.L0, minL()));
  if (f.target) {
    // the target moves in step with the size of the view, so a long zoom never sweeps across
    // the screen: it travels while the view is wide and settles before it gets narrow
    let w = e;
    if (Math.abs(f.L1 - f.L0) > 0.3) { const s0 = 10 ** f.L0, s1 = 10 ** f.L1; w = (10 ** view.L - s0) / (s1 - s0); }
    view.T.lerpVectors(f.T0, f.target, clamp(w, 0, 1));
  }
  if (f.dir) { const o = f.o0.clone().lerp(f.dir, e); if (o.lengthSq() > 1e-6) setOffsetDir(o); }
  if (f.t >= 1) { flying = null; f.resolve(); }
}
// the tissue block is placed from the cut on screen, which comes from a worker: wait for it
function waitFrozen(ms = 4000) {
  return new Promise((res) => {
    const t0 = performance.now();
    const chk = () => (frozen || performance.now() - t0 > ms ? res() : setTimeout(chk, 16));
    chk();
  });
}
function cancelAuto() {
  tourToken++;
  if (flying) { const r = flying.resolve; flying = null; r(); }
  pendingBlock = pendingPitch = debugL = null;   // a view link still on its way down: the user took over
  syncTourBtn();
}

async function flyToStructure(mesh, { L: Lt = null, dur = 3 } = {}) {
  const tok = tourToken;
  if (view.L < -1.3) { await fly({ L: -1.2, duration: 1.8 }); if (tok !== tourToken) return; }
  const i = mesh.userData.info;
  const f = brain.focusOf(mesh);
  if (i.kind === 'cortex') {
    if (f.medial) { brain.vis[i.hemi === 'L' ? 'rh' : 'lh'] = false; }
    brain.vis[i.hemi === 'L' ? 'lh' : 'rh'] = true;
    if (brain.cortexOpacity < 0.6) brain.cortexOpacity = 1;
  } else {
    brain.vis.sub = true;
    if (brain.cortexOpacity > 0.3) brain.cortexOpacity = 0.12;
  }
  syncControls();
  brain.applyMaterials();
  brain.setSelected(mesh);
  panelKey = '';
  const target = i.kind === 'cortex' ? f.surface : f.center;
  const Lend = Lt ?? clamp(Math.log10(f.radius * 1.9e-3), -1.42, -1.0);
  await fly({ target, dir: f.dir, L: Lend, duration: dur });
}

function defaultRegion() {
  return brain.selected || frozen?.mesh || brain.meshes.find(m => m.name === 'ctx.lh.precentral');
}

// point in the middle of the cortical ribbon under the surface point at the centre of the view
function ribbonTarget() {
  if (!view.frame || view.L < -1.95) return null;   // already inside the ribbon: stay
  const sel = brain.selected?.userData.info;
  const key = sel && sel.kind === 'cortex' ? sel.micro : 'association';
  return view.T.clone().addScaledVector(view.frame.n, -grayThickness(key) * 0.5);
}

function apicalPoint() {
  // a spine on the focal neuron ~90-120 µm above the soma, along the apical dendrite
  const f = micro.focal;
  let best = 0, bd = Infinity;
  const goal = f.somaPos.clone().add(new V3(0, f.type === 'purkinje' ? 120 : 90, 0));
  f.spines.forEach((s, i) => { const d = s.cleft.distanceToSquared(goal); if (d < bd) { bd = d; best = i; } });
  return best;
}

async function diveInto(mesh) {
  const tok = ++tourToken;
  brain.setSelected(mesh);
  await levelFlights(3, () => tok === tourToken);
}

async function levelFlights(i, ok) {
  if (i === 0) { await fly({ L: LEVELS[0].L, target: new V3(), dir: dirYawPitch(-2.3, 0.35), duration: 2.8 }); return; }
  if (i === 1) { await flyToStructure(defaultRegion()); return; }
  if (!frozen) {
    if (!view.frame || view.L > -1.5) {
      await flyToStructure(defaultRegion(), { dur: 2.4 }); if (!ok()) return;
      await fly({ L: -1.6, duration: 1.2 }); if (!ok()) return;
    }
    const rt = ribbonTarget();
    if (i === 2) { await fly({ L: LEVELS[2].L, target: rt, duration: 2.6 }); return; }
    await fly({ L: -2.45, target: rt, duration: 2.8 }); if (!ok()) return;
    await waitFrozen(); if (!ok()) return;
  }
  if (i === 2) { setDive(-1); await fly({ L: LEVELS[2].L, duration: 2.2 }); return; }
  if (!frozen) return;
  if (i === 3 || !micro.focal || !frozen.key) {
    setDive(-1);
    const c = frozen.key && frozen.region?.kind === 'cortex' ? new V3(0, -grayThickness(frozen.key) * 500, 0) : micro.center;
    await fly({ L: Math.max(LEVELS[i].L, minL()), target: frozen.key ? m2b(c) : null, duration: 2.4 });
    return;
  }
  if (i === 4) { setDive(-1); await fly({ target: m2b(micro.focal.somaPos), L: LEVELS[4].L, duration: 2.6 }); return; }
  const si = micro.diveIndex >= 0 ? micro.diveIndex : apicalPoint();
  setDive(si);
  if (levelIndex(view.L) < 4) { await fly({ target: m2b(micro.focal.somaPos), L: LEVELS[4].L, duration: 2.2 }); if (!ok()) return; }
  await fly({ target: m2b(micro.focal.spines[si].cleft), L: LEVELS[5].L, duration: 3 });
  if (!ok() || i === 5) return;
  await fly({ L: LEVELS[6].L, duration: 3 });
}

function goLevel(i) {
  const tok = ++tourToken;
  return levelFlights(i, () => tok === tourToken);
}

// token of the guided tour in progress: it is running while tourActive === tourToken (any other
// flight, zoom or drag bumps tourToken and so stops it)
let tourActive = -1;
let tourBtnOn = false;
function syncTourBtn() {
  const on = tourActive === tourToken;
  if (on === tourBtnOn) return;
  tourBtnOn = on;
  const b = $('tourBtn');
  b.textContent = on ? tr('■ Parar viagem') : tr('▶ Viagem guiada');
  b.title = on ? tr('Parar a viagem guiada (Esc)') : '';
  b.setAttribute('aria-pressed', on);
}

async function tour() {
  const tok = ++tourToken;
  tourActive = tok;
  syncTourBtn();
  try { await tourSteps(tok); } finally { if (tourActive === tok) tourActive = -1; syncTourBtn(); }
}
async function tourSteps(tok) {
  const ok = () => tok === tourToken;
  brain.vis = { lh: true, rh: true, sub: true }; brain.cortexOpacity = 1; brain.setSelected(null); syncControls(); brain.applyMaterials();
  await fly({ target: new V3(), L: -0.55, dir: dirYawPitch(-2.0, 0.3), duration: 2.5 }); if (!ok()) return;
  await fly({ dir: dirYawPitch(-0.6, 0.2), duration: 4 }); if (!ok()) return;
  await flyToStructure(brain.meshes.find(m => m.name === 'ctx.lh.precentral'), { dur: 3.5 }); if (!ok()) return;
  await fly({ L: -1.6, duration: 1.5 }); if (!ok()) return;
  await fly({ L: -2.1, target: ribbonTarget(), duration: 4 }); if (!ok()) return;
  await fly({ L: -2.45, duration: 2 }); if (!ok()) return;
  await waitFrozen(); if (!ok()) return;
  await fly({ L: -2.85, duration: 2.5 }); if (!ok()) return;
  await levelFlights(4, ok); if (!ok()) return;
  await levelFlights(5, ok); if (!ok()) return;
  await levelFlights(6, ok); if (!ok()) return;
  await fly({ dir: offsetDir().applyAxisAngle(upCur, 1.2), duration: 8 });
}

// ------------------------------------------------------------------ input
const pointers = new Map();
let dragMoved = 0, lastHover = 0;
const ray = new THREE.Raycaster();
function setRay(s, x, y) {
  ray.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1), s.camera);
  return ray;
}
// ray of the shared view in brain space (double precision, valid at every scale)
function masterRay(x, y) {
  const a = window.innerWidth / window.innerHeight;
  const nx = (x / window.innerWidth) * 2 - 1, ny = -(y / window.innerHeight) * 2 + 1;
  return new THREE.Ray(cam.P.clone(), new V3(nx * TAN * a, ny * TAN, -1).normalize().applyQuaternion(cam.q));
}
// What the zoom anchor is taken from: the dive (none), the cut plane or the brain surface
const anchorMode = () => (frozen && micro.diveIndex >= 0 ? 'dive'
  : section?.applied?.own && secReq && band(view.L, CUT[0], CUT[1]) > 0.5 ? 'cut' : 'mesh');
function anchorFor(x, y) {
  const mode = anchorMode();
  if (mode === 'dive') return null;
  if (mode === 'cut') {
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(section.applied.m, section.applied.point);
    return masterRay(x, y).intersectPlane(pl, new V3());
  }
  setRay(brain, x, y);
  const h = brain.pick(ray);
  return h ? h.point.clone() : null;
}
// The anchor stays under the cursor while zooming, so the next wheel step at the same spot can
// reuse it (picking costs a ray test against the brain); a pinch keeps its own for the gesture.
let wheelAnchor = null;   // { x, y, t, mode, p }
function zoomBy(dl, x, y, given) {
  cancelAuto();
  Lgoal = clamp(Lgoal + dl, minL(), L_MAX);
  if (dl >= 0) { anchor = null; return; }
  if (given !== undefined) { anchor = given; return; }
  const now = performance.now(), mode = anchorMode(), w = wheelAnchor;
  if (w && now - w.t < 400 && Math.abs(w.x - x) <= 2 && Math.abs(w.y - y) <= 2 && w.mode === mode) { w.t = now; anchor = w.p; return; }
  anchor = anchorFor(x, y);
  wheelAnchor = { x, y, t: now, mode, p: anchor };
}
function panBy(dx, dy) {
  const upp = viewH() / window.innerHeight;
  const right = new V3(1, 0, 0).applyQuaternion(cam.q), up = new V3(0, 1, 0).applyQuaternion(cam.q);
  view.T.addScaledVector(right, -dx * upp).addScaledVector(up, dy * upp);
  if (frozen && micro.diveIndex >= 0) setDive(-1);
}

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const k = e.deltaMode === 1 ? 0.05 : e.deltaMode === 2 ? 1 : 0.0012;
  zoomBy(e.deltaY * k, e.clientX, e.clientY);
}, { passive: false });

// Two fingers: apart/together zooms around the point between them, moving them together drags
// the view (like a map). That point of the brain stays between the fingers, so it is picked once.
let pinch = null;   // { d, mx, my, anchor }
const twoFingers = () => {
  const [a, b] = [...pointers.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
};
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey });
  dragMoved = 0;
  wheelAnchor = null;
  if (pointers.size === 2) { pinch = twoFingers(); pinch.anchor = undefined; }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) { hover(e.clientX, e.clientY); return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  dragMoved += Math.abs(dx) + Math.abs(dy);
  if (dragMoved > 3) cancelAuto();
  if (pointers.size === 2 && pinch) {
    const now = twoFingers();
    panBy(now.mx - pinch.mx, now.my - pinch.my);
    if (now.d > 0 && pinch.d > 0 && now.d !== pinch.d) {
      const dl = -Math.log10(now.d / pinch.d);
      if (dl < 0 && pinch.anchor === undefined) pinch.anchor = anchorFor(now.mx, now.my);
      zoomBy(dl, now.mx, now.my, dl < 0 ? pinch.anchor : undefined);
    }
    Object.assign(pinch, now);
    return;
  }
  if (p.button === 2 || p.button === 1 || p.shift) { panBy(dx, dy); anchor = null; }
  else {
    view.yaw -= dx * 0.006;
    view.pitch = clamp(view.pitch + dy * 0.006, -1.5, 1.5);
  }
});
const endPointer = (e) => {
  const p = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (p && dragMoved < 4 && pointers.size === 0 && e.type === 'pointerup' && p.button === 0) click(e.clientX, e.clientY);
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('dblclick', (e) => zoomBy(-0.6, e.clientX, e.clientY));
canvas.addEventListener('pointerleave', () => { tooltip.hidden = true; brain.setHover(null); });

function click(x, y) {
  const s = stage(lastWSyn);
  if (s === 'brain') {
    setRay(brain, x, y);
    const h = brain.pick(ray);
    brain.setSelected(h ? h.object : null);
    brainPanel();
  } else if (s === 'micro') {
    setRay(micro, x, y);
    selectedCell = micro.pickCell(ray);
    microPanel();
  }
}

function hover(x, y) {
  const now = performance.now();
  if (now - lastHover < 60) return;
  lastHover = now;
  if (stage(lastWSyn) !== 'brain' || flying) { tooltip.hidden = true; brain.setHover(null); return; }
  setRay(brain, x, y);
  const h = brain.pick(ray);
  brain.setHover(h ? h.object : null);
  if (h) {
    const i = h.object.userData.info;
    tooltip.textContent = i.title + (i.hemi ? (i.hemi === 'L' ? tr(' (esq.)') : tr(' (dir.)')) : '');
    tooltip.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
    tooltip.hidden = false;
  } else tooltip.hidden = true;
}

window.addEventListener('keydown', (e) => {
  // campos de formulário (busca, seletor de corte, controles deslizantes) ficam com as próprias teclas
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;
  // espaço ou Enter num botão em foco aciona o botão, não o atalho
  if (tag === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
  const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  if (e.key === 'Escape' && anyPopupOpen()) closePopups();   // first Esc closes an open menu
  else if (e.key === 'Escape') { if (flying || tourActive === tourToken) cancelAuto(); else return; }
  else if (e.key === '+' || e.key === '=') zoomBy(-0.25, cx, cy);
  else if (e.key === '-') zoomBy(0.25, cx, cy);
  else if (e.key === 'ArrowLeft') view.yaw += 0.1;
  else if (e.key === 'ArrowRight') view.yaw -= 0.1;
  else if (e.key === 'ArrowUp') view.pitch = Math.min(1.5, view.pitch + 0.1);
  else if (e.key === 'ArrowDown') view.pitch = Math.max(-1.5, view.pitch - 0.1);
  else if (e.key === ' ' && lastWSyn > 0.5) syn.fire();
  else return;
  e.preventDefault();
});

// ------------------------------------------------------------------ controls
function syncControls() {
  $('opacity').value = brain.cortexOpacity;
  $('lh').checked = brain.vis.lh; $('rh').checked = brain.vis.rh; $('sub').checked = brain.vis.sub;
}
document.querySelectorAll('[name=color]').forEach(r => r.onchange = () => { brain.colorMode = r.value; brain.applyMaterials(); });
$('opacity').oninput = (e) => { brain.cortexOpacity = +e.target.value; brain.applyMaterials(); };
for (const k of ['lh', 'rh', 'sub']) $(k).onchange = (e) => { brain.vis[k] = e.target.checked; brain.applyMaterials(); };
const clipUpdate = () => brain.setClip($('clipAxis').value, +$('clipPos').value);
$('clipAxis').onchange = () => { $('clipPos').disabled = $('clipAxis').value === 'none'; clipUpdate(); };
$('clipPos').oninput = clipUpdate;
$('tourBtn').onclick = () => { if (tourActive === tourToken) cancelAuto(); else tour(); };

// ------------------------------------------------------------------ view link
// "Copiar link" puts the view in the URL fragment (#T=…&L=…): the point in focus (mm), the zoom,
// the orbit angles, the surface normal of the local frame, the selected structure and the brain
// controls. Opening the link, or pasting it in the same tab, rebuilds the view. Below the surface
// it goes down the way a zoom would (the cut and the tissue block are placed on the way), and the
// tissue is procedural with fixed seeds, so the same cells and the same spine come back.
const fx = (v, d) => +v.toFixed(d);
function viewLink() {
  const parts = [
    'T=' + view.T.toArray().map(v => fx(v, 4)).join(','),
    'L=' + fx(view.L, 3),
    'o=' + fx(view.yaw, 4) + ',' + fx(view.pitch, 4),
  ];
  if (view.frame) parts.push('n=' + view.frame.n.toArray().map(v => fx(v, 5)).join(','));
  // below the cut: the tissue block (origin in mm, its normal and the normal of the cut)
  if (frozen) {
    parts.push('b=' + [...frozen.O.toArray().map(v => fx(v, 5)), ...frozen.n.toArray().map(v => fx(v, 6)), ...frozen.m.toArray().map(v => fx(v, 6))].join(','));
    parts.push('k=' + (frozen.key ?? '-'));
    if (frozen.mesh) parts.push('bm=' + encodeURIComponent(frozen.mesh.name));
  }
  if (brain.selected) parts.push('sel=' + encodeURIComponent(brain.selected.name));
  if (brain.colorMode !== 'natural') parts.push('cor=' + brain.colorMode);
  const ver = ['lh', 'rh', 'sub'].filter(k => brain.vis[k]);
  if (ver.length < 3) parts.push('ver=' + (ver.join(',') || '-'));
  if (brain.cortexOpacity < 1) parts.push('op=' + fx(brain.cortexOpacity, 2));
  if ($('clipAxis').value !== 'none') parts.push('corte=' + $('clipAxis').value + ',' + fx(+$('clipPos').value, 3));
  const u = new URL(location.href);
  u.hash = parts.join('&');
  return u.href;
}

function applyViewLink(hash) {
  if (!section) return false;   // the brain is still loading
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const nums = (k, n) => {
    const a = (p.get(k) ?? '').split(',').map(Number);
    return a.length === n && a.every(Number.isFinite) ? a : null;
  };
  const T = nums('T', 3), o = nums('o', 2), n = nums('n', 3), L = Number(p.get('L'));
  if (!T || !o || !p.has('L') || !Number.isFinite(L)) return false;
  cancelAuto();
  if (frozen) unfreeze();
  debugL = pendingPitch = pendingDepth = pendingBlock = null;
  anchor = null;
  const b = nums('b', 9);
  if (b && L < FREEZE_IN) {
    pendingBlock = { O: new V3(b[0], b[1], b[2]), n: new V3(b[3], b[4], b[5]), m: new V3(b[6], b[7], b[8]), key: p.get('k'), mesh: p.get('bm') };
    if (pendingBlock.n.lengthSq() < 0.5 || pendingBlock.m.lengthSq() < 0.5) pendingBlock = null;
  }
  // brain controls
  const cor = p.get('cor');
  brain.colorMode = ['regions', 'lobes'].includes(cor) ? cor : 'natural';
  document.querySelectorAll('[name=color]').forEach(r => { r.checked = r.value === brain.colorMode; });
  const ver = p.has('ver') ? p.get('ver').split(',') : ['lh', 'rh', 'sub'];
  brain.vis = { lh: ver.includes('lh'), rh: ver.includes('rh'), sub: ver.includes('sub') };
  const op = Number(p.get('op') ?? 1);
  brain.cortexOpacity = Number.isFinite(op) ? clamp(op, 0, 1) : 1;
  const [axis, pos] = (p.get('corte') ?? 'none').split(',');
  const axisOk = ['sag', 'cor', 'axi'].includes(axis);
  $('clipAxis').value = axisOk ? axis : 'none';
  $('clipPos').disabled = !axisOk;
  $('clipPos').value = axisOk && Number.isFinite(+pos) ? clamp(+pos, -1, 1) : 0;
  syncControls();
  clipUpdate();
  brain.setSelected(brain.meshes.find(m => m.name === p.get('sel')) || null);
  panelKey = '';
  // the view
  const Lt = clamp(L, L_MIN, L_MAX);
  view.T.fromArray(T);
  view.yaw = o[0];
  view.pitch = clamp(o[1], -1.5, 1.5);
  if (n && Lt < LOCAL_OUT && new V3().fromArray(n).lengthSq() > 0.5) {
    const nv = new V3().fromArray(n).normalize();
    view.frame = { q: new THREE.Quaternion().setFromUnitVectors(Y, nv), n: nv };
    // start above the cut and go down from there, like the debug URL (?L=…)
    const L0 = Math.max(Lt, -1.6);
    view.L = Lgoal = prevL = L0;
    if (Lt < L0) { debugL = Lt; pendingPitch = view.pitch; }
  } else {
    view.frame = null;
    view.L = Lgoal = prevL = Lt;
  }
  computeCamera(0);
  invalidate();
  return true;
}

let linkMsgTimer = 0;
function linkFeedback(text) {
  const b = $('linkBtn');
  b.textContent = text;
  clearTimeout(linkMsgTimer);
  linkMsgTimer = setTimeout(() => { b.textContent = tr('Copiar link'); }, 2200);
}
$('linkBtn').onclick = async () => {
  const url = viewLink();
  try {
    await navigator.clipboard.writeText(url);
    linkFeedback(tr('Link copiado ✓'));
    announce('msg', tr('Link desta vista copiado'));
  } catch {
    // clipboard refused (permission, old browser): the address bar gets the link to copy from
    history.replaceState(null, '', url);
    linkFeedback(tr('Copie da barra de endereço'));
    announce('msg', tr('Não foi possível copiar: o link está na barra de endereço'));
  }
};
// the other language: the same view, loaded again
$('langBtn').onclick = () => {
  const u = new URL(viewLink());
  u.searchParams.set('lang', LANG === 'en' ? 'pt' : 'en');
  location.href = u.href;
};
window.addEventListener('hashchange', () => applyViewLink(location.hash));
$('homeBtn').onclick = () => goLevel(0);

// ------------------------------------------------------------------ labels
function drawLabels(microA, wSyn) {
  const lists = [[micro, (micro.labelsSpec || []).concat(diveLabels), frozen && frozen.key ? microA : 0], [syn, syn.labelsSpec, wSyn]];
  const v = new V3();
  const W = window.innerWidth, H = window.innerHeight;
  for (const [s, specs, wt] of lists) {
    for (const sp of specs) {
      const on = wt > 0.05 && view.L >= sp.minL && view.L <= sp.maxL;
      if (!on) { if (sp._el) sp._el.style.opacity = 0; continue; }
      if (!sp._el) { sp._el = document.createElement('div'); sp._el.className = sp.cls || 'lbl'; sp._el.textContent = sp.text; labelsEl.appendChild(sp._el); }
      v.copy(sp.pos).project(s.camera);
      if (v.z > 1 || v.z < -1) { sp._el.style.opacity = 0; continue; }
      const edge = Math.min(1, (sp.maxL - view.L) / 0.25, (view.L - sp.minL) / 0.25);
      sp._el.style.opacity = Math.max(0, Math.min(wt, edge)).toFixed(2);
      sp._el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px)`;
    }
  }
}

// ------------------------------------------------------------------ HUD
let lastLevel = -1;
function drawHud() {
  const viewHm = Math.pow(10, view.L);
  const pxPerM = window.innerHeight / viewHm;
  const target = 120 / pxPerM;
  const p = Math.pow(10, Math.floor(Math.log10(target)));
  const nice = [1, 2, 5, 10].map(k => k * p).reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
  $('barLine').style.width = (nice * pxPerM).toFixed(1) + 'px';
  $('barText').textContent = fmtLen(nice);
  $('fov').textContent = tr('Campo de visão:') + ' ' + fmtLen(viewHm);
  const li = levelIndex(view.L);
  if (li !== lastLevel) {
    lastLevel = li;
    [...levelsEl.children].forEach((b, i) => {
      b.classList.toggle('on', i === li);
      if (i === li) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    $('levelName').textContent = LEVELS[li]?.name ?? '';
    if (LEVELS[li]) announce('level', tr('Nível:') + ' ' + LEVELS[li].name);
  }
  $('zoomFill').style.height = (((L_MAX - view.L) / (L_MAX - L_MIN)) * 100).toFixed(1) + '%';
  $('brainCtl').classList.toggle('hidden', view.L < -2.0);
  $('hint').classList.toggle('hidden', !(frozen && frozen.key && !micro.focal && view.L < -4.3));
  syncTourBtn();
}

// ------------------------------------------------------------------ main loop
const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  const raw = clock.getDelta(), dt = Math.min(0.05, raw);
  const t = performance.now(), drawn = drawStats.drawn;
  // the zoom glide gets the real time (up to 0.25 s): on a slow device it keeps its pace instead of
  // crawling at the frame rate (the exponential approach is stable for any step)
  tick(dt, clock.elapsedTime, t, true, Math.min(0.25, raw));
  watchFrameRate(t, drawStats.drawn > drawn);
}

// Adaptive resolution: phones draw at twice the CSS resolution, which the animated tissue levels
// may not sustain. The time between two drawn frames in a row is averaged over 45 of them; above
// 26 ms (under ~38 frames per second) the resolution goes down a step (2 → 1.5 → 1), never below
// one pixel per CSS pixel. It only goes down: going back up could make it go back and forth.
// Gaps over 100 ms (a stall, a hidden or throttled tab) are not counted.
const PR_MIN = Math.min(1, window.devicePixelRatio);
const rate = { last: 0, drew: false, sum: 0, n: 0 };
drawStats.pixelRatio = renderer.getPixelRatio();
function watchFrameRate(t, drew) {
  if (drew && rate.drew && t - rate.last < 100 && !document.hidden) { rate.sum += t - rate.last; rate.n++; }
  rate.drew = drew; rate.last = t;
  if (rate.n < 45) return;
  const avg = rate.sum / rate.n, pr = renderer.getPixelRatio();
  rate.sum = rate.n = 0;
  if (avg > 26 && pr > PR_MIN + 0.01) {
    renderer.setPixelRatio(Math.max(PR_MIN, pr - 0.5));
    drawStats.pixelRatio = renderer.getPixelRatio();
    resize();
  }
}

function tick(dt, time, now, render, zdt = dt) {
  if (flying) stepFlight(dt);
  else {
    const before = view.L;
    view.L += (Lgoal - view.L) * (1 - Math.exp(-zdt * 9));
    if (anchor) view.T.sub(anchor).multiplyScalar(Math.pow(10, view.L - before)).add(anchor);
    if (Math.abs(Lgoal - view.L) < 1e-4) anchor = null;
  }

  // orbit frame at the cortical surface
  if (!view.frame && view.L < LOCAL_IN && !(flying && (flying.target || flying.dir))) enterLocal();
  else if (view.frame && view.L > LOCAL_OUT) leaveLocal();
  if (pendingDepth !== null && view.frame) { view.T.addScaledVector(view.frame.n, -pendingDepth); pendingDepth = null; }
  if (debugL !== null && view.frame && pendingDepth === null) {
    const L1 = frozen ? debugL : Math.max(debugL, -2.45);
    if (view.L > L1) { view.L = Lgoal = L1; }
    if (frozen || debugL >= -2.45) debugL = null;
  }
  // the jump down the tilt band flattened the pitch: put back the one of the view link
  if (debugL === null && pendingPitch !== null) { view.pitch = pendingPitch; pendingPitch = null; }

  // zooming in turns the view to face the cut (like a map that tilts toward the horizon)
  const dL = view.L - prevL;
  if (dL < 0 && view.frame && !frozen && view.L < TILT[0] && view.L > TILT[1] - 0.2 && !(flying && flying.dir)) view.pitch *= Math.exp(4.5 * dL);

  syncSection(now);
  if (!frozen && secReq?.own && section.applied?.own && view.L < -1.6 && now - predictAt > 300) {
    predictAt = now;
    const info = section.classify(view.T);
    if (info) prewarm(info.sub >= 0 ? (info.subKey === 'ventricle' ? null : brain.meshes[info.sub].userData.info.micro)
      : info.pialMesh >= 0 ? brain.meshes[info.pialMesh].userData.info.micro : null);
  }
  if (!frozen && view.L < FREEZE_IN && secReq?.own) freeze();
  else if (frozen && view.L > FREEZE_OUT) unfreeze();

  // zooming in past the cut gently steers the view onto the tissue block (it only covers ~1.4 mm
  // of the cut), so a deep zoom always ends among cells instead of in empty CSF
  if (frozen && frozen.key && dL < 0 && view.L < -2.4 && !(flying && flying.target)) {
    const P = PROFILES[frozen.key], p = b2m(view.T), W = P.W ?? 1400;
    const thick = P.layers.reduce((s, l) => s + l.t, 0);   // block spans y ∈ [-thick, 0]
    const c = p.clone();
    c.x = Math.min(W * 0.38, Math.max(-W * 0.38, c.x));
    c.y = Math.min(-40, Math.max(-thick + 40, c.y));
    if (c.distanceToSquared(p) > 1) view.T.lerp(m2b(c), Math.min(1, -dL * 2.5));
  }

  if (frozen && micro.focal && frozen.key && !flying) {
    if (view.L < DIVE_AT) {
      if (micro.diveIndex < 0) setDive(micro.nearestSpine(b2m(view.T)));
      if (micro.diveIndex >= 0) view.T.lerp(m2b(micro.focal.spines[micro.diveIndex].cleft), DEBUG ? 1 : 1 - Math.exp(-dt * 3));
    } else if (micro.diveIndex >= 0 && view.L > DIVE_AT + 0.15) setDive(-1);
  }
  if (Lgoal < minL()) Lgoal = minL();
  prevL = view.L;

  // cameras
  computeCamera(dt);
  const diving = frozen && frozen.key && micro.focal && micro.diveIndex >= 0;
  const wSyn = diving ? band(view.L, BC[0], BC[1]) : 0;
  const microA = frozen && frozen.key ? band(view.L, MICRO_BAND[0], MICRO_BAND[1]) : 0;
  const darkA = frozen && frozen.key ? band(view.L, DARK[0], DARK[1]) : 0;
  lastWSyn = wSyn;
  brain.setHideAll(view.L < BRAIN_HIDE);
  pose(brain, null, null, 1, view.L < BRAIN_HIDE ? 1 : 600);
  if (microA > 0.003) {
    pose(micro, frozen.O, frozen.q, 1e-3, 3e3); micro.update(REDUCE.matches ? 0 : time); micro.setFade(microA); micro.setDark(darkA);
    // detailed spines within a few view heights of the point in focus, once they are big enough to see
    micro.updateSpineLOD(b2m(view.T), view.L < -3.9 ? clamp(viewH() * 1e3 * 1.6, 5, 40) : 0);
  }
  const pxScale = renderer.domElement.height / (2 * TAN);
  if (diving) {
    const sp = micro.focal.spines[micro.diveIndex];
    pose(syn, m2b(sp.cleft), frozen.q.clone().multiply(sp.quat), 1e-6 * sp.scale, 2e4);
  }
  if (wSyn > 0.001 || syn.tau >= 0) {
    // debug (?synt=2.5): start one cycle when the synapse appears and freeze it at that moment
    let sdt = dt;
    if (DEBUG && debugSynT !== null) {
      if (!debugSynStarted && wSyn > 0.5) {
        debugSynStarted = true; syn.auto = false; syn.fire();
        let tt = time;   // run the cycle up to the requested moment without drawing
        while (syn.tau >= 0 && syn.tau < debugSynT) { tt += 1 / 60; syn.update(1 / 60, tt, pxScale); }
      }
      sdt = 0;
    }
    syn.update(sdt, time, pxScale);
  }
  if (!render) return;

  // render: brain (with the stained cut) + stained neurons in place; synapse model cross-fades in
  const renderTissue = (rt) => {
    renderer.setRenderTarget(rt); renderer.clear();
    if (darkA < 0.999) renderer.render(brain.scene, brain.camera);   // fully dark: only the circuit
    if (darkA > 0.001 && darkA < 0.999) { darkMat.uniforms.opacity.value = darkA; renderer.render(darkScene, compCam); }
    if (microA > 0.003) { renderer.clearDepth(); renderer.render(micro.scene, micro.camera); }
  };
  if (!needsDraw((microA > 0.003 && !REDUCE.matches) || wSyn > 0.001)) drawStats.skipped++;
  else {
    if (wSyn < 0.002) renderTissue(null);
    else if (wSyn > 0.998) { renderer.setRenderTarget(null); renderer.clear(); renderer.render(syn.scene, syn.camera); }
    else {
      renderTissue(rtA);
      renderer.setRenderTarget(rtB); renderer.clear(); renderer.render(syn.scene, syn.camera);
      renderer.setRenderTarget(null); renderer.clear();
      compMat.uniforms.t.value = wSyn;
      renderer.render(compScene, compCam);
    }
    markDrawn();
  }
  document.body.classList.toggle('light', view.L < -1.85 && wSyn < 0.5 && darkA < 0.5);
  drawLabels(microA, wSyn);
  drawHud();
  refreshPanel(wSyn);
  if (DEBUG) {
    debugFrames++;
    const dv = frozen && micro.diveIndex >= 0 ? b2m(view.T).distanceTo(micro.focal.spines[micro.diveIndex].cleft).toFixed(3) : '-';
    document.title = window.__simDone ?? JSON.stringify({ L: +view.L.toFixed(3), frames: debugFrames, t: +time.toFixed(2), key: frozen?.key ?? null, dive: micro.diveIndex, dCleftUm: dv, pitch: +view.pitch.toFixed(3), wSyn: +wSyn.toFixed(2), synTau: +syn.tau.toFixed(2), synStarted: debugSynStarted });
  }
}
const DEBUG = new URLSearchParams(location.search).has('debug');
const debugSynT = new URLSearchParams(location.search).has('synt') ? +new URLSearchParams(location.search).get('synt') : null;
let debugSynStarted = false;
let debugFrames = 0;

// Debug only: run the real update logic at 60 steps/s without drawing, to check the zoom path
// (?debug&sim=zoom&n=60), a level flight (?debug&sim=level&to=6) or the guided tour (?debug&sim=tour).
async function simulate(q) {
  let t = 0;
  const log = [];
  const prof = (obj, name) => {
    const f = obj[name].bind(obj);
    obj[name] = (...a) => {
      const t0 = performance.now(); const r = f(...a); const ms = performance.now() - t0;
      let extra = '';
      if (name === 'update' && section.js) { const c = section.js.cellStart; let mx = 0, s = 0; for (let k = 1; k < c.length; k += 4) { mx = Math.max(mx, c[k]); s += c[k]; } extra = ` segs=${section.js.segs.length / 5} R=${section.js.R.toFixed(1)} list avg=${(s / (c.length / 4)).toFixed(0)} max=${mx}`; }
      log.push(`  [${name}] ${ms.toFixed(1)}ms L=${view.L.toFixed(2)} ${name === 'update' ? window.__why : ''}${extra}`);
      return r;
    };
  };
  prof(section, 'update'); prof(micro, 'build');
  const steps = async (n, f) => {
    for (let i = 0; i < n; i++) {
      f?.(i);
      t += 1 / 60;
      tick(1 / 60, t, t * 1000, false);
      if (i % 30 === 0) log.push(`${t.toFixed(1)}s L=${view.L.toFixed(2)} p=${view.pitch.toFixed(2)} ${view.frame ? 'local' : 'world'} ${frozen ? 'frozen:' + frozen.key : ''} ${micro.diveIndex >= 0 ? 'dive' : ''}`);
      await new Promise((r) => setTimeout(r, 0));   // let flights and worker replies come in
    }
  };
  const mode = q.get('sim');
  if (mode === 'zoom') {
    const cx = window.innerWidth / 2 - 160, cy = window.innerHeight / 2;
    for (let k = 0; k < +(q.get('n') ?? 60); k++) await steps(8, (i) => { if (i === 0) zoomBy(-0.12, cx, cy); });
    await steps(120);
  } else if (mode === 'level') {
    goLevel(+q.get('to')); await steps(60 * +(q.get('secs') ?? 14));
  } else if (mode === 'tour') {
    tour(); await steps(60 * +(q.get('secs') ?? 50));
  } else if (mode === 'idle') {
    await steps(60 * +(q.get('secs') ?? 10));   // just time passing: e.g. a view link (#T=…) settling
  }
  const pre = document.createElement('pre');
  pre.id = 'simlog'; pre.textContent = log.join('\n'); pre.hidden = true;
  document.body.appendChild(pre);
  { const A = section.applied; log.push(`  [state] req=${!!secReq} reqOwn=${secReq?.own} applied=${!!A} own=${A?.own} dn=${A ? (Math.abs(view.T.clone().sub(A.point).dot(A.m)) / viewH()).toFixed(4) : "-"} busy=${section.busy} L=${view.L.toFixed(2)} frame=${!!view.frame} cut=${band(view.L, CUT[0], CUT[1]).toFixed(2)}`); }
  window.__simDone = 'SIMDONE ' + log.filter(l => !l.startsWith('  [update]') && !l.startsWith('  [build] 0.0')).slice(-4).join(' | ');
}

// ------------------------------------------------------------------ boot
(async () => {
  try {
    let downloaded = 0, prep = false;
    const loading = brain.load('data/', (p, phase) => {
      $('loadBar').style.width = (p * 100).toFixed(0) + '%';
      downloaded = p;
      if (phase === 'prep') { prep = true; $('loadText').textContent = tr('Preparando o cérebro…'); }
    });
    // The synapse membranes (~0.8 s of work, in slices of ~10 ms). On a slow connection the page only waits
    // for the brain data, so they are built then (still under half the download after 250 ms); on a
    // fast one or from the cache that would delay the start, so they wait for idle moments after it.
    const afterReady = (f) => (!window.appReady ? setTimeout(() => afterReady(f), 300)
      : window.requestIdleCallback ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 500));
    let slowNet = null;   // decided once, 250 ms into the download
    syn.buildSurfacesIdle((f) => {
      if (slowNet === null) setTimeout(() => { slowNet = !prep && downloaded < 0.45; (slowNet ? f : () => afterReady(f))(); }, 250);
      else if (slowNet && !prep) setTimeout(f, 0);
      else afterReady(f);
    });
    await loading;
  } catch (err) {
    window.showLoadError?.(tr`Não foi possível carregar os dados do cérebro (${err.message}). Verifique a conexão e recarregue a página.`);
    return;
  }
  section = new Section(brain);
  // compile the brain's shaders while the loading screen is still up, in parallel where the browser
  // can (KHR_parallel_shader_compile), instead of all at once inside the first frame
  try { await Promise.race([renderer.compileAsync(brain.scene, brain.camera), new Promise(r => setTimeout(r, 2000))]); } catch { /* first frame compiles */ }
  section.onApplied = onSectionApplied;
  section.onChange = invalidate;
  // search list
  const dl = $('structList');
  // comparação sem acentos, maiúsculas nem pontuação: "cortex motor" acha "Córtex motor",
  // "pos-central" acha "pós-central"; o nome FreeSurfer em inglês (precentral, Hippocampus) também vale
  const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const entries = brain.meshes.map(m => {
    const i = m.userData.info;
    const label = i.title + (i.hemi ? (i.hemi === 'L' ? tr(' — esquerdo') : tr(' — direito')) : '');
    // in English the Portuguese name is searched too
    const pt = i.titlePt && i.titlePt !== i.title ? fold(i.titlePt) : '';
    return { m, label, key: fold(label), pt, en: fold(m.name.replace(/^(ctx\.[lr]h|sub)\./, '')).replace(/ /g, '') };
  }).sort((a, b) => a.label.localeCompare(b.label, LANG === 'en' ? 'en' : 'pt'));
  for (const e of entries) { const o = document.createElement('option'); o.value = e.label; dl.appendChild(o); }
  $('search').addEventListener('change', (e) => {
    const q = fold(e.target.value);
    if (!q) return;
    const words = q.split(' ');
    const all = (s) => words.every(w => s.includes(w));
    const hit = entries.find(x => x.key === q) || entries.find(x => x.key.includes(q)) || entries.find(x => all(x.key))
      || entries.find(x => x.pt && (x.pt === q || x.pt.includes(q) || all(x.pt)))
      || entries.find(x => x.en === q.replace(/ /g, '')) || entries.find(x => x.en.includes(q.replace(/ /g, '')) || all(x.en));
    if (hit) { cancelAuto(); flyToStructure(hit.m); }
    e.target.blur();
  });
  syncControls();
  $('loading').classList.add('done');
  brainPanel();
  window.appReady = true;
  window.__brainZoom = { brain, micro, syn, section, view, drawStats, viewLink, renderer, resize, m2b };
  const q = new URLSearchParams(location.search);
  if (q.has('L')) { // debug: jump straight to a zoom level above a structure (?L=-2.8&at=ctx.lh.precentral&depth=1.5)
    const m = brain.meshes.find(x => x.name === (q.get('at') || 'ctx.lh.precentral'));
    const f = brain.focusOf(m);
    view.T.copy(f.surface); setOffsetDir(f.dir);
    // start above the cut and go down the way a zoom would (the cut and the tissue block need it)
    const Lq = +q.get('L');
    view.L = Lgoal = prevL = Math.max(Lq, -1.6);
    if (Lq < -1.6) debugL = Lq;
    if (q.has('depth')) pendingDepth = +q.get('depth');
  }
  if (location.hash.includes('T=')) applyViewLink(location.hash);
  computeCamera(0);
  if (DEBUG && q.has('sim')) await simulate(q);
  frame();
  if (q.has('clip')) { $('clipAxis').value = q.get('clip'); $('clipPos').disabled = false; $('clipPos').value = q.get('pos') ?? 0; clipUpdate(); }
  if (q.has('level')) goLevel(+q.get('level'));
  if (q.has('tour')) tour();
  warmUp();
})();

// ------------------------------------------------------------------ warm-up
// Everything that would otherwise happen the first time the cut appears is done ahead, while the
// user looks at the whole brain: compiling the stain and tissue shaders, and building the tissue
// blocks (each takes ~50–100 ms of JS). Zooming in then never stalls on them.
const warmQueue = [];
let warming = false;
function prewarm(key) { if (key && !micro.cache.has(key) && !warmQueue.includes(key)) warmQueue.push(key); runWarm(); }
function runWarm() {
  if (warming) return;
  warming = true;
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 1200 }) : (f) => setTimeout(f, 150);
  const step = () => {
    // never swap blocks under the user's eyes: only while no block is in use
    if (micro.profileKey || flying) { setTimeout(() => idle(step), 400); return; }
    const k = warmQueue.shift();
    if (!k) { warming = false; return; }
    if (!micro.cache.has(k)) {
      micro.build(k);
      if (!warmed.micro) { warmed.micro = true; compileScene(micro.scene, micro.camera); }
      micro.scene.remove(micro.group); micro.profileKey = null;
    }
    idle(step);
  };
  idle(step);
}
const warmed = { micro: false };
function compileScene(scene, cam) {
  try { renderer.compileAsync(scene, cam).catch(() => {}); } catch { /* compile on first use */ }
}
function warmUp() {
  // stain shader: compile it with the face briefly flagged visible (compileAsync collects synchronously)
  const v = section.mesh.visible;
  section.mesh.visible = true;
  compileScene(brain.scene, brain.camera);
  section.mesh.visible = v;
  // only the block the tour and most zooms reach; the others are built ahead as the zoom approaches
  // them (the prediction in tick), so opening the page does not build blocks nobody may visit
  prewarm('motor');
  brain.buildPickIndexIdle((f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 50)));
}
