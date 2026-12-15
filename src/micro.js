// Micro scale (units: micrometres). A tissue block of the region being explored, with
// realistic lamination, a Golgi-like sparse sample of fully reconstructed neurons, a
// Nissl-like cloud of all cell bodies, and one focal neuron rendered in 3D with spines.
import * as THREE from 'three';
import { Rng, grow, LineBuffer, makeNeuriteMaterial, buildTubes, pyramidSomaGeometry } from './morph.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0), DOWN = new V3(0, -1, 0);
const MAX_BLOCKS = 3;    // tissue blocks kept built (see MicroScene.evict)

export const CELL_TYPES = {
  pyr23: { pt: 'Neurônio piramidal (camadas II/III)', color: [0.25, 0.9, 0.8], desc: 'Excitatório (glutamato). Forma conexões córtico-corticais entre áreas vizinhas e, pelo corpo caloso, com o outro hemisfério.' },
  pyr5: { pt: 'Neurônio piramidal de camada V', color: [0.85, 0.4, 1.0], desc: 'Grandes piramidais com tufo apical espesso que alcança a camada I. Principal saída do córtex para estriado, tronco encefálico e medula.' },
  betz: { pt: 'Célula de Betz', color: [1.0, 0.4, 0.6], desc: 'Os maiores neurônios do córtex (soma de até ~100 µm), exclusivos do córtex motor. Seus axônios descem pelo trato corticoespinhal até a medula.' },
  pyr6: { pt: 'Neurônio piramidal de camada VI (corticotalâmico)', color: [0.55, 0.95, 0.35], desc: 'Envia retroalimentação ao tálamo, modulando a entrada sensorial que chega ao córtex.' },
  stellate: { pt: 'Célula estrelada espinhosa', color: [0.3, 0.6, 1.0], desc: 'Neurônio excitatório da camada IV: recebe a entrada do tálamo e a redistribui para as camadas II/III.' },
  basket: { pt: 'Célula em cesto (parvalbumina+)', color: [1.0, 0.55, 0.15], desc: 'Interneurônio inibitório (GABA) de disparo rápido. Envolve os somas dos piramidais em "cestos" de sinapses e sincroniza as oscilações gama.' },
  chandelier: { pt: 'Célula candelabro', color: [1.0, 0.3, 0.35], desc: 'Interneurônio GABAérgico cujos terminais axonais formam "velas" verticais sobre o segmento inicial do axônio dos piramidais.' },
  martinotti: { pt: 'Célula de Martinotti (somatostatina+)', color: [1.0, 0.88, 0.25], desc: 'Interneurônio inibitório cujo axônio sobe até a camada I para controlar os tufos dendríticos apicais.' },
  ngf: { pt: 'Célula neurogliaforme', color: [0.72, 0.52, 1.0], desc: 'Interneurônio pequeno com axônio extremamente denso; libera GABA por transmissão de volume (inibição lenta).' },
  purkinje: { pt: 'Célula de Purkinje', color: [1.0, 0.55, 0.3], desc: 'Única saída do córtex cerebelar (inibitória). Árvore dendrítica plana em leque que recebe ~150–200 mil sinapses de fibras paralelas e uma única fibra trepadeira.' },
  granule_cb: { pt: 'Célula granular cerebelar', color: [0.35, 0.8, 1.0], desc: 'O neurônio mais numeroso do cérebro (~69 bilhões). Seu axônio sobe à camada molecular e se bifurca em T, formando as fibras paralelas.' },
  golgi_cb: { pt: 'Célula de Golgi (cerebelo)', color: [0.6, 1.0, 0.4], desc: 'Interneurônio inibitório da camada granular que regula o ganho da entrada das fibras musgosas.' },
  stellate_cb: { pt: 'Célula estrelada / em cesto cerebelar', color: [1.0, 0.85, 0.3], desc: 'Interneurônios inibitórios da camada molecular que inibem os dendritos e o soma das células de Purkinje.' },
  ca1: { pt: 'Célula piramidal de CA1', color: [0.3, 0.95, 0.7], desc: 'Neurônio de saída do hipocampo, que abriga as "células de lugar". Recebe as colaterais de Schaffer (de CA3) no estrato radiado.' },
  msn: { pt: 'Neurônio espinhoso médio', color: [0.95, 0.4, 0.8], desc: '~95% dos neurônios do estriado (GABAérgicos), densamente cobertos de espinhos que recebem entradas corticais glutamatérgicas e dopaminérgicas.' },
  cholinergic: { pt: 'Interneurônio colinérgico gigante', color: [0.4, 1.0, 0.6], desc: 'Grandes interneurônios tonicamente ativos que liberam acetilcolina no estriado.' },
  relay: { pt: 'Neurônio de relé talâmico', color: [0.4, 0.85, 1.0], desc: 'Excitatório; transmite a informação sensorial ao córtex, disparando em modo tônico (vigília) ou em salvas (sono).' },
  multipolar: { pt: 'Neurônio de projeção multipolar', color: [0.95, 0.7, 0.35], desc: 'Neurônio de projeção típico de núcleos subcorticais e do tronco encefálico.' },
  interneuron: { pt: 'Interneurônio local (GABA)', color: [1.0, 0.45, 0.3], desc: 'Neurônio inibitório de circuito local.' },
  astro: { pt: 'Astrócito', color: [0.55, 0.75, 1.0], glia: true, desc: 'Célula glial em forma de estrela: regula íons e neurotransmissores, nutre os neurônios, forma a barreira hematoencefálica e participa da sinapse tripartite.' },
  oligo: { pt: 'Oligodendrócito', color: [0.85, 0.85, 0.95], glia: true, desc: 'Célula glial que produz a bainha de mielina em torno de até ~50 axônios, permitindo a condução saltatória.' },
};

// ---------------------------------------------------------------- morphology generators
function soma(p, r, shape = 'round') { return { pos: p.clone(), r, shape }; }

function dendrites(rng, br, p, n, len, o = {}) {
  for (let i = 0; i < n; i++) {
    const dir = o.dirFn ? o.dirFn(i) : rng.unit();
    const r0 = o.r0 ?? 1.2;
    grow(rng, br, p.clone().addScaledVector(dir, o.somaR ?? 5), dir, rng.range(len[0], len[1]), {
      step: o.step ?? 5, jitter: o.jitter ?? 0.22, branchP: o.branchP ?? 0.07, maxDepth: o.maxDepth ?? 3, spread: 0.8,
      r0, taper: 0.4, yMax: o.yMax, yMin: o.yMin, planar: o.planar, bias: o.bias, biasW: o.biasW, biasAll: o.biasAll,
      childOpts: { step: o.step ?? 5, jitter: o.jitter ?? 0.25, branchP: (o.branchP ?? 0.07) * 0.8, maxDepth: o.maxDepth ?? 3, spread: 0.8, fixedLen: o.childLen || [25, 90], taper: 0.4, yMax: o.yMax, yMin: o.yMin, planar: o.planar, bias: o.bias, biasW: o.biasW, biasAll: o.biasAll },
    }, 0, 0, r0);
  }
}

function axonTree(rng, br, p, dir, len, o = {}) {
  return grow(rng, br, p, dir, len, {
    kind: 'axon', step: o.step ?? 10, jitter: o.jitter ?? 0.08, bias: o.bias, biasW: o.biasW ?? 0.15,
    branchP: o.branchP ?? 0.03, maxDepth: o.maxDepth ?? 2, spread: o.spread ?? 1.4, r0: 0.5, taper: 0.8,
    yMin: o.yMin, yMax: o.yMax, planar: o.planar,
    childOpts: { kind: 'axon', step: 8, jitter: o.childJitter ?? 0.2, branchP: o.childBranchP ?? 0.05, maxDepth: o.maxDepth ?? 2, spread: 1, fixedLen: o.childLen || [60, 250], r0: 0.3, taper: 0.8, yMin: o.yMin, yMax: o.yMax, planar: o.planar },
  }, 0, 0, 0.5);
}

function pyramidal(rng, p, ctx, o) {
  const br = [];
  const apTop = o.apicalTop ?? -rng.range(15, 70);
  const apLen = Math.max(20, apTop - p.y);
  const r0 = o.apR0 ?? 2.4;
  const apEnd = grow(rng, br, p.clone().add(new V3(0, o.somaR, 0)), UP.clone().addScaledVector(rng.unit(), 0.08), apLen, {
    step: 8, jitter: 0.05, bias: UP, biasW: 0.3, branchP: o.obliqueP ?? 0.05, maxDepth: 1, spread: 1.7, r0, taper: 0.3, yMax: -3,
    childOpts: { step: 6, jitter: 0.25, branchP: 0.05, maxDepth: 2, spread: 0.9, fixedLen: [40, 120], taper: 0.5, yMax: -3 },
  }, 0, 0, r0);
  const tuftN = o.tuft ?? rng.int(3, 6);
  for (let i = 0; i < tuftN; i++) {
    grow(rng, br, apEnd, rng.horiz(rng.range(-0.1, 0.5)), rng.range(o.tuftLen?.[0] ?? 90, o.tuftLen?.[1] ?? 200), {
      step: 6, jitter: 0.25, branchP: 0.06, maxDepth: 2, spread: 0.8, r0: r0 * 0.35, taper: 0.4, yMax: -3,
    }, 0, apLen, r0 * 0.35);
  }
  dendrites(rng, br, p, o.basalN ?? rng.int(4, 7), o.basalLen ?? [120, 220], {
    somaR: o.somaR * 0.8, r0: r0 * 0.5, dirFn: () => rng.horiz(rng.range(-0.9, 0.1)), yMax: -3,
  });
  axonTree(rng, br, p.clone().add(new V3(0, -o.somaR, 0)), DOWN, o.axonLen ?? rng.range(500, 1200), {
    bias: DOWN, yMin: ctx.yMin, branchP: 0.03, childLen: [80, 300],
  });
  return { branches: br, soma: soma(p, o.somaR, 'pyr') };
}

const GEN = {
  pyr23: (rng, p, ctx) => pyramidal(rng, p, ctx, { somaR: rng.range(6, 9), apR0: 2, basalLen: [100, 180], axonLen: rng.range(400, 900) }),
  pyr5: (rng, p, ctx) => pyramidal(rng, p, ctx, { somaR: rng.range(10, 14), apR0: 3.2, tuft: rng.int(4, 7), tuftLen: [120, 260], basalN: rng.int(5, 8), basalLen: [160, 260], axonLen: rng.range(900, 1500) }),
  betz: (rng, p, ctx) => pyramidal(rng, p, ctx, { somaR: rng.range(25, 35), apR0: 5, tuft: rng.int(5, 8), tuftLen: [150, 300], basalN: rng.int(8, 11), basalLen: [250, 400], obliqueP: 0.07, axonLen: 1600 }),
  pyr6: (rng, p, ctx) => pyramidal(rng, p, ctx, { somaR: rng.range(7, 10), apR0: 2, apicalTop: ctx.layerTop('IV') - rng.range(0, 200), tuft: 2, tuftLen: [50, 100], basalLen: [100, 170], axonLen: rng.range(500, 900) }),
  stellate: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(5, 8), [70, 140], { somaR: 6, r0: 1, yMax: -3 });
    axonTree(rng, br, p, UP, rng.range(200, 500), { bias: UP, yMax: -5, branchP: 0.05, childLen: [60, 200] });
    return { branches: br, soma: soma(p, 6) };
  },
  basket: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(4, 6), [100, 190], { somaR: 7, r0: 1.2, yMax: -3, branchP: 0.04 });
    for (let i = 0; i < 3; i++) axonTree(rng, br, p, rng.horiz(rng.range(-0.3, 0.3)), rng.range(250, 400), { jitter: 0.25, branchP: 0.12, maxDepth: 3, childLen: [50, 160], childBranchP: 0.08, yMax: -3, yMin: ctx.yMin });
    return { branches: br, soma: soma(p, 7) };
  },
  chandelier: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, 4, [80, 160], { somaR: 6, r0: 1, yMax: -3, dirFn: (i) => (i % 2 ? UP : DOWN).clone().addScaledVector(rng.unit(), 0.5).normalize() });
    const ax = [];
    axonTree(rng, ax, p, rng.horiz(0), 200, { jitter: 0.3, branchP: 0.1, maxDepth: 3, childLen: [40, 120], yMax: -3 });
    for (const b of ax) {
      br.push(b);
      for (let i = 4; i < b.pts.length; i += 3) {
        if (rng.next() < 0.55) {
          const q = b.pts[i];
          br.push({ pts: [q.clone().add(new V3(0, 12, 0)), q.clone().add(new V3(0, -18, 0))], dists: [b.dists[i], b.dists[i] + 30], radii: [0.4, 0.4], kind: 'axon', depth: 3 });
        }
      }
    }
    return { branches: br, soma: soma(p, 6) };
  },
  martinotti: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(3, 5), [60, 120], { somaR: 6, r0: 1, yMax: -3 });
    const top = axonTree(rng, br, p, UP, -40 - p.y, { bias: UP, biasW: 0.4, jitter: 0.05, branchP: 0.01, yMax: -10 });
    for (let i = 0; i < 4; i++) axonTree(rng, br, top, rng.horiz(0), rng.range(150, 300), { jitter: 0.2, branchP: 0.08, yMax: -5, yMin: ctx.layerBot('I') - 40 });
    return { branches: br, soma: soma(p, 6, 'fusiform') };
  },
  ngf: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(7, 10), [30, 60], { somaR: 4, r0: 0.8, yMax: -3, branchP: 0.03 });
    for (let i = 0; i < 10; i++) axonTree(rng, br, p, rng.unit(), rng.range(60, 140), { jitter: 0.45, branchP: 0.1, maxDepth: 2, childLen: [20, 60], childJitter: 0.45, yMax: -3 });
    return { branches: br, soma: soma(p, 4.5) };
  },
  purkinje: (rng, p, ctx) => {
    const br = [], plane = new V3(0, 0, 1);
    const top = ctx.layerTop('MOL');
    const nPrim = rng.int(1, 2);
    for (let i = 0; i < nPrim; i++) {
      grow(rng, br, p.clone().add(new V3(0, 12, 0)), UP.clone().add(new V3(rng.range(-0.4, 0.4), 0, 0)), top - p.y - 10, {
        step: 4, jitter: 0.25, bias: UP, biasW: 0.18, biasAll: true, branchP: 0.18, maxDepth: 5, spread: 1.4, planar: plane, r0: 3.5, taper: 0.5, yMax: top - 4,
        childOpts: { step: 4, jitter: 0.3, bias: UP, biasW: 0.12, biasAll: true, branchP: 0.1, maxDepth: 5, spread: 1.3, fixedLen: [30, 90], planar: plane, taper: 0.45, yMax: top - 4 },
      }, 0, 0, 3.5);
    }
    axonTree(rng, br, p.clone().add(new V3(0, -12, 0)), DOWN, rng.range(500, 800), { bias: DOWN, yMin: ctx.yMin, branchP: 0.01 });
    return { branches: br, soma: soma(p, 12, 'round') };
  },
  granule_cb: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, 4, [10, 25], { somaR: 2.5, r0: 0.5, step: 3, branchP: 0.0 });
    const yPF = rng.range(ctx.layerBot('MOL') + 10, ctx.layerTop('MOL') - 10);
    const ascend = axonTree(rng, br, p, UP, yPF - p.y, { bias: UP, biasW: 0.5, jitter: 0.03, branchP: 0, step: 10 });
    for (const s of [1, -1]) {
      grow(rng, br, ascend, new V3(0, 0, s), rng.range(250, 450), { kind: 'axon', step: 15, jitter: 0.01, branchP: 0, r0: 0.15, taper: 1 }, 0, yPF - p.y, 0.15);
    }
    return { branches: br, soma: soma(p, 3) };
  },
  golgi_cb: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, 3, [200, 330], { somaR: 8, r0: 1.5, dirFn: () => UP.clone().addScaledVector(rng.unit(), 0.4).normalize(), bias: UP, biasW: 0.1, yMax: ctx.layerTop('MOL') - 5 });
    dendrites(rng, br, p, 3, [60, 110], { somaR: 8, r0: 1.2, yMin: ctx.layerBot('GR'), yMax: ctx.layerTop('GR') });
    for (let i = 0; i < 6; i++) axonTree(rng, br, p, rng.unit(), rng.range(120, 220), { jitter: 0.35, branchP: 0.12, maxDepth: 3, childLen: [30, 90], yMin: ctx.layerBot('GR'), yMax: ctx.layerTop('GR') });
    return { branches: br, soma: soma(p, 8) };
  },
  stellate_cb: (rng, p, ctx) => {
    const br = [], plane = new V3(0, 0, 1);
    dendrites(rng, br, p, 5, [40, 90], { somaR: 4, r0: 0.8, yMax: ctx.layerTop('MOL') - 3, yMin: ctx.layerBot('MOL') });
    for (let i = 0; i < 3; i++) axonTree(rng, br, p, new V3(rng.next() < 0.5 ? 1 : -1, rng.range(-0.4, 0.4), 0).normalize(), rng.range(150, 260), { planar: plane, jitter: 0.2, branchP: 0.08, yMax: ctx.layerTop('MOL') - 3, yMin: ctx.layerBot('PK') });
    return { branches: br, soma: soma(p, 4.5) };
  },
  ca1: (rng, p, ctx) => {
    const r = pyramidal(rng, p, ctx, { somaR: rng.range(8, 11), apR0: 2.6, apicalTop: ctx.layerTop('SLM') - rng.range(10, 60), tuft: rng.int(4, 6), tuftLen: [80, 160], basalLen: [120, 200], obliqueP: 0.08, axonLen: 0 });
    r.branches = r.branches.filter(b => b.kind !== 'axon');
    const bend = axonTree(rng, r.branches, p, DOWN, p.y - ctx.layerTop('ALV') + 20, { bias: DOWN, branchP: 0.02 });
    axonTree(rng, r.branches, bend, new V3(rng.next() < 0.5 ? 1 : -1, 0, 0), 500, { jitter: 0.03, branchP: 0 });
    return r;
  },
  msn: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(5, 7), [160, 240], { somaR: 6.5, r0: 1.4, branchP: 0.05, maxDepth: 2, yMax: -3, yMin: ctx.yMin });
    axonTree(rng, br, p, rng.unit(), rng.range(300, 600), { jitter: 0.15, branchP: 0.05, childLen: [60, 200], yMax: -3, yMin: ctx.yMin });
    return { branches: br, soma: soma(p, 6.5) };
  },
  cholinergic: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, 4, [300, 450], { somaR: 16, r0: 2, branchP: 0.025, maxDepth: 2, yMax: -3, yMin: ctx.yMin });
    for (let i = 0; i < 4; i++) axonTree(rng, br, p, rng.unit(), rng.range(300, 500), { jitter: 0.25, branchP: 0.1, maxDepth: 3, yMax: -3, yMin: ctx.yMin });
    return { branches: br, soma: soma(p, 16) };
  },
  relay: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(6, 9), [90, 150], { somaR: 10, r0: 1.8, branchP: 0.14, maxDepth: 4, childLen: [20, 60], yMax: -3, yMin: ctx.yMin });
    axonTree(rng, br, p, UP.clone().addScaledVector(rng.unit(), 0.3), 900, { bias: UP, branchP: 0.005, yMax: -2 });
    return { branches: br, soma: soma(p, 10) };
  },
  multipolar: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(4, 6), [220, 380], { somaR: 11, r0: 2, branchP: 0.03, maxDepth: 2, yMax: -3, yMin: ctx.yMin });
    axonTree(rng, br, p, rng.unit(), 900, { branchP: 0.01, yMax: -3 });
    return { branches: br, soma: soma(p, 11, 'fusiform') };
  },
  interneuron: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(3, 5), [80, 150], { somaR: 6, r0: 1, yMax: -3, yMin: ctx.yMin });
    for (let i = 0; i < 3; i++) axonTree(rng, br, p, rng.unit(), rng.range(150, 260), { jitter: 0.3, branchP: 0.1, maxDepth: 3, childLen: [30, 100], yMax: -3, yMin: ctx.yMin });
    return { branches: br, soma: soma(p, 6) };
  },
  astro: (rng, p, ctx) => {
    const br = [];
    for (let i = 0; i < 18; i++) {
      grow(rng, br, p, rng.unit(), rng.range(20, 45), { step: 3, jitter: 0.5, branchP: 0.25, maxDepth: 2, spread: 1, fixedLen: [6, 15], r0: 0.5, taper: 0.3, yMax: -1 }, 0, 0, 0.5);
    }
    return { branches: br, soma: soma(p, 4) };
  },
  oligo: (rng, p, ctx) => {
    const br = [];
    for (let i = 0; i < 5; i++) grow(rng, br, p, rng.unit(), rng.range(15, 35), { step: 3, jitter: 0.3, branchP: 0.1, maxDepth: 1, r0: 0.4 }, 0, 0, 0.4);
    return { branches: br, soma: soma(p, 4) };
  },
};

// ---------------------------------------------------------------- tissue profiles
export const PROFILES = {
  association: {
    name: 'Neocórtex associativo — isocórtex de 6 camadas', W: 1400, D: 400,
    note: 'Espessura ~2,5 mm. Densidade real: ~40–50 mil neurônios por mm³ e ~1 bilhão de sinapses por mm³.',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 220, dots: 0.06, cells: [['ngf', 4], ['astro', 5]], desc: 'Quase sem neurônios: tufos apicais dos piramidais, axônios horizontais e células neurogliaformes.' },
      { id: 'II', name: 'II · Granular externa', t: 180, dots: 1.0, cells: [['pyr23', 10], ['basket', 2]], desc: 'Pequenos piramidais densamente agrupados.' },
      { id: 'III', name: 'III · Piramidal externa', t: 750, dots: 0.75, cells: [['pyr23', 26], ['basket', 5], ['chandelier', 2], ['astro', 6]], desc: 'Piramidais de tamanho crescente com a profundidade; conexões córtico-corticais.' },
      { id: 'IV', name: 'IV · Granular interna', t: 220, dots: 1.15, cells: [['stellate', 10], ['basket', 2]], desc: 'Células estreladas espinhosas: principal alvo das aferências talâmicas.' },
      { id: 'V', name: 'V · Piramidal interna', t: 450, dots: 0.5, cells: [['pyr5', 10], ['martinotti', 3], ['astro', 3]], desc: 'Grandes piramidais de projeção subcortical.' },
      { id: 'VI', name: 'VI · Multiforme', t: 680, dots: 0.7, cells: [['pyr6', 14], ['martinotti', 3], ['astro', 4]], desc: 'Neurônios corticotalâmicos de formas variadas.' },
      { id: 'WM', name: 'Substância branca', t: 300, dots: 0.12, white: true, cells: [['oligo', 8]], desc: 'Axônios mielinizados entrando e saindo do córtex.' },
    ],
    focal: { type: 'pyr5', layer: 'V' },
  },
  motor: {
    name: 'Córtex motor primário — agranular', W: 1400, D: 400,
    note: 'O córtex mais espesso (~3,5–4,5 mm). Camada IV praticamente ausente; camada V com células de Betz.',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 250, dots: 0.06, cells: [['ngf', 4], ['astro', 5]], desc: 'Tufos apicais e axônios horizontais.' },
      { id: 'II', name: 'II · Granular externa', t: 150, dots: 0.8, cells: [['pyr23', 8], ['basket', 2]], desc: 'Fina e pouco definida no córtex motor.' },
      { id: 'III', name: 'III · Piramidal externa', t: 1000, dots: 0.6, cells: [['pyr23', 26], ['basket', 6], ['chandelier', 2], ['astro', 6]], desc: 'Muito espessa: piramidais médios e grandes.' },
      { id: 'IV', name: 'IV · (vestigial)', t: 40, dots: 0.5, cells: [], desc: 'Quase ausente — por isso M1 é chamado de córtex agranular.' },
      { id: 'V', name: 'V · Piramidal interna (Betz)', t: 1100, dots: 0.4, cells: [['pyr5', 10], ['betz', 3], ['martinotti', 3], ['astro', 4]], desc: 'Contém as gigantes células de Betz, origem do trato corticoespinhal.' },
      { id: 'VI', name: 'VI · Multiforme', t: 960, dots: 0.6, cells: [['pyr6', 14], ['martinotti', 3], ['astro', 4]], desc: 'Neurônios corticotalâmicos.' },
      { id: 'WM', name: 'Substância branca', t: 300, dots: 0.12, white: true, cells: [['oligo', 8]], desc: 'Fibras do trato corticoespinhal descendo para a cápsula interna.' },
    ],
    focal: { type: 'betz', layer: 'V' },
  },
  sensory: {
    name: 'Córtex sensorial primário — koniocórtex granular', W: 1400, D: 400,
    note: 'Córtex fino (~2 mm) e "granular": camada IV muito desenvolvida para receber o tálamo.',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 150, dots: 0.06, cells: [['ngf', 3], ['astro', 4]], desc: 'Tufos apicais e axônios horizontais.' },
      { id: 'II', name: 'II · Granular externa', t: 200, dots: 1.1, cells: [['pyr23', 10], ['basket', 2]], desc: 'Piramidais pequenos.' },
      { id: 'III', name: 'III · Piramidal externa', t: 450, dots: 0.9, cells: [['pyr23', 18], ['basket', 4], ['chandelier', 1], ['astro', 4]], desc: 'Conexões entre colunas vizinhas.' },
      { id: 'IV', name: 'IV · Granular interna', t: 350, dots: 1.6, cells: [['stellate', 18], ['basket', 3]], desc: 'Espessa e densa: recebe a entrada talâmica (núcleos VPL/VPM ou geniculado medial).' },
      { id: 'V', name: 'V · Piramidal interna', t: 350, dots: 0.5, cells: [['pyr5', 8], ['martinotti', 2], ['astro', 3]], desc: 'Piramidais de projeção.' },
      { id: 'VI', name: 'VI · Multiforme', t: 500, dots: 0.75, cells: [['pyr6', 12], ['martinotti', 2], ['astro', 3]], desc: 'Retroalimentação ao tálamo.' },
      { id: 'WM', name: 'Substância branca', t: 300, dots: 0.12, white: true, cells: [['oligo', 8]], desc: 'Radiações talâmicas.' },
    ],
    focal: { type: 'pyr5', layer: 'V' },
  },
  v1: {
    name: 'Córtex visual primário (V1) — área estriada', W: 1400, D: 400,
    note: 'Córtex fino (~1,8 mm) com a maior densidade neuronal do cérebro; a estria de Gennari (feixe de fibras mielinizadas na camada IVB) dá nome à "área estriada".',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 120, dots: 0.06, cells: [['ngf', 3], ['astro', 3]], desc: 'Tufos apicais e axônios horizontais.' },
      { id: 'II', name: 'II/III · Supragranular', t: 550, dots: 1.2, cells: [['pyr23', 22], ['basket', 4], ['chandelier', 1], ['astro', 4]], desc: 'Blobs de citocromo-oxidase (cor) e interblobs (forma).' },
      { id: 'IV', name: 'IVA', t: 80, dots: 1.6, cells: [['stellate', 3]], desc: 'Sub-camada fina granular.' },
      { id: 'IVB', name: 'IVB · Estria de Gennari', t: 160, dots: 0.5, gennari: true, cells: [['stellate', 3], ['basket', 2]], desc: 'Banda de axônios mielinizados visível a olho nu; via de movimento (para MT).' },
      { id: 'IVC', name: 'IVCα/β · Granular', t: 310, dots: 2.1, cells: [['stellate', 18], ['basket', 3]], desc: 'Recebe o núcleo geniculado lateral: magnocelular em IVCα, parvocelular em IVCβ.' },
      { id: 'V', name: 'V · Piramidal interna', t: 250, dots: 0.6, cells: [['pyr5', 7], ['martinotti', 2]], desc: 'Projeções ao colículo superior e pulvinar.' },
      { id: 'VI', name: 'VI · Multiforme', t: 330, dots: 0.9, cells: [['pyr6', 10], ['martinotti', 2], ['astro', 3]], desc: 'Retroalimentação ao geniculado lateral.' },
      { id: 'WM', name: 'Substância branca (radiação óptica)', t: 300, dots: 0.12, white: true, cells: [['oligo', 8]], desc: 'Radiação óptica vinda do geniculado lateral.' },
    ],
    focal: { type: 'pyr5', layer: 'V' },
  },
  hippocampus: {
    name: 'Hipocampo — região CA1 (arquicórtex)', W: 1400, D: 400,
    note: 'Córtex de 3 camadas principais. Os somas dos piramidais formam uma única faixa compacta (estrato piramidal).',
    layers: [
      { id: 'SLM', name: 'Estrato lacunoso-molecular', t: 220, dots: 0.08, cells: [['interneuron', 3], ['astro', 4]], desc: 'Tufos apicais recebem a via perforante do córtex entorrinal.' },
      { id: 'SR', name: 'Estrato radiado', t: 380, dots: 0.1, cells: [['interneuron', 4], ['astro', 5]], desc: 'Dendritos apicais recebem as colaterais de Schaffer vindas de CA3.' },
      { id: 'SP', name: 'Estrato piramidal', t: 70, dots: 5.0, dotSize: 13, cells: [['ca1', 34], ['basket', 4]], desc: 'Faixa compacta dos somas piramidais.' },
      { id: 'SO', name: 'Estrato oriens', t: 220, dots: 0.12, cells: [['interneuron', 4], ['martinotti', 2]], desc: 'Dendritos basais e interneurônios O-LM.' },
      { id: 'ALV', name: 'Álveo', t: 120, dots: 0.08, white: true, cells: [['oligo', 4]], desc: 'Axônios de saída para o fórnix.' },
    ],
    focal: { type: 'ca1', layer: 'SP' },
  },
  cerebellum: {
    name: 'Córtex cerebelar — uma folha (folium)', W: 1400, D: 300,
    note: 'Arquitetura cristalina repetida em todo o cerebelo: a árvore plana das células de Purkinje é cruzada em ângulo reto pelas fibras paralelas.',
    layers: [
      { id: 'MOL', name: 'Camada molecular', t: 330, dots: 0.12, cells: [['stellate_cb', 10], ['astro', 3]], desc: 'Dendritos de Purkinje + fibras paralelas (perpendiculares ao leque dendrítico).' },
      { id: 'PK', name: 'Camada de Purkinje', t: 45, dots: 0.6, dotSize: 22, cells: [['purkinje', 14]], regular: true, desc: 'Monocamada de grandes somas de Purkinje e glia de Bergmann.' },
      { id: 'GR', name: 'Camada granular', t: 420, dots: 4.0, dotSize: 5, cells: [['granule_cb', 120], ['golgi_cb', 4]], desc: 'Bilhões de minúsculas células granulares e glomérulos com as fibras musgosas.' },
      { id: 'WM', name: 'Substância branca', t: 250, dots: 0.12, white: true, cells: [['oligo', 6]], desc: 'Fibras musgosas, trepadeiras e axônios de Purkinje.' },
    ],
    focal: { type: 'purkinje', layer: 'PK' },
  },
  striatum: {
    name: 'Estriado — matriz e estriossomas', W: 1400, D: 400,
    note: 'Sem camadas. ~95% neurônios espinhosos médios (GABA), divididos em vias direta (D1) e indireta (D2).',
    layers: [{ id: 'N', name: 'Neurópilo estriatal', t: 1300, dots: 0.9, cells: [['msn', 40], ['cholinergic', 2], ['interneuron', 3], ['astro', 8]], desc: 'Feixes de fibras cortico-estriatais atravessam o tecido (aparência "estriada").' }],
    focal: { type: 'msn', layer: 'N' }, fibers: 40,
  },
  thalamus: {
    name: 'Tálamo — núcleo de relé', W: 1400, D: 400,
    note: 'Neurônios de relé excitatórios e interneurônios locais formam glomérulos sinápticos com as aferências sensoriais.',
    layers: [{ id: 'N', name: 'Núcleo talâmico', t: 1300, dots: 0.8, cells: [['relay', 30], ['interneuron', 6], ['astro', 8]], desc: 'Relé sensorial e motor para o córtex.' }],
    focal: { type: 'relay', layer: 'N' }, fibers: 20,
  },
  nucleus: {
    name: 'Núcleo subcortical', W: 1400, D: 400,
    note: 'Neurônios de projeção multipolares imersos em um neurópilo denso de axônios e glia.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.5, cells: [['multipolar', 20], ['interneuron', 8], ['astro', 8]], desc: 'Neurônios e fibras de passagem.' }],
    focal: { type: 'multipolar', layer: 'N' }, fibers: 40,
  },
  whitematter: {
    name: 'Substância branca — feixes de axônios mielinizados', W: 1400, D: 400,
    note: 'Aqui não há corpos de neurônios nem sinapses: apenas axônios, oligodendrócitos e astrócitos. Para chegar à sinapse, mergulhe na substância cinzenta (córtex ou núcleos).',
    layers: [{ id: 'WM', name: 'Trato de substância branca', t: 1200, dots: 0.35, white: true, cells: [['oligo', 30], ['astro', 8]], desc: 'Fileiras de oligodendrócitos entre os axônios.' }],
    focal: null, fibers: 260,
  },
};

// ---------------------------------------------------------------- scene
export class MicroScene {
  constructor() {
    this.unit = 1e-6;
    // Drawn over the stained section of the brain scene, in the same place (no own background).
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1e6);
    this.scene.add(this.camera);
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x302020, 1.4));
    const head = new THREE.DirectionalLight(0xffffff, 1.6);
    head.position.set(0.3, 0.5, 1);
    this.camera.add(head);
    this.lineMat = makeNeuriteMaterial();
    this.fade = -1;
    this.diveIndex = -1;
    this.group = null;
    this.labels = [];
    this.cache = new Map();
    this.profileKey = null;
  }

  build(key, seed = 7) {
    if (this.profileKey === key && this.group) return;
    if (this.group) this.scene.remove(this.group);
    this.profileKey = key;
    this.fade = -1;
    if (this.cache.has(key)) {
      const hit = this.cache.get(key);
      this.cache.delete(key); this.cache.set(key, hit);   // most recently used last
      Object.assign(this, hit); this.scene.add(this.group); return;
    }
    const P = PROFILES[key];
    const rng = new Rng(seed * 131 + key.length * 977);
    const group = new THREE.Group();
    const { W, D } = P;
    // layer geometry: y = 0 at the pial surface, negative downwards
    let y = 0;
    const layers = P.layers.map(l => { const o = { ...l, top: y, bot: y - l.t }; y -= l.t; return o; });
    const T = -y;
    const byId = Object.fromEntries(layers.map(l => [l.id, l]));
    const ctx = {
      yMin: -T - 150,
      layerTop: (id) => (byId[id] ? byId[id].top : 0),
      layerBot: (id) => (byId[id] ? byId[id].bot : -T),
    };

    const lines = new LineBuffer();
    const somaByShape = { pyr: [], round: [], fusiform: [] };
    const cellsMeta = [];

    const place = (type, p, s) => {
      const cell = GEN[type](new Rng(s), p, ctx);
      const def = CELL_TYPES[type];
      const jitterC = def.color.map(c => Math.min(1, Math.max(0, c + rng.range(-0.08, 0.08))));
      cell.color = jitterC;
      cell.axonColor = jitterC.map(c => c * 0.45);
      const rate = def.glia ? 0 : rng.range(0.08, 0.45);
      lines.addCell(cell, rng.next(), rate);
      somaByShape[cell.soma.shape].push({ pos: cell.soma.pos, r: cell.soma.r, color: jitterC, type });
      return cell;
    };

    // population (counts in the profiles are per 1 mm of width)
    for (const l of layers) {
      for (const [type, n0] of l.cells) {
        const n = Math.round(n0 * W / 1000);
        for (let i = 0; i < n; i++) {
          const x = l.regular ? -W * 0.46 + (i + 0.5) * (W * 0.92 / n) + rng.range(-8, 8) : rng.range(-W * 0.46, W * 0.46);
          const yy = l.regular ? (l.top + l.bot) / 2 : rng.range(l.bot + Math.min(15, l.t * 0.25), l.top - Math.min(15, l.t * 0.25));
          const z = rng.range(-D * 0.4, D * 0.4);
          place(type, new V3(x, yy, z), rng.int(1, 1e9));
        }
      }
    }

    // (every cell body is already in the Nissl-stained section drawn by the brain scene)

    // myelinated fibres: white matter, Gennari stripe, fascicles in nuclei
    const fibreColor = [0.55, 0.6, 0.75];
    for (const l of layers) {
      if (!(l.white || l.gennari)) continue;
      const n = l.gennari ? 60 : Math.round((P.fibers ?? 70) * (l.t / 300));
      for (let i = 0; i < n; i++) {
        const pts = [];
        let p = new V3(-W / 2 - 50, rng.range(l.bot + 5, l.top - 5), rng.range(-D / 2, D / 2));
        const d = new V3(1, rng.range(-0.08, 0.08), rng.range(-0.15, 0.15)).normalize();
        while (p.x < W / 2 + 50) { pts.push(p.clone()); p.addScaledVector(d, 20); d.y += rng.range(-0.02, 0.02); d.normalize(); }
        lines.addPolyline(pts, fibreColor.map(c => c * rng.range(0.4, 0.8)), rng.next(), rng.range(0.1, 0.4));
      }
    }
    if (layers.length === 1 && P.fibers && !layers[0].white) {
      for (let i = 0; i < P.fibers; i++) {
        const pts = [];
        const p = new V3(rng.range(-W / 2, W / 2), 0, rng.range(-D / 2, D / 2));
        const d = new V3(rng.range(-0.3, 0.3), -1, rng.range(-0.3, 0.3)).normalize();
        while (p.y > -T) { pts.push(p.clone()); p.addScaledVector(d, 25); }
        lines.addPolyline(pts, fibreColor.map(c => c * 0.4), rng.next(), rng.range(0.1, 0.3));
      }
    }
    // penetrating blood vessels (arterioles/venules) with capillary branches
    for (let i = 0; i < 5; i++) {
      const vb = [];
      grow(rng, vb, new V3(rng.range(-W * 0.45, W * 0.45), 0, rng.range(-D * 0.4, D * 0.4)), DOWN, T * rng.range(0.6, 1), {
        step: 15, jitter: 0.06, bias: DOWN, biasW: 0.2, branchP: 0.06, maxDepth: 2, spread: 1.5,
        childOpts: { step: 10, jitter: 0.3, branchP: 0.1, maxDepth: 3, spread: 1.2, fixedLen: [40, 140] },
      });
      for (const b of vb) lines.addPolyline(b.pts, [0.55, 0.08, 0.1], 0, 0);
    }

    // focal neuron: full 3D tubes + dendritic spines + presynaptic boutons
    let focal = null;
    if (P.focal) {
      const fl = byId[P.focal.layer];
      const fy = P.focal.type === 'purkinje' ? (fl.top + fl.bot) / 2 : (fl.top + fl.bot) / 2 + Math.min(40, fl.t * 0.2);
      const fp = new V3(0, fy, 0);
      const cell = GEN[P.focal.type](new Rng(seed * 7919 + 3), fp, ctx);
      const fcol = [1.0, 0.86, 0.55];
      cell.color = fcol; cell.axonColor = [0.9, 0.6, 0.3];
      lines.addCell(cell, 0.1, 0.25);
      focal = this.buildFocal(cell, P.focal.type, rng);
      group.add(focal.group);
    }

    const neurites = lines.build(this.lineMat);
    group.add(neurites);

    // somata
    const shapes = {
      pyr: pyramidSomaGeometry(14),
      round: new THREE.SphereGeometry(1, 14, 10),
      fusiform: new THREE.SphereGeometry(1, 14, 10).scale(0.75, 1.5, 0.75),
    };
    const somaMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.0, emissive: 0x111118 });
    somaMat.userData.golgi = true;   // tinted dark over the stained section, full colour over black (setDark)
    const somaMeshes = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3();
    for (const [shape, list] of Object.entries(somaByShape)) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(shapes[shape], somaMat, list.length);
      list.forEach((c, i) => {
        m.compose(c.pos, q, s.setScalar(c.r));
        im.setMatrixAt(i, m);
        im.setColorAt(i, new THREE.Color(...c.color));
      });
      im.userData.cells = list;
      somaMeshes.push(im);
      group.add(im);
    }

    // labels (on the section plane z = 0, at the left edge of the stained neuron sample)
    const labels = layers.map(l => ({ text: l.name, pos: new V3(-W * 0.36, (l.top + l.bot) / 2, 0), minL: -3.6, maxL: -2.45, cls: 'lbl layer' }));
    if (key !== 'whitematter' && layers.length > 1) labels.push({ text: 'Pia-máter (superfície)', pos: new V3(W * 0.36, 0, 0), minL: -3.6, maxL: -2.45, cls: 'lbl layer right' });
    if (focal) labels.push({ text: 'Neurônio em foco: ' + CELL_TYPES[P.focal.type].pt, pos: focal.somaPos.clone().add(new V3(0, focal.somaR + 8, 0)), minL: -4.9, maxL: -3.0, cls: 'lbl focal' });

    const data = { group, layers, T, W, D, P, focal, somaMeshes, labelsSpec: labels, neurites, center: new V3(0, -T / 2, 0) };
    this.cache.set(key, data);
    Object.assign(this, data);
    this.scene.add(group);
    this.evict();
  }

  // Keeps at most MAX_BLOCKS tissue blocks (each holds ~8â€“12 MB of geometry). The oldest one that
  // is not on screen goes, GPU buffers included; it is seeded, so building it again gives the same block.
  evict() {
    while (this.cache.size > MAX_BLOCKS) {
      const old = [...this.cache.keys()].find(k => k !== this.profileKey);
      if (old === undefined) return;
      const data = this.cache.get(old);
      this.cache.delete(old);
      this.scene.remove(data.group);
      disposeTree(data.group, this.lineMat);
    }
  }

  buildFocal(cell, type, rng) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffdcaa, roughness: 0.45, metalness: 0.05, emissive: 0x2a1a08 });
    const axMat = new THREE.MeshStandardMaterial({ color: 0xffb070, roughness: 0.5, emissive: 0x201005 });
    const dend = cell.branches.filter(b => b.kind !== 'axon');
    const ax = cell.branches.filter(b => b.kind === 'axon');
    g.add(new THREE.Mesh(buildTubes(dend, 12), mat));
    g.add(new THREE.Mesh(buildTubes(ax, 6), axMat));
    const somaGeo = cell.soma.shape === 'pyr' ? pyramidSomaGeometry(32) : new THREE.SphereGeometry(1, 24, 16);
    const sm = new THREE.Mesh(somaGeo, mat);
    sm.position.copy(cell.soma.pos); sm.scale.setScalar(cell.soma.r);
    g.add(sm);

    // spines: ~1 per µm of dendrite beyond the proximal shaft (density varies by cell type)
    let density = { relay: 0.25, multipolar: 0.2, purkinje: 1.6 }[type] ?? 1.0;
    const dendLen = dend.reduce((s, b) => s + (b.dists[b.dists.length - 1] - b.dists[0]), 0);
    density = Math.min(density, 12000 / Math.max(1, dendLen));
    const spines = [];
    const T = new V3(), n = new V3(), tmp = new V3();
    for (const b of dend) {
      for (let i = 0; i < b.pts.length - 1; i++) {
        if (b.dists[i] < 20) continue;
        const segLen = b.pts[i].distanceTo(b.pts[i + 1]);
        let k = segLen * density;
        while (k > 0) {
          if (rng.next() < Math.min(1, k)) {
            const t = rng.next();
            const p = b.pts[i].clone().lerp(b.pts[i + 1], t);
            const r = b.radii[i];
            T.subVectors(b.pts[i + 1], b.pts[i]).normalize();
            rng.unit(n); n.addScaledVector(T, -n.dot(T)).normalize();
            const sc = rng.range(0.7, 1.3);
            spines.push({ base: p.addScaledVector(n, r * 0.9), axis: n.clone(), scale: sc });
          }
          k -= 1;
        }
      }
    }
    // spine: neck (r 0.1 µm, 1 µm long) + head (r 0.3 µm); bouton (r 0.45 µm) across a 20 nm cleft
    const neck = new THREE.CylinderGeometry(0.09, 0.12, 1.0, 6).translate(0, 0.5, 0);
    const head = new THREE.SphereGeometry(0.3, 10, 8).translate(0, 1.2, 0);
    const spineGeo = mergeGeos([neck, head]);
    const boutonGeo = new THREE.SphereGeometry(0.45, 10, 8).translate(0, 1.97, 0);
    const spineMesh = new THREE.InstancedMesh(spineGeo, mat, spines.length);
    const boutonMesh = new THREE.InstancedMesh(boutonGeo, new THREE.MeshStandardMaterial({ color: 0x5ab8ff, roughness: 0.4, emissive: 0x061830 }), spines.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3();
    spines.forEach((sp, i) => {
      q.setFromUnitVectors(UP, sp.axis);
      sp.quat = q.clone();
      m.compose(sp.base, q, s.setScalar(sp.scale));
      spineMesh.setMatrixAt(i, m); boutonMesh.setMatrixAt(i, m);
      sp.cleft = sp.base.clone().addScaledVector(sp.axis, 1.52 * sp.scale);
    });
    g.add(spineMesh, boutonMesh);
    return { group: g, spines, somaPos: cell.soma.pos.clone(), somaR: cell.soma.r, type };
  }

  nearestSpine(p) {
    if (!this.focal) return -1;
    let best = -1, bd = Infinity;
    this.focal.spines.forEach((s, i) => { const d = s.cleft.distanceToSquared(p); if (d < bd) { bd = d; best = i; } });
    return best;
  }

  // Presynaptic axon passing through the bouton of the locked spine.
  setDiveSpine(i) {
    if (this.diveAxon) { this.diveAxon.parent?.remove(this.diveAxon); disposeTree(this.diveAxon); this.diveAxon = null; }
    this.diveIndex = i;
    if (i < 0 || !this.focal) return;
    const sp = this.focal.spines[i];
    const bouton = sp.base.clone().addScaledVector(sp.axis, 1.97 * sp.scale);
    const side = new V3(1, 0, 0); if (Math.abs(side.dot(sp.axis)) > 0.8) side.set(0, 0, 1);
    side.addScaledVector(sp.axis, -side.dot(sp.axis)).normalize();
    const rng = new Rng(i + 11);
    const pts = [], radii = [], dists = [];
    for (let k = -30; k <= 30; k++) {
      const p = bouton.clone().addScaledVector(side, k * 1.2).addScaledVector(sp.axis, 0.25 * Math.abs(k) * 0.08 + (k ? rng.range(-0.05, 0.05) : 0));
      pts.push(p); radii.push(0.12); dists.push(k);
    }
    const geo = buildTubes([{ pts, radii, dists }], 8);
    this.diveAxon = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x5ab8ff, roughness: 0.4, emissive: 0x061830 }));
    this.focal.group.add(this.diveAxon);
  }

  pickCell(raycaster) {
    const hits = raycaster.intersectObjects(this.somaMeshes, false);
    if (!hits.length) return null;
    const h = hits[0];
    return h.object.userData.cells[h.instanceId];
  }

  update(time) {
    this.lineMat.uniforms.time.value = time;
    this.lineMat.uniforms.halfW.value = (this.W ?? 1400) / 2;
  }

  // 0: drawn over the pale stained section (dark, tinted like a Golgi stain); 1: over a black background.
  setDark(d) {
    this.lineMat.uniforms.dark.value = d;
    if (!this.group || Math.abs(d - (this.dark ?? -1)) < 0.004 && this.darkGroup === this.group) return;
    this.dark = d; this.darkGroup = this.group;
    const k = 0.45 + 0.55 * d;
    this.group.traverse((o) => { if (o.isMesh && o.material.userData.golgi) o.material.color.setScalar(k); });
  }

  // Overall opacity of the stained neurons (they appear gradually over the section).
  setFade(a) {
    this.lineMat.uniforms.fade.value = a;
    if (Math.abs(a - this.fade) < 0.004 || !this.group) return;
    this.fade = a;
    const t = a < 0.995;
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      const mat = o.material;
      if (mat.transparent !== t) { mat.transparent = t; mat.needsUpdate = true; }
      mat.opacity = a;
      mat.depthWrite = !t;
    });
  }
}

// Frees the GPU buffers of a subtree: geometries and materials, except a shared material (keep).
function disposeTree(root, keep) {
  const mats = new Set();
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material ?? [])) if (m !== keep) mats.add(m);
  });
  for (const m of mats) m.dispose();
}

function mergeGeos(geos) {
  const pos = [], nor = [], idx = [];
  let off = 0;
  for (const g of geos) {
    const gi = g.index ? g : g;
    const p = gi.attributes.position.array, nn = gi.attributes.normal.array;
    pos.push(...p); nor.push(...nn);
    if (gi.index) for (const v of gi.index.array) idx.push(v + off);
    off += p.length / 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}
