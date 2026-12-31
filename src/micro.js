// Micro scale (units: micrometres). A tissue block of the region being explored, with
// realistic lamination, a Golgi-like sparse sample of fully reconstructed neurons, a
// Nissl-like cloud of all cell bodies, and one focal neuron rendered in 3D with spines.
import * as THREE from 'three';
import { Rng, grow, LineBuffer, makeNeuriteMaterial, buildTubes, pyramidSomaGeometry, STAGGER_GLSL } from './morph.js';
import { tr } from './i18n.js';
import { buildSpineVariants, buildDiveGeometry, buildShaftDiveGeometry, spineMaterial, SHAFT_SYN, SYNAPSE_OF } from './spines.js';
import { CORTEX_KEYS } from './tissue.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0), DOWN = new V3(0, -1, 0);
const SHAFT_R = 0.505;   // µm: mean radius of the dendrite in the synapse scene (synapse.js: shaftR); see also SHAFT_SYN
const MAX_BLOCKS = 3;    // tissue blocks kept built (see MicroScene.evict)

export const CELL_TYPES = {
  pyr23: { pt: 'Neurônio piramidal (camadas II/III)', color: [0.25, 0.9, 0.8], desc: 'Excitatório (glutamato). Forma conexões córtico-corticais entre áreas vizinhas e, pelo corpo caloso, com o outro hemisfério.' },
  pyr4: { pt: 'Piramidal pequeno da camada IV', color: [0.3, 0.75, 0.95], desc: 'Excitatório. No córtex temporal humano, quase todos os neurônios com espinhos têm forma de pirâmide, também na camada IV, ao lado das células estreladas.' },
  pyr5: { pt: 'Neurônio piramidal de camada V', color: [0.85, 0.4, 1.0], desc: 'Grandes piramidais com tufo apical espesso que alcança a camada I. Principal saída do córtex para estriado, tronco encefálico e medula.' },
  betz: { pt: 'Célula de Betz', color: [1.0, 0.4, 0.6], desc: 'Os maiores neurônios do córtex: no ser humano, o corpo celular tem de 60 a 110 µm de comprimento. Ficam na camada V do córtex motor primário, onde são cerca de 1 em cada 10 piramidais da subcamada Vb. Seus axônios descem pelo trato corticoespinhal até a medula, mas são uma pequena parte das fibras dele.' },
  pyr6: { pt: 'Neurônio piramidal de camada VI (corticotalâmico)', color: [0.55, 0.95, 0.35], desc: 'Envia retroalimentação ao tálamo, modulando a entrada sensorial que chega ao córtex.' },
  stellate: { pt: 'Célula estrelada espinhosa', color: [0.3, 0.6, 1.0], desc: 'Neurônio excitatório da camada IV: recebe a entrada do tálamo e a redistribui para as camadas II/III.' },
  stellate_ec: { pt: 'Célula estrelada do entorrinal (camada II)', color: [0.3, 0.6, 1.0], desc: 'Neurônio excitatório agrupado em ilhas na camada II. Seu axônio forma a via perforante, que leva a informação do córtex ao giro denteado e a CA3.' },
  basket: { pt: 'Célula em cesto (parvalbumina+)', color: [1.0, 0.55, 0.15], desc: 'Interneurônio inibitório (GABA) de disparo rápido. Envolve os somas dos piramidais em "cestos" de sinapses e sincroniza as oscilações gama.' },
  chandelier: { pt: 'Célula candelabro', color: [1.0, 0.3, 0.35], desc: 'Interneurônio GABAérgico cujos terminais axonais formam "velas" verticais sobre o segmento inicial do axônio dos piramidais.' },
  martinotti: { pt: 'Célula de Martinotti (somatostatina+)', color: [1.0, 0.88, 0.25], desc: 'Interneurônio inibitório cujo axônio sobe até a camada I para controlar os tufos dendríticos apicais.' },
  vip: { pt: 'Interneurônio VIP+ (bipolar)', color: [0.35, 1.0, 0.75], desc: 'Interneurônio inibitório pequeno, com dendritos e axônio verticais, comum nas camadas II e III. Inibe sobretudo outros interneurônios, como os de somatostatina, e assim libera os piramidais da inibição.' },
  ngf: { pt: 'Célula neurogliaforme', color: [0.72, 0.52, 1.0], desc: 'Interneurônio pequeno com axônio extremamente denso; libera GABA por transmissão de volume (inibição lenta).' },
  purkinje: { pt: 'Célula de Purkinje', color: [1.0, 0.55, 0.3], desc: 'Única saída do córtex cerebelar (inibitória). Árvore dendrítica plana em leque, que no ser humano costuma partir de 2 ou 3 troncos e soma 6 a 7 cm de dendritos, com ~7 espinhos por µm. Classicamente recebe uma única fibra trepadeira (no ser humano, pode receber mais de uma) e um número enorme de fibras paralelas: ~175 mil sinapses no rato; no ser humano, estimam-se 500 mil a 1 milhão de entradas.' },
  granule_cb: { pt: 'Célula granular cerebelar', color: [0.35, 0.8, 1.0], desc: 'O neurônio mais numeroso do encéfalo: quase todos os ~69 bilhões de neurônios do cerebelo (80% dos ~86 bilhões do encéfalo) são células granulares. Seu axônio sobe à camada molecular e se bifurca em T, formando as fibras paralelas.' },
  golgi_cb: { pt: 'Célula de Golgi (cerebelo)', color: [0.6, 1.0, 0.4], desc: 'Interneurônio inibitório da camada granular que regula o ganho da entrada das fibras musgosas.' },
  stellate_cb: { pt: 'Célula estrelada / em cesto cerebelar', color: [1.0, 0.85, 0.3], desc: 'Interneurônios inibitórios da camada molecular que inibem os dendritos e o soma das células de Purkinje.' },
  ca1: { pt: 'Célula piramidal de CA1', color: [0.3, 0.95, 0.7], desc: 'Neurônio de saída do hipocampo, que abriga as "células de lugar". Recebe as colaterais de Schaffer (de CA3) no estrato radiado.' },
  olm: { pt: 'Interneurônio O-LM (somatostatina+)', color: [1.0, 0.88, 0.25], desc: 'Interneurônio inibitório com o corpo no estrato oriens e o axônio no estrato lacunoso-molecular, onde inibe os tufos dos piramidais do CA1.' },
  msn: { pt: 'Neurônio espinhoso médio', color: [0.95, 0.4, 0.8], desc: 'A grande maioria dos neurônios do estriado (GABAérgicos): ~95% em roedores e ~89% no estriado humano, onde os interneurônios são ~11%. Densamente cobertos de espinhos, que recebem entradas corticais glutamatérgicas e dopaminérgicas.' },
  cholinergic: { pt: 'Interneurônio colinérgico gigante', color: [0.4, 1.0, 0.6], desc: 'Grandes interneurônios tonicamente ativos que liberam acetilcolina no estriado.' },
  relay: { pt: 'Neurônio de relé talâmico', color: [0.4, 0.85, 1.0], desc: 'Excitatório; transmite a informação sensorial ao córtex, disparando em modo tônico (vigília) ou em salvas (sono).' },
  multipolar: { pt: 'Neurônio de projeção multipolar', color: [0.95, 0.7, 0.35], desc: 'Neurônio de projeção típico de núcleos subcorticais e do tronco encefálico.' },
  pyr_bla: { pt: 'Neurônio principal da amígdala basolateral', color: [0.95, 0.65, 0.45], desc: 'Excitatório (glutamato), parecido com um piramidal: soma triangular e dendritos cheios de espinhos, mas sem uma orientação comum. Projeta ao núcleo central da amígdala, ao estriado ventral e ao córtex pré-frontal.' },
  pallidal: { pt: 'Neurônio do globo pálido', color: [0.95, 0.7, 0.35], desc: 'Grande neurônio inibitório (GABA) de disparo contínuo, com poucos dendritos, longos, grossos e quase sem espinhos, cobertos por terminais que vêm sobretudo do estriado (GABA) e do núcleo subtalâmico (glutamato).' },
  dopamine: { pt: 'Neurônio dopaminérgico', color: [1.0, 0.72, 0.25], desc: 'Neurônio grande, de poucos dendritos longos. Os da substância negra acumulam neuromelanina, um pigmento escuro, ao longo da vida. O axônio se ramifica muito: em roedores, um só neurônio forma centenas de milhares de terminais no estriado.' },
  snr: { pt: 'Neurônio da parte reticulada (GABA)', color: [0.95, 0.7, 0.35], desc: 'Neurônio inibitório de disparo contínuo, parecido com os do globo pálido interno. Projeta ao tálamo, ao colículo superior e ao tegmento.' },
  stn: { pt: 'Neurônio do núcleo subtalâmico', color: [0.45, 0.95, 0.5], desc: 'Neurônio excitatório (glutamato) de disparo espontâneo, com dendritos longos e poucos espinhos. Recebe GABA do globo pálido externo e glutamato do córtex.' },
  rubral: { pt: 'Neurônio do núcleo rubro', color: [1.0, 0.5, 0.4], desc: 'Neurônio de projeção excitatório. No ser humano, quase todos são da parte parvocelular e projetam à oliva inferior.' },
  serotonergic: { pt: 'Neurônio serotoninérgico', color: [0.4, 0.9, 1.0], desc: 'Produz serotonina e a libera por axônios finos que alcançam quase todo o prosencéfalo, em boa parte por varicosidades sem sinapse definida.' },
  noradrenergic: { pt: 'Neurônio noradrenérgico', color: [0.45, 0.6, 1.0], desc: 'Neurônio grande, com neuromelanina. O axônio se divide e alcança regiões distantes, do córtex à medula, onde libera noradrenalina.' },
  cholinergic_teg: { pt: 'Neurônio colinérgico do tegmento', color: [0.7, 1.0, 0.45], desc: 'Produz acetilcolina. Projeta ao tálamo, aos núcleos da base e à formação reticular.' },
  reticular: { pt: 'Neurônio da formação reticular', color: [0.7, 0.65, 1.0], desc: 'Neurônio de projeção com poucos dendritos, longos e pouco ramificados, que passam entre os feixes de fibras e recebem entradas de muitas origens.' },
  pag_cell: { pt: 'Neurônio da substância cinzenta periaquedutal', color: [0.55, 0.75, 1.0], desc: 'Neurônio pequeno, fusiforme ou multipolar. Há excitatórios (glutamato) e inibitórios (GABA), estes sensíveis a opioides.' },
  interneuron: { pt: 'Interneurônio local (GABA)', color: [1.0, 0.45, 0.3], desc: 'Neurônio inibitório de circuito local.' },
  astro: { pt: 'Astrócito', color: [0.55, 0.75, 1.0], glia: true, desc: 'Célula glial em forma de estrela: regula íons e neurotransmissores, nutre os neurônios, forma a barreira hematoencefálica e participa da sinapse tripartite. O astrócito protoplasmático humano tem ~140 µm de diâmetro, 2,6 vezes o do camundongo.' },
  oligo: { pt: 'Oligodendrócito', color: [0.85, 0.85, 0.95], glia: true, desc: 'Célula glial que produz a bainha de mielina em torno de até ~50 axônios, permitindo a condução saltatória.' },
};

// the texts in English (i18n.js); keys and colours stay
for (const c of Object.values(CELL_TYPES)) { c.pt = tr(c.pt); c.desc = tr(c.desc); }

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

function radiating(rng, p, ctx, { r, n, len, r0, shape = 'round', branchP = 0.025, axon = 900 }) {
  const br = [], lim = { yMax: -3, yMin: ctx.yMin };
  dendrites(rng, br, p, rng.int(n[0], n[1]), len, { somaR: r, r0, jitter: 0.12, branchP, maxDepth: 2, childLen: [len[0] * 0.3, len[1] * 0.4], ...lim });
  axonTree(rng, br, p, rng.unit(), axon, { branchP: 0.01, ...lim });
  return { branches: br, soma: soma(p, r, shape) };
}

const GEN = {
  pyr4: (rng, p, ctx) => pyramidal(rng, p, ctx, { somaR: rng.range(5, 7), apR0: 1.5, tuft: 2, tuftLen: [40, 90], basalN: rng.int(4, 6), basalLen: [70, 130], axonLen: rng.range(300, 600) }),
  pyr23: (rng, p, ctx) => pyramidal(rng, p, ctx, { somaR: rng.range(6, 9), apR0: 2, basalLen: [100, 180], axonLen: rng.range(400, 900) }),
  pyr5: (rng, p, ctx) => pyramidal(rng, p, ctx, { somaR: rng.range(10, 14), apR0: 3.2, tuft: rng.int(4, 7), tuftLen: [120, 260], basalN: rng.int(5, 8), basalLen: [160, 260], axonLen: rng.range(900, 1500) }),
  betz: (rng, p, ctx) => pyramidal(rng, p, ctx, { somaR: rng.range(25, 35),   // pyramid 64–89 µm tall (2.55 r), 50–70 µm wide; 60–110 µm in humans
    apR0: 5, tuft: rng.int(5, 8), tuftLen: [150, 300], basalN: rng.int(8, 11), basalLen: [250, 400], obliqueP: 0.07, axonLen: 1600 }),
  pyr6: (rng, p, ctx) => pyramidal(rng, p, ctx, { somaR: rng.range(7, 10), apR0: 2, apicalTop: ctx.layerTop(ctx.has('IV') ? 'IV' : 'LD') - rng.range(0, 200), tuft: 2, tuftLen: [50, 100], basalLen: [100, 170], axonLen: rng.range(500, 900) }),
  stellate: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(5, 8), [70, 140], { somaR: 6, r0: 1, yMax: -3 });
    axonTree(rng, br, p, UP, rng.range(200, 500), { bias: UP, yMax: -5, branchP: 0.05, childLen: [60, 200] });
    return { branches: br, soma: soma(p, 6) };
  },
  stellate_ec: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(6, 9), [130, 240], { somaR: 8, r0: 1.5, yMax: -3, branchP: 0.06 });
    axonTree(rng, br, p, DOWN, rng.range(700, 1200), { bias: DOWN, yMin: ctx.yMin, branchP: 0.02, childLen: [60, 200] });
    return { branches: br, soma: soma(p, 8) };
  },
  vip: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, 4, [90, 180], { somaR: 5, r0: 0.9, yMax: -3, branchP: 0.04, dirFn: (i) => (i % 2 ? UP : DOWN).clone().addScaledVector(rng.unit(), 0.3).normalize() });
    axonTree(rng, br, p, DOWN, rng.range(250, 500), { bias: DOWN, biasW: 0.3, jitter: 0.12, branchP: 0.05, childLen: [40, 120], yMin: ctx.yMin });
    return { branches: br, soma: soma(p, 5, 'fusiform') };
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
    const nPrim = rng.int(2, 3);   // human Purkinje cells: usually 2-3 main trunks (Masoli et al. 2024)
    for (let i = 0; i < nPrim; i++) {
      grow(rng, br, p.clone().add(new V3(0, 14, 0)), UP.clone().add(new V3(rng.range(-0.4, 0.4), 0, 0)), top - p.y - 10, {
        step: 4, jitter: 0.25, bias: UP, biasW: 0.18, biasAll: true, branchP: 0.18, maxDepth: 5, spread: 1.4, planar: plane, r0: 3.5, taper: 0.5, yMax: top - 4,
        childOpts: { step: 4, jitter: 0.3, bias: UP, biasW: 0.12, biasAll: true, branchP: 0.1, maxDepth: 5, spread: 1.3, fixedLen: [30, 90], planar: plane, taper: 0.45, yMax: top - 4 },
      }, 0, 0, 3.5);
    }
    axonTree(rng, br, p.clone().add(new V3(0, -14, 0)), DOWN, rng.range(500, 800), { bias: DOWN, yMin: ctx.yMin, branchP: 0.01 });
    return { branches: br, soma: soma(p, 14, 'round') };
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
  olm: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(3, 5), [60, 120], { somaR: 6, r0: 1, dirFn: () => rng.horiz(rng.range(-0.3, 0.1)), yMin: ctx.layerBot('SO') });
    const top = axonTree(rng, br, p, UP, ctx.layerBot('SLM') + 150 - p.y, { bias: UP, biasW: 0.4, jitter: 0.05, branchP: 0.005, yMax: -10 });
    for (let i = 0; i < 4; i++) axonTree(rng, br, top, rng.horiz(0), rng.range(150, 300), { jitter: 0.2, branchP: 0.08, yMax: -5, yMin: ctx.layerBot('SLM') });
    return { branches: br, soma: soma(p, 6, 'fusiform') };
  },
  msn: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(5, 7), [160, 240], { somaR: 6.5, r0: 1.4, branchP: 0.05, maxDepth: 2, yMax: -3, yMin: ctx.yMin });
    axonTree(rng, br, p, rng.unit(), rng.range(300, 600), { jitter: 0.15, branchP: 0.05, childLen: [60, 200], yMax: -3, yMin: ctx.yMin });
    return { branches: br, soma: soma(p, 6.5) };
  },
  cholinergic: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, 4, [300, 450], { somaR: 15, r0: 2, branchP: 0.025, maxDepth: 2, yMax: -3, yMin: ctx.yMin });
    for (let i = 0; i < 4; i++) axonTree(rng, br, p, rng.unit(), rng.range(300, 500), { jitter: 0.25, branchP: 0.1, maxDepth: 3, yMax: -3, yMin: ctx.yMin });
    return { branches: br, soma: soma(p, 15) };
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
  pyr_bla: (rng, p, ctx) => {   // no common orientation; one dendrite a little longer than the others
    const br = [], lim = { yMax: -3, yMin: ctx.yMin };
    dendrites(rng, br, p, 1, [240, 340], { somaR: 8, r0: 2, branchP: 0.05, maxDepth: 2, ...lim });
    dendrites(rng, br, p, rng.int(4, 6), [130, 220], { somaR: 8, r0: 1.4, branchP: 0.05, maxDepth: 2, ...lim });
    axonTree(rng, br, p, rng.unit(), rng.range(500, 900), { jitter: 0.12, branchP: 0.03, childLen: [60, 250], ...lim });
    return { branches: br, soma: soma(p, 8.5) };
  },
  pallidal: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(3, 5), [380, 620], { somaR: 13, r0: 2.2, jitter: 0.1, branchP: 0.02, maxDepth: 1, childLen: [150, 300], yMax: -3, yMin: ctx.yMin });
    axonTree(rng, br, p, rng.unit(), 900, { branchP: 0.01, yMax: -3, yMin: ctx.yMin });
    return { branches: br, soma: soma(p, 13, 'fusiform') };
  },
  // Nuclei of the brainstem: cells with few dendrites, long and little branched, that differ in size and number
  dopamine: (rng, p, ctx) => radiating(rng, p, ctx, { r: rng.range(12, 16), n: [3, 5], len: [350, 600], r0: 2.4, shape: 'fusiform' }),
  snr: (rng, p, ctx) => radiating(rng, p, ctx, { r: rng.range(10, 14), n: [3, 5], len: [350, 600], r0: 2.1, shape: 'fusiform' }),
  stn: (rng, p, ctx) => radiating(rng, p, ctx, { r: rng.range(9, 12), n: [5, 7], len: [200, 380], r0: 1.8, branchP: 0.045 }),
  rubral: (rng, p, ctx) => radiating(rng, p, ctx, { r: rng.range(11, 17), n: [5, 8], len: [250, 420], r0: 2.1, branchP: 0.045 }),
  serotonergic: (rng, p, ctx) => radiating(rng, p, ctx, { r: rng.range(9, 13), n: [4, 6], len: [200, 380], r0: 1.6, shape: 'fusiform' }),
  noradrenergic: (rng, p, ctx) => radiating(rng, p, ctx, { r: rng.range(13, 17), n: [4, 6], len: [250, 450], r0: 2 }),
  cholinergic_teg: (rng, p, ctx) => radiating(rng, p, ctx, { r: rng.range(10, 14), n: [4, 6], len: [250, 420], r0: 1.8, shape: 'fusiform' }),
  reticular: (rng, p, ctx) => radiating(rng, p, ctx, { r: rng.range(9, 16), n: [4, 6], len: [350, 600], r0: 1.9 }),
  pag_cell: (rng, p, ctx) => radiating(rng, p, ctx, { r: rng.range(6, 8.5), n: [3, 5], len: [120, 240], r0: 1.1, shape: 'fusiform', axon: 600 }),
  interneuron: (rng, p, ctx) => {
    const br = [];
    dendrites(rng, br, p, rng.int(3, 5), [80, 150], { somaR: 6, r0: 1, yMax: -3, yMin: ctx.yMin });
    for (let i = 0; i < 3; i++) axonTree(rng, br, p, rng.unit(), rng.range(150, 260), { jitter: 0.3, branchP: 0.1, maxDepth: 3, childLen: [30, 100], yMax: -3, yMin: ctx.yMin });
    return { branches: br, soma: soma(p, 6) };
  },
  astro: (rng, p, ctx) => {
    const br = [];
    for (let i = 0; i < 18; i++) {
      // human protoplasmic astrocytes: ~140 µm across, 2.6 times those of the mouse (Oberheim et al. 2009)
      grow(rng, br, p, rng.unit(), rng.range(45, 75), { step: 4, jitter: 0.4, branchP: 0.2, maxDepth: 2, spread: 1, fixedLen: [10, 24], r0: 0.5, taper: 0.3, yMax: -1 }, 0, 0, 0.5);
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
    name: 'Isocórtex de 6 camadas — áreas associativas', W: 1400, D: 400,
    note: 'Espessura média ~2,5 mm. No córtex temporal humano há ~15 mil neurônios e o dobro de células da glia por mm³; cerca de 1/3 dos neurônios são interneurônios sem espinhos. As sinapses são 0,6 a 0,9 bilhão por mm³, ~93% delas excitatórias.',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 220, dots: 0.06, cells: [['ngf', 4], ['astro', 5]], desc: 'Quase sem neurônios: tufos apicais dos piramidais, axônios horizontais e células neurogliaformes.' },
      { id: 'II', name: 'II · Granular externa', t: 180, dots: 1.0, cells: [['pyr23', 10], ['basket', 1], ['vip', 1]], desc: 'Pequenos piramidais densamente agrupados.' },
      { id: 'III', name: 'III · Piramidal externa', t: 750, dots: 0.75, cells: [['pyr23', 26], ['basket', 4], ['chandelier', 2], ['vip', 2], ['astro', 6]], desc: 'Piramidais de tamanho crescente com a profundidade; conexões córtico-corticais.' },
      { id: 'IV', name: 'IV · Granular interna', t: 220, dots: 1.15, cells: [['stellate', 5], ['pyr4', 5], ['basket', 2]], desc: 'Piramidais pequenos e células estreladas espinhosas: principal alvo das aferências talâmicas.' },
      { id: 'V', name: 'V · Piramidal interna', t: 450, dots: 0.5, cells: [['pyr5', 10], ['martinotti', 3], ['astro', 3]], desc: 'Grandes piramidais de projeção subcortical.' },
      { id: 'VI', name: 'VI · Multiforme', t: 680, dots: 0.7, cells: [['pyr6', 14], ['martinotti', 3], ['astro', 4]], desc: 'Neurônios corticotalâmicos de formas variadas.' },
      { id: 'WM', name: 'Substância branca', t: 300, dots: 0.12, white: true, cells: [['oligo', 8]], desc: 'Axônios mielinizados entrando e saindo do córtex.' },
    ],
    focal: { type: 'pyr5', layer: 'V' },
  },
  motor: {
    name: 'Córtex motor primário — agranular', W: 1400, D: 400,
    note: 'O córtex mais espesso: 3,5 a 4,5 mm, e mais de 4,5 mm em partes do giro pré-central, medidos em cortes histológicos (a ressonância dá valores menores). Camada IV quase ausente, embora haja quem descreva uma camada IV discreta (García-Cabezas e Barbas 2014); camada V com células de Betz.',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 250, dots: 0.06, cells: [['ngf', 4], ['astro', 5]], desc: 'Tufos apicais e axônios horizontais.' },
      { id: 'II', name: 'II · Granular externa', t: 150, dots: 0.8, cells: [['pyr23', 8], ['basket', 1], ['vip', 1]], desc: 'Fina e pouco definida no córtex motor.' },
      { id: 'III', name: 'III · Piramidal externa', t: 1000, dots: 0.6, cells: [['pyr23', 26], ['basket', 5], ['chandelier', 2], ['vip', 1], ['astro', 6]], desc: 'Muito espessa: piramidais médios e grandes.' },
      { id: 'IV', name: 'IV · (vestigial)', t: 40, dots: 0.5, cells: [], desc: 'Quase ausente — por isso M1 é chamado de córtex agranular.' },
      { id: 'Va', name: 'Va · Piramidal interna', t: 500, dots: 0.4, cells: [['pyr5', 4], ['martinotti', 2], ['astro', 2]], desc: 'Piramidais médios que projetam ao estriado e ao outro hemisfério.' },
      { id: 'Vb', name: 'Vb · Piramidal interna (Betz)', t: 600, dots: 0.4, cells: [['pyr5', 9], ['betz', 1], ['martinotti', 1], ['astro', 2]], desc: 'Grandes piramidais e, entre eles (cerca de 1 em cada 10), as gigantes células de Betz: origem de fibras do trato corticoespinhal.' },
      { id: 'VI', name: 'VI · Multiforme', t: 960, dots: 0.6, cells: [['pyr6', 14], ['martinotti', 3], ['astro', 4]], desc: 'Neurônios corticotalâmicos.' },
      { id: 'WM', name: 'Substância branca', t: 300, dots: 0.12, white: true, cells: [['oligo', 8]], desc: 'Fibras do trato corticoespinhal descendo para a cápsula interna.' },
    ],
    focal: { type: 'betz', layer: 'Vb' },
  },
  premotor: {
    name: 'Córtex pré-motor — isocórtex agranular (área 6)', W: 1400, D: 400,
    note: 'Parecido com o córtex motor primário, à frente dele: espesso e com camada IV mínima, mas sem as células de Betz. Inclui o córtex pré-motor lateral e, na face medial, a área motora suplementar. O limite entre as áreas 4 e 6 não aparece na ressonância: aqui ele é posto pela distância ao sulco central.',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 230, dots: 0.06, cells: [['ngf', 4], ['astro', 5]], desc: 'Tufos apicais e axônios horizontais.' },
      { id: 'II', name: 'II · Granular externa', t: 160, dots: 0.85, cells: [['pyr23', 8], ['basket', 1], ['vip', 1]], desc: 'Fina, com limite pouco nítido com a camada III.' },
      { id: 'III', name: 'III · Piramidal externa', t: 900, dots: 0.65, cells: [['pyr23', 26], ['basket', 5], ['chandelier', 2], ['vip', 1], ['astro', 6]], desc: 'Espessa, com piramidais grandes na parte funda.' },
      { id: 'IV', name: 'IV · (mínima)', t: 50, dots: 0.6, cells: [], desc: 'Quase ausente, como no córtex motor primário.' },
      { id: 'V', name: 'V · Piramidal interna', t: 760, dots: 0.42, cells: [['pyr5', 13], ['martinotti', 3], ['astro', 4]], desc: 'Grandes piramidais, mas não gigantes: projetam ao córtex motor primário, ao tronco encefálico e à medula.' },
      { id: 'VI', name: 'VI · Multiforme', t: 800, dots: 0.6, cells: [['pyr6', 14], ['martinotti', 3], ['astro', 4]], desc: 'Neurônios corticotalâmicos.' },
      { id: 'WM', name: 'Substância branca', t: 300, dots: 0.12, white: true, cells: [['oligo', 8]], desc: 'Fibras para o córtex motor, o tronco encefálico e a medula.' },
    ],
    focal: { type: 'pyr5', layer: 'V' },
  },
  limbic: {
    name: 'Córtex límbico — agranular ou disgranular', W: 1400, D: 400,
    note: 'Córtex do cíngulo anterior, da parte anterior da ínsula, do polo temporal e das áreas vizinhas: a camada IV falta ou é só um esboço, a camada I é larga e as camadas profundas dominam. Na camada V do cíngulo anterior e da ínsula anterior há também os neurônios de von Economo, grandes e fusiformes (não desenhados aqui).',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 320, dots: 0.06, cells: [['ngf', 5], ['astro', 6]], desc: 'Larga: tufos apicais e axônios de outras áreas.' },
      { id: 'II', name: 'II · Granular externa', t: 150, dots: 0.9, cells: [['pyr23', 8], ['basket', 1], ['vip', 1]], desc: 'Irregular, com células em grupos.' },
      { id: 'III', name: 'III · Piramidal externa', t: 620, dots: 0.6, cells: [['pyr23', 20], ['basket', 4], ['chandelier', 1], ['vip', 1], ['astro', 5]], desc: 'Menos desenvolvida que no isocórtex associativo.' },
      { id: 'IV', name: 'IV · (ausente ou esboçada)', t: 50, dots: 0.6, cells: [], desc: 'Falta nas áreas agranulares; nas disgranulares é fina e interrompida.' },
      { id: 'V', name: 'V · Piramidal interna', t: 800, dots: 0.6, cells: [['pyr5', 15], ['martinotti', 3], ['astro', 4]], desc: 'A camada mais marcada: projeta à amígdala, ao hipotálamo e ao tronco encefálico.' },
      { id: 'VI', name: 'VI · Multiforme', t: 760, dots: 0.6, cells: [['pyr6', 13], ['martinotti', 3], ['astro', 4]], desc: 'Pouco separada da camada V.' },
      { id: 'WM', name: 'Substância branca', t: 300, dots: 0.12, white: true, cells: [['oligo', 8]], desc: 'Fibras do cíngulo e de outras vias límbicas.' },
    ],
    focal: { type: 'pyr5', layer: 'V' },
  },
  entorhinal: {
    name: 'Córtex entorrinal — entre o isocórtex e o hipocampo', W: 1400, D: 400,
    note: 'Não segue o plano das seis camadas do isocórtex: a camada II é feita de ilhas de células estreladas e, no lugar da camada IV, há uma faixa quase sem neurônios, a lamina dissecans. As camadas II e III enviam a via perforante ao hipocampo; as profundas recebem a resposta dele.',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 420, dots: 0.05, cells: [['ngf', 4], ['astro', 6]], desc: 'Larga; recebe fibras olfatórias e de áreas associativas.' },
      { id: 'II', name: 'II · Ilhas de células estreladas', t: 260, dots: 1.15, islands: true, cells: [['stellate_ec', 14], ['basket', 1]], desc: 'Grupos de neurônios grandes, separados por espaços claros. Estão entre os primeiros a sofrer na doença de Alzheimer.' },
      { id: 'III', name: 'III · Piramidal', t: 850, dots: 0.6, cells: [['pyr23', 24], ['basket', 4], ['astro', 6]], desc: 'Larga e uniforme; projeta a CA1 e ao subículo.' },
      { id: 'LD', name: 'Lamina dissecans', t: 140, dots: 0.08, cells: [['astro', 1]], desc: 'Faixa clara, de fibras e dendritos, quase sem corpos de neurônios.' },
      { id: 'V', name: 'V · Piramidal profunda', t: 480, dots: 0.65, cells: [['pyr5', 9], ['martinotti', 2], ['astro', 3]], desc: 'Recebe a saída do hipocampo (CA1 e subículo) e a devolve ao córtex.' },
      { id: 'VI', name: 'VI · Multiforme', t: 550, dots: 0.6, cells: [['pyr6', 10], ['martinotti', 2], ['astro', 3]], desc: 'Neurônios de formas variadas.' },
      { id: 'WM', name: 'Substância branca', t: 300, dots: 0.12, white: true, cells: [['oligo', 8]], desc: 'Fibras do feixe angular, por onde passa a via perforante.' },
    ],
    focal: { type: 'stellate_ec', layer: 'II' },
  },
  sensory: {
    name: 'Córtex sensorial primário — koniocórtex granular', W: 1400, D: 400,
    note: 'Córtex fino (~2 mm) e "granular": camada IV muito desenvolvida para receber o tálamo. É o tecido da área 3b, na parede posterior do sulco central, e da área auditiva 41.',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 150, dots: 0.06, cells: [['ngf', 3], ['astro', 4]], desc: 'Tufos apicais e axônios horizontais.' },
      { id: 'II', name: 'II · Granular externa', t: 200, dots: 1.1, cells: [['pyr23', 10], ['basket', 1], ['vip', 1]], desc: 'Piramidais pequenos.' },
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
    note: 'Córtex fino (~1,8 a 2,3 mm) com a maior densidade neuronal do córtex cerebral; a estria de Gennari (feixe de fibras mielinizadas na camada IVB) dá nome à "área estriada".',
    layers: [
      { id: 'I', name: 'I · Molecular', t: 120, dots: 0.06, cells: [['ngf', 3], ['astro', 3]], desc: 'Tufos apicais e axônios horizontais.' },
      { id: 'II', name: 'II/III · Supragranular', t: 550, dots: 1.2, cells: [['pyr23', 22], ['basket', 3], ['chandelier', 1], ['vip', 2], ['astro', 4]], desc: 'Blobs de citocromo-oxidase (cor) e interblobs (forma).' },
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
    note: 'Aqui a superfície é a do ventrículo lateral: a primeira camada é o álveo, e as outras seguem para dentro até a fissura hipocampal. No CA1 humano o estrato piramidal é a camada mais larga (~1,1 mm), com os corpos celulares espalhados; em roedores ele é uma faixa fina e compacta. Espessuras médias medidas em cérebros humanos (Montero-Crespo et al. 2020).',
    surface: 'Superfície do ventrículo (epêndima)', base: 'Fissura hipocampal e giro denteado',
    flip: true,   // the apical dendrites point away from the surface (see build)
    // human CA1, mean thickness of each layer (Montero-Crespo et al. 2020), from the ventricle inward
    layers: [
      { id: 'ALV', name: 'Álveo', t: 340, dots: 0.08, white: true, cells: [['oligo', 8]], desc: 'Axônios dos piramidais a caminho da fímbria e do fórnix, sob a parede do ventrículo.' },
      { id: 'SO', name: 'Estrato oriens', t: 60, dots: 0.12, cells: [['interneuron', 2], ['olm', 2]], desc: 'Camada fina no ser humano: dendritos basais e interneurônios O-LM.' },
      { id: 'SP', name: 'Estrato piramidal', t: 1130, dots: 0.78, cells: [['ca1', 34], ['basket', 5], ['astro', 6]], desc: 'Corpos dos piramidais, espalhados por mais de 1 mm; entre eles passam os dendritos de outros piramidais.' },
      { id: 'SR', name: 'Estrato radiado', t: 550, dots: 0.1, cells: [['interneuron', 5], ['astro', 6]], desc: 'Dendritos apicais recebem as colaterais de Schaffer vindas de CA3.' },
      { id: 'SLM', name: 'Estrato lacunoso-molecular', t: 620, dots: 0.08, cells: [['interneuron', 5], ['astro', 7]], desc: 'Tufos apicais recebem a via perforante do córtex entorrinal.' },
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
    note: 'Sem camadas. A maioria dos neurônios são espinhosos médios (GABA): ~89% no ser humano. Dividem-se nas vias direta (D1) e indireta (D2). Os interneurônios colinérgicos gigantes são só 1 a 2% das células, mas estão entre as maiores.',
    layers: [{ id: 'N', name: 'Neurópilo estriatal', t: 1300, dots: 0.9, cells: [['msn', 40], ['cholinergic', 2], ['interneuron', 3], ['astro', 8]], desc: 'Feixes de fibras cortico-estriatais atravessam o tecido (aparência "estriada").' }],
    focal: { type: 'msn', layer: 'N' }, fibers: 40,
  },
  thalamus: {
    name: 'Tálamo — núcleo de relé', W: 1400, D: 400,
    note: 'Neurônios de relé excitatórios e interneurônios locais formam glomérulos sinápticos com as aferências sensoriais. A proporção de interneurônios (aqui, 1 em cada 6) muda de um núcleo para outro.',
    layers: [{ id: 'N', name: 'Núcleo talâmico', t: 1300, dots: 0.8, cells: [['relay', 30], ['interneuron', 6], ['astro', 8]], desc: 'Relé sensorial e motor para o córtex.' }],
    focal: { type: 'relay', layer: 'N' }, fibers: 20,
  },
  nucleus: {
    name: 'Núcleo subcortical', W: 1400, D: 400,
    note: 'Neurônios de projeção multipolares imersos em um neurópilo denso de axônios e glia.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.5, cells: [['multipolar', 20], ['interneuron', 8], ['astro', 8]], desc: 'Neurônios e fibras de passagem.' }],
    focal: { type: 'multipolar', layer: 'N' }, fibers: 40,
  },
  amygdala: {
    name: 'Amígdala — complexo basolateral', W: 1400, D: 400,
    note: 'Sem camadas, mas parecida com o córtex nas células: a maioria são neurônios excitatórios espinhosos, semelhantes a piramidais, com uma minoria de interneurônios GABAérgicos. Os núcleos central e medial, que não estão representados aqui, lembram mais o estriado.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.6, cells: [['pyr_bla', 28], ['interneuron', 6], ['astro', 8]], desc: 'Neurônios principais sem orientação comum e interneurônios.' }],
    focal: { type: 'pyr_bla', layer: 'N' }, fibers: 20,
  },
  pallidum: {
    name: 'Globo pálido — grandes neurônios entre feixes de mielina', W: 1400, D: 400,
    note: 'Poucos neurônios, grandes e quase sem espinhos, espalhados entre muitos feixes de fibras mielinizadas, que lhe dão a cor pálida. A maior parte das sinapses que recebem é inibitória (GABA) e vem do estriado.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.22, cells: [['pallidal', 12], ['interneuron', 1], ['oligo', 10], ['astro', 8]], desc: 'Dendritos longos e grossos, cobertos de terminais, entre feixes de axônios do estriado.' }],
    focal: { type: 'pallidal', layer: 'N' }, fibers: 150,
  },
  brainstem: {
    name: 'Tronco encefálico — núcleos entre tratos de fibras', W: 1400, D: 400,
    note: 'O tronco mistura muitos núcleos com grandes tratos de substância branca (pedúnculos cerebrais, base da ponte, pirâmides). Alguns núcleos do mesencéfalo e da ponte têm malha e tecido próprios. No resto do tronco, e em todo o bulbo, o que se vê é um tecido médio, de neurônios multipolares entre feixes de axônios, que não representa um núcleo em particular.',
    layers: [{ id: 'N', name: 'Neurópilo e feixes', t: 1300, dots: 0.3, cells: [['multipolar', 14], ['interneuron', 5], ['oligo', 10], ['astro', 8]], desc: 'Neurônios de projeção e fibras de passagem.' }],
    focal: { type: 'multipolar', layer: 'N' }, fibers: 150,
  },
  nigra: {
    name: 'Substância negra — parte compacta', W: 1400, D: 400,
    note: 'Grupos densos de neurônios de dopamina, grandes e cheios de neuromelanina (o marrom no corte), separados por espaços com menos células. No ser humano, a substância negra inteira tem 4 a 10 mil neurônios por mm³. Boa parte das sinapses que chegam a estes neurônios é inibitória (GABA).',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.4, cells: [['dopamine', 22], ['interneuron', 3], ['astro', 8]], desc: 'Neurônios de dopamina, cujos dendritos descem à parte reticulada, e alguns interneurônios.' }],
    focal: { type: 'dopamine', layer: 'N' }, fibers: 50,
  },
  nigrar: {
    name: 'Substância negra — parte reticulada', W: 1400, D: 400,
    note: 'Lembra o globo pálido: poucos neurônios, grandes e inibitórios, entre feixes de axônios. Seus dendritos são cobertos por terminais que vêm do estriado (GABA) e, em menor número, do núcleo subtalâmico (glutamato). Os dendritos dos neurônios de dopamina da parte compacta também passam por aqui.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.22, cells: [['snr', 13], ['dopamine', 1], ['oligo', 9], ['astro', 8]], desc: 'Dendritos longos, cobertos de terminais, entre os axônios que vêm do estriado.' }],
    focal: { type: 'snr', layer: 'N' }, fibers: 120,
  },
  vta: {
    name: 'Área tegmental ventral', W: 1400, D: 400,
    note: 'Neurônios de dopamina menores e mais espalhados que os da substância negra, com menos neuromelanina, misturados a neurônios de GABA e de glutamato; alguns liberam dopamina e glutamato.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.35, cells: [['dopamine', 14], ['interneuron', 6], ['multipolar', 2], ['astro', 8]], desc: 'Neurônios de dopamina, de GABA e de glutamato entre fibras.' }],
    focal: { type: 'dopamine', layer: 'N' }, fibers: 70,
  },
  ruber: {
    name: 'Núcleo rubro — parte parvocelular', W: 1400, D: 400,
    note: 'Neurônios médios, com alguns pequenos, entre os muitos axônios mielinizados que o atravessam, vindos do cerebelo pelo pedúnculo cerebelar superior. Os gigantes da parte magnocelular, comuns em outros mamíferos, são raros no ser humano e não estão desenhados.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.3, cells: [['rubral', 14], ['interneuron', 4], ['oligo', 8], ['astro', 8]], desc: 'Neurônios de projeção à oliva inferior, interneurônios e fibras do cerebelo.' }],
    focal: { type: 'rubral', layer: 'N' }, fibers: 130,
  },
  subthalamic: {
    name: 'Núcleo subtalâmico', W: 1400, D: 400,
    note: 'Núcleo pequeno, em forma de lente, com ~3.300 neurônios por mm³ no ser humano, quase todos de projeção e excitatórios. Recebe o córtex diretamente (via hiperdireta) e troca conexões com o globo pálido externo.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.4, cells: [['stn', 24], ['interneuron', 1], ['astro', 8]], desc: 'Neurônios de glutamato com dendritos longos e entrelaçados.' }],
    focal: { type: 'stn', layer: 'N' }, fibers: 50,
  },
  pag: {
    name: 'Substância cinzenta periaquedutal', W: 1400, D: 400,
    note: 'Células pequenas e próximas umas das outras, um pouco maiores longe do aqueduto. É dividida em colunas ao longo dele, com funções diferentes, que não estão separadas aqui.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.8, cells: [['pag_cell', 34], ['interneuron', 6], ['astro', 9]], desc: 'Neurônios pequenos, com poucas fibras mielinizadas entre eles.' }],
    focal: { type: 'pag_cell', layer: 'N' }, fibers: 12,
  },
  raphe: {
    name: 'Núcleos da rafe — serotonina', W: 1400, D: 400,
    note: 'Na linha média do tronco: neurônios de serotonina, de tamanho médio, misturados a outros de GABA e de glutamato. No ser humano, o núcleo dorsal tem ~165 mil neurônios de serotonina; em roedores, no mediano, eles são a minoria.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.45, cells: [['serotonergic', 20], ['interneuron', 7], ['astro', 8]], desc: 'Neurônios de serotonina e interneurônios entre fibras que cruzam a linha média.' }],
    focal: { type: 'serotonergic', layer: 'N' }, fibers: 60,
  },
  coeruleus: {
    name: 'Locus cerúleo — noradrenalina', W: 1400, D: 400,
    note: 'Neurônios grandes e agrupados, quase todos de noradrenalina e com neuromelanina. São poucos, de ~20 a ~50 mil de cada lado no ser humano, conforme o estudo, mas os axônios deles chegam a quase todo o encéfalo e à medula.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.5, cells: [['noradrenergic', 30], ['interneuron', 3], ['astro', 8]], desc: 'Neurônios de noradrenalina, cujos dendritos saem do núcleo, e poucos interneurônios.' }],
    focal: { type: 'noradrenergic', layer: 'N' }, fibers: 30,
  },
  tegmental: {
    name: 'Tegmento — neurônios colinérgicos', W: 1400, D: 400,
    note: 'O núcleo pedunculopontino e o laterodorsal: neurônios de acetilcolina, ~20 mil nos dois juntos no ser humano, espalhados entre outros mais numerosos, de glutamato e de GABA, e entre fibras.',
    layers: [{ id: 'N', name: 'Neurópilo', t: 1300, dots: 0.35, cells: [['cholinergic_teg', 9], ['multipolar', 7], ['interneuron', 6], ['oligo', 7], ['astro', 8]], desc: 'Neurônios de acetilcolina, de glutamato e de GABA entre fibras do pedúnculo cerebelar superior.' }],
    focal: { type: 'cholinergic_teg', layer: 'N' }, fibers: 110,
  },
  reticular: {
    name: 'Formação reticular', W: 1400, D: 400,
    note: 'Neurônios de tamanhos variados, sem limites nítidos entre os grupos, numa rede atravessada por feixes de fibras (daí o nome). É o tecido usado também para o complexo parabraquial, cujos neurônios são menores.',
    layers: [{ id: 'N', name: 'Neurópilo e feixes', t: 1300, dots: 0.25, cells: [['reticular', 14], ['interneuron', 5], ['oligo', 9], ['astro', 8]], desc: 'Dendritos longos entre os feixes que sobem e descem pelo tronco.' }],
    focal: { type: 'reticular', layer: 'N' }, fibers: 140,
  },
  whitematter: {
    name: 'Substância branca — feixes de axônios mielinizados', W: 1400, D: 400,
    note: 'Aqui não há corpos de neurônios nem sinapses: apenas axônios, oligodendrócitos e astrócitos. Para chegar à sinapse, mergulhe na substância cinzenta (córtex ou núcleos).',
    layers: [{ id: 'WM', name: 'Trato de substância branca', t: 1200, dots: 0.35, white: true, cells: [['oligo', 30], ['astro', 8]], desc: 'Fileiras de oligodendrócitos entre os axônios.' }],
    focal: null, fibers: 260,
  },
};

for (const P of Object.values(PROFILES)) {
  P.name = tr(P.name); P.note = tr(P.note);
  P.surface = tr(P.surface ?? 'Pia-máter (superfície)'); if (P.base) P.base = tr(P.base);
  for (const l of P.layers) { l.name = tr(l.name); l.desc = tr(l.desc); }
}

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

  /** Id of a block in the cache: the tissue and how much its cortex is stretched (see build). */
  blockId(key, stretch = 1) { return CORTEX_KEYS.includes(key) ? key + '@' + blockStretch(stretch).toFixed(2) : key; }

  // stretch: thickness of the cortex at this place of the brain divided by that of the profile (in
  // steps of 5%). The layers are stretched with it; the cells keep their size and their number per mm
  // of surface, so a thin cortex is also a denser one.
  build(key, stretch = 1, seed = 7) {
    const id = this.blockId(key, stretch);
    if (this.blockKey === id && this.profileKey === key && this.group) return;
    if (this.group) this.scene.remove(this.group);
    this.profileKey = key; this.blockKey = id;
    this.fade = -1;
    if (this.cache.has(id)) {
      const hit = this.cache.get(id);
      this.cache.delete(id); this.cache.set(id, hit);   // most recently used last
      Object.assign(this, hit); this.scene.add(this.group); return;
    }
    const P = PROFILES[key];
    const rng = new Rng(seed * 131 + key.length * 977);
    const group = new THREE.Group();
    const { W, D } = P;
    // layer geometry: y = 0 at the pial surface, negative downwards
    let y = 0;
    const ks = id === key ? 1 : blockStretch(stretch);
    const layers = P.layers.map(l0 => { const l = l0.white ? l0 : { ...l0, t: l0.t * ks }; const o = { ...l, top: y, bot: y - l.t }; y -= l.t; return o; });
    const T = -y;
    const byId = Object.fromEntries(layers.map(l => [l.id, l]));
    const ctx = {
      has: (id) => id in byId,
      yMin: -T - 150,
      layerTop: (id) => (byId[id] ? byId[id].top : 0),
      layerBot: (id) => (byId[id] ? byId[id].bot : -T),
    };

    // In the hippocampus seen from the ventricle the layers run the other way round: the cells are
    // grown upright, with the lacunosum-moleculare on top, and then turned upside down.
    const turned = P.flip && {
      has: ctx.has,
      yMin: ctx.yMin,
      layerTop: (id) => (byId[id] ? -T - byId[id].bot : 0),
      layerBot: (id) => (byId[id] ? -T - byId[id].top : -T),
    };
    const turn = (p) => new V3(p.x, -T - p.y, p.z);
    const make = (type, rngCell, p) => {
      if (!turned) return GEN[type](rngCell, p, ctx);
      const cell = GEN[type](rngCell, turn(p), turned);
      for (const b of cell.branches) b.pts = b.pts.map(turn);
      cell.soma.pos = turn(cell.soma.pos); cell.soma.down = true;
      return cell;
    };

    const lines = new LineBuffer();
    const somaByShape = { pyr: [], round: [], fusiform: [] };
    const cellsMeta = [];

    const place = (type, p, s) => {
      const cell = make(type, new Rng(s), p);
      const def = CELL_TYPES[type];
      const jitterC = def.color.map(c => Math.min(1, Math.max(0, c + rng.range(-0.08, 0.08))));
      cell.color = jitterC;
      cell.axonColor = jitterC.map(c => c * 0.45);
      cell.backProp = backProp(type);
      const rate = def.glia ? 0 : rng.range(0.08, 0.45);
      const phase = rng.next();
      lines.addCell(cell, phase, rate);
      somaByShape[cell.soma.shape].push({ pos: cell.soma.pos, r: cell.soma.r, down: cell.soma.down, color: jitterC, type, phase });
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
      const cell = make(P.focal.type, new Rng(seed * 7919 + 3), fp);
      const fcol = [1.0, 0.86, 0.55];
      cell.color = fcol; cell.axonColor = [0.9, 0.6, 0.3]; cell.backProp = backProp(P.focal.type);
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
    // each soma appears together with its own neurites (same phase → same moment, see STAGGER_GLSL)
    const somaFade = { value: 1 };
    somaMat.userData.stagger = true;
    somaMat.onBeforeCompile = (sh) => {
      sh.uniforms.uFade = somaFade;
      sh.vertexShader = 'attribute float aPhase; uniform float uFade; varying float vStag;\n' + STAGGER_GLSL + '\n'
        + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vStag = stagger(aPhase, uFade);');
      sh.fragmentShader = 'varying float vStag;\n'
        + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= vStag;');
    };
    const somaMeshes = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qDown = new THREE.Quaternion(0, 0, 1, 0), s = new V3();
    for (const [shape, list] of Object.entries(somaByShape)) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(shapes[shape], somaMat, list.length);
      list.forEach((c, i) => {
        m.compose(c.pos, c.down ? qDown : q, s.setScalar(c.r));
        im.setMatrixAt(i, m);
        im.setColorAt(i, new THREE.Color(...c.color));
      });
      im.geometry = im.geometry.clone();   // the shapes are shared: each mesh gets its own phase attribute
      im.geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(list.map(c => c.phase)), 1));
      im.userData.cells = list;
      somaMeshes.push(im);
      group.add(im);
    }
    for (const g of Object.values(shapes)) g.dispose();   // only the per-mesh copies are drawn

    // labels (on the section plane z = 0, at the left edge of the stained neuron sample)
    const labels = layers.map(l => ({ text: l.name, pos: new V3(-W * 0.36, (l.top + l.bot) / 2, 0), minL: -3.6, maxL: -2.45, cls: 'lbl layer' }));
    if (key !== 'whitematter' && layers.length > 1) labels.push({ text: P.surface, pos: new V3(W * 0.36, 0, 0), minL: -3.6, maxL: -2.45, cls: 'lbl layer right' });
    if (P.base) labels.push({ text: P.base, pos: new V3(W * 0.36, -T, 0), minL: -3.6, maxL: -2.45, cls: 'lbl layer right' });
    if (focal) labels.push({ text: tr`Neurônio em foco: ${CELL_TYPES[P.focal.type].pt}`, pos: focal.somaPos.clone().add(new V3(0, (P.flip ? -1 : 1) * (focal.somaR + 8), 0)), minL: -4.9, maxL: -3.0, cls: 'lbl focal' });
    if (focal?.ais) labels.push({ text: tr('Segmento inicial do axônio: aqui nasce o potencial de ação'), pos: focal.ais, minL: -4.4, maxL: -3.5 });
    if (focal?.myelin) labels.push({ text: tr('Bainha de mielina e nós de Ranvier'), pos: focal.myelin, minL: -4.2, maxL: -3.5 });

    const data = { group, layers, T, W, D, P, focal, stretch: ks, somaMeshes, somaFade, labelsSpec: labels, neurites, center: new V3(0, -T / 2, 0) };
    this.cache.set(id, data);
    Object.assign(this, data);
    this.scene.add(group);
    this.evict();
  }

  // Keeps at most MAX_BLOCKS tissue blocks (each holds ~8–12 MB of geometry). The oldest one that
  // is not on screen goes, GPU buffers included; it is seeded, so building it again gives the same block.
  evict() {
    while (this.cache.size > MAX_BLOCKS) {
      const old = [...this.cache.keys()].find(k => k !== this.blockKey);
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
    g.add(new THREE.Mesh(buildTubes(dend, 18), mat));
    g.add(new THREE.Mesh(buildTubes(ax, 6), axMat));
    const somaGeo = cell.soma.shape === 'pyr' ? pyramidSomaGeometry(32) : new THREE.SphereGeometry(1, 24, 16);
    const sm = new THREE.Mesh(somaGeo, mat);
    sm.position.copy(cell.soma.pos); sm.scale.setScalar(cell.soma.r);
    if (cell.soma.down) sm.rotation.z = Math.PI;
    g.add(sm);

    // spines: ~1 per µm of dendrite beyond the proximal shaft (density varies by cell type; human
    // Purkinje cells ~6.9/µm, Busch and Hansel 2025); at most ~12 000 are drawn
    let density = { relay: 0.25, multipolar: 0.2, pallidal: 0.25, purkinje: 6.9 }[type] ?? (type in SPARSE ? SPARSE[type] : 1.0);
    // the few spines of the pallidal neurons are on the thin ends of the dendrites
    const rMax = ['pallidal', 'snr', 'dopamine'].includes(type) ? 0.6 : Infinity;
    const dendLen = dend.reduce((s, b) => s + (b.dists[b.dists.length - 1] - b.dists[0]), 0);
    density = Math.min(density, 12000 / Math.max(1, dendLen));
    const spines = [];
    const T = new V3(), n = new V3(), tmp = new V3();
    dend.forEach((b, bi) => {
      for (let i = 0; i < b.pts.length - 1; i++) {
        if (b.dists[i] < 20 || b.radii[i] > rMax) continue;
        const segLen = b.pts[i].distanceTo(b.pts[i + 1]);
        let k = segLen * density;
        while (k > 0) {
          if (rng.next() < Math.min(1, k)) {
            const t = rng.next();
            const p = b.pts[i].clone().lerp(b.pts[i + 1], t);
            const r = b.radii[i] + (b.radii[i + 1] - b.radii[i]) * t;
            T.subVectors(b.pts[i + 1], b.pts[i]).normalize();
            rng.unit(n); n.addScaledVector(T, -n.dot(T)).normalize();
            const sc = rng.range(0.7, 1.3);
            spines.push({ base: p.addScaledVector(n, r * 0.98), axis: n.clone(), scale: sc, tangent: T.clone(), bi, si: i, t });
          }
          k -= 1;
        }
      }
    });
    // spines of varied shape (a continuum of neck lengths and head sizes, see spines.js), each with
    // the bouton of an axon that passes it. The frame of a spine: y along the spine, z along the
    // dendrite (as in the synapse scene, where the dendritic shaft runs along z). Every shape has a
    // detailed version, drawn for the spines near the point in focus (updateSpineLOD), and a
    // simple one for the rest.
    const variants = buildSpineVariants();
    const wsum = variants.reduce((a, v) => a + v.weight, 0);
    const pick = new Rng(spines.length * 31 + 77);   // own stream: the spine positions above stay the same
    const spineMat = spineMaterial();
    const m = new THREE.Matrix4(), zt = new V3(), xt = new V3();
    const counts = variants.map(() => 0);
    spines.forEach((sp) => {
      zt.copy(sp.tangent).addScaledVector(sp.axis, -sp.tangent.dot(sp.axis)).normalize();
      xt.crossVectors(sp.axis, zt);
      sp.quat = new THREE.Quaternion().setFromRotationMatrix(m.makeBasis(xt, sp.axis, zt));
      sp.cleft = sp.base.clone().addScaledVector(sp.axis, 1.52 * sp.scale);
      let w = pick.next() * wsum, v = 0;
      while (v < variants.length - 1 && (w -= variants[v].weight) > 0) v++;
      sp.variant = v; sp.inst = counts[v]++;
      sp.fit = diveFit(dend[sp.bi], sp, SHAFT_SYN[SYNAPSE_OF[this.profileKey]]);
      sp.roll = pick.range(0, Math.PI * 2); sp.tint = pick.range(0.88, 1.04);
      sp.hi = false; sp.hidden = false;
      delete sp.tangent;
    });
    const mk = (geo, n) => {
      const im = new THREE.InstancedMesh(geo, spineMat, Math.max(1, n));
      im.frustumCulled = false;   // the instances change (level of detail), the bounds would not
      return im;
    };
    const lo = variants.map((vr, v) => mk(vr.lo, counts[v]));
    const hi = variants.map((vr, v) => { const im = mk(vr.hi, counts[v]); im.count = 0; return im; });
    const col = new THREE.Color();
    spines.forEach((sp) => {
      lo[sp.variant].setMatrixAt(sp.inst, spineMatrix(sp, m));
      lo[sp.variant].setColorAt(sp.inst, col.setScalar(sp.tint));
    });
    variants.forEach((vr, v) => {
      lo[v].count = counts[v];
      if (counts[v]) g.add(lo[v], hi[v]);
      else { vr.lo.dispose(); vr.hi.dispose(); }
    });
    const { ais, myelin } = this.buildAxonSegments(g, ax, type);
    return { group: g, spines, spineLod: { lo, hi, p: null, R: 0 }, dend, somaPos: cell.soma.pos.clone(), somaR: cell.soma.r, type, ais, myelin };
  }

  // Spines near p (within R µm) are drawn with the detailed shapes. Rebuilt when p or R change enough.
  updateSpineLOD(p, R) {
    const f = this.focal, S = f?.spineLod;
    if (!S) return;
    if (S.p && (R === 0 ? S.R === 0 : S.p.distanceToSquared(p) < (R * 0.15) ** 2 && R < S.R * 1.3 && R > S.R / 1.3)) return;
    S.p = p.clone(); S.R = R;
    const m = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), col = new THREE.Color();
    const n = S.hi.map(() => 0), R2 = R * R;
    const dirty = new Set();
    for (const sp of f.spines) {
      const near = !sp.hidden && sp.base.distanceToSquared(p) < R2;
      if (near) {
        const im = S.hi[sp.variant], k = n[sp.variant]++;
        im.setMatrixAt(k, spineMatrix(sp, m)); im.setColorAt(k, col.setScalar(sp.tint));
      }
      const loOn = !near && !sp.hidden;
      if (loOn !== !sp.loOff) {
        S.lo[sp.variant].setMatrixAt(sp.inst, loOn ? spineMatrix(sp, m) : zero);
        sp.loOff = !loOn; dirty.add(sp.variant);
      }
    }
    S.hi.forEach((im, v) => {
      im.count = n[v];
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });
    for (const v of dirty) S.lo[v].instanceMatrix.needsUpdate = true;
  }

  // Axon initial segment (first ~40 µm of the main axon, where the action potential starts) and,
  // on myelinated axons, internodes of myelin separated by ~1 µm nodes of Ranvier. Lengths are
  // approximate (internodes of 80 µm; outer radius = axon radius / 0.75, a typical g-ratio).
  // Uses no random numbers, so the block (and its spines) stays the same for a given seed.
  buildAxonSegments(g, ax, type) {
    const main = ax.find(b => b.depth === 0 && b.pts.length > 3);
    if (!main) return {};
    const d0 = main.dists[0], total = main.dists[main.dists.length - 1] - d0;
    const at = (d) => {   // point and radius at a distance along the main axon
      for (let i = 0; i < main.pts.length - 1; i++) {
        const a = main.dists[i] - d0, b = main.dists[i + 1] - d0;
        if (d <= b || i === main.pts.length - 2) {
          const t = b > a ? Math.min(1, Math.max(0, (d - a) / (b - a))) : 0;
          return [main.pts[i].clone().lerp(main.pts[i + 1], t), main.radii[i] + (main.radii[i + 1] - main.radii[i]) * t];
        }
      }
    };
    const piece = (a, b, k) => {
      const pts = [], radii = [];
      for (let d = a; d <= b + 1e-6; d += Math.max(1, (b - a) / Math.ceil((b - a) / 4))) { const [p, r] = at(d); pts.push(p); radii.push(r * k); }
      return { pts, radii };
    };
    const AIS = Math.min(40, total * 0.3);
    const aisBr = piece(0, AIS, 1.6);   // a little wider than the axon, so it shows
    const aisMat = new THREE.MeshStandardMaterial({ color: 0x7af0ff, roughness: 0.4, emissive: 0x1a7a90 });
    g.add(new THREE.Mesh(buildTubes([aisBr], 8), aisMat));
    const out = { ais: at(AIS / 2)[0] };
    if (!['pyr23', 'pyr5', 'betz', 'pyr6', 'purkinje', 'relay', 'ca1'].includes(type)) return out;
    const myel = [];
    for (let d = AIS + 1; d + 80 <= Math.min(total, 700); d += 81) myel.push(piece(d, d + 80, 1 / 0.75));
    if (!myel.length) return out;
    const myMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.6, emissive: 0x15130f });
    g.add(new THREE.Mesh(buildTubes(myel, 8), myMat));
    out.myelin = at(AIS + 41)[0];
    return out;
  }

  // The spine to dive into near p (µm): one whose dendrite is as thick as that of the synapse scene
  // (see diveFit), so that nothing changes size in the cross-fade. The mismatch counts as distance.
  // A spine that is already in the centre of the view (a view link) stays.
  nearestSpine(p) {
    if (!this.focal) return -1;
    let best = -1, bd = Infinity, here = -1, hd = 0.3;
    this.focal.spines.forEach((s, i) => {
      const d = s.cleft.distanceTo(p), c = d + 400 * s.fit;
      if (d < hd) { hd = d; here = i; }
      if (c < bd) { bd = c; best = i; }
    });
    return here >= 0 ? here : best;
  }

  // The spine that the view dives into is drawn with the shapes of the synapse scene (neck, head,
  // bouton and its axon, see buildDiveGeometry), in place of its instance, so that the cross-fade
  // to the nanometre model lines up; the dendrite around it gets a detailed surface.
  setDiveSpine(i) {
    if (this.diveAxon) { this.diveAxon.parent?.remove(this.diveAxon); disposeTree(this.diveAxon); this.diveAxon = null; }
    if (this.diveSp) { for (const s of this.diveSp.gone) s.hidden = false; this.diveSp.focal.spineLod.p = null; this.diveSp = null; }
    this.diveIndex = i;
    if (i < 0 || !this.focal) return;
    const sp = this.focal.spines[i];
    // the molecules of the synapse scene have their real size only at scale 1 (nearestSpine looks for
    // a spine that has it already, within a few %)
    const kind = SYNAPSE_OF[this.profileKey] ?? 'spine', S = SHAFT_SYN[kind];
    if (S) {   // the contact is on the dendrite: from its axis (sp.base is 0.98 radii from it), as in the scene
      const b = this.focal.dend[sp.bi], r = b.radii[sp.si] + (b.radii[sp.si + 1] - b.radii[sp.si]) * sp.t;
      sp.scale = 1; sp.cleft.copy(sp.base).addScaledVector(sp.axis, -S.axis * 1e-3 - 0.98 * r);
    } else if (sp.scale !== 1) { sp.scale = 1; sp.cleft.copy(sp.base).addScaledVector(sp.axis, 1.52); }
    const geos = this.diveGeos ??= {};
    if (!geos[kind]) { geos[kind] = S ? buildShaftDiveGeometry(kind) : buildDiveGeometry(); geos[kind].userData.shared = true; }
    const grp = new THREE.Group();
    const mesh = new THREE.Mesh(geos[kind], spineMaterial());
    mesh.position.copy(S ? sp.cleft : sp.base); mesh.quaternion.copy(sp.quat); mesh.scale.setScalar(sp.scale);
    grp.add(mesh);
    const shaft = shaftPatch(this.focal.dend[sp.bi], sp, 60);
    if (shaft) grp.add(new THREE.Mesh(shaft, new THREE.MeshStandardMaterial({ color: 0xffdcaa, roughness: 0.45, metalness: 0.05, emissive: 0x2a1a08 })));
    this.diveAxon = grp;
    this.focal.group.add(grp);
    // a terminal on the shaft takes up a few µm of the dendrite: the spines there give way to it
    const gone = S ? this.focal.spines.filter(s => s === sp || (s.bi === sp.bi && s.base.distanceTo(sp.base) < 6)) : [sp];
    for (const s of gone) s.hidden = true;
    this.focal.spineLod.p = null;
    this.diveSp = { focal: this.focal, sp, gone };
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
    this.group.traverse((o) => { if (o.isMesh && o.material.userData?.golgi) o.material.color.setScalar(k); });
  }

  // Overall opacity of the stained neurons (they appear gradually over the section).
  setFade(a) {
    this.lineMat.uniforms.fade.value = a;
    if (this.somaFade) this.somaFade.value = a;
    if (Math.abs(a - this.fade) < 0.004 || !this.group) return;
    this.fade = a;
    const t = a < 0.995;
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      for (const mat of [].concat(o.material)) {
        const tt = t || !!mat.userData.alwaysTransparent;   // spines: the axons of the boutons fade out at their ends
        if (mat.transparent !== tt) { mat.transparent = tt; mat.needsUpdate = true; }
        mat.opacity = mat.userData.stagger ? 1 : a;   // the somata fade one by one (uFade)
        mat.depthWrite = !t && !mat.userData.noDepth;
      }
    });
  }
}

// spines per µm of dendrite of the neurons of the brainstem: few (approximate)
const SPARSE = { dopamine: 0.2, snr: 0.2, stn: 0.2, rubral: 0.25, serotonergic: 0.2, noradrenergic: 0.2, cholinergic_teg: 0.2, reticular: 0.2, pag_cell: 0.3 };

const blockStretch = (k) => Math.round(Math.min(1.8, Math.max(0.5, k)) * 20) / 20;

// How far (µm) an action potential runs back into the dendrites before it falls to 1/e, for the pulses
// drawn along them. Schematic: it is strong in the trunk of pyramidal cells, and in Purkinje cells it
// hardly leaves the soma.
const backProp = (type) => ({ purkinje: 35, granule_cb: 40, pyr5: 350, betz: 350 }[type] ?? 220);

// Frees the GPU buffers of a subtree: geometries and materials, except a shared material (keep).
function disposeTree(root, keep) {
  const mats = new Set();
  root.traverse((o) => {
    if (!o.geometry?.userData.shared) o.geometry?.dispose();
    for (const m of [].concat(o.material ?? [])) if (m !== keep) mats.add(m);
  });
  for (const m of mats) m.dispose();
}


// Matrix of a spine instance: at its base, in its frame (see buildFocal), turned by its roll.
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new V3();
function spineMatrix(sp, m) {
  return m.compose(sp.base, _q.copy(sp.quat).multiply(_r.setFromAxisAngle(UP, sp.roll)), _s.setScalar(sp.scale));
}

// How badly the dendrite under a spine matches the shaft of the synapse scene (0: the same): its
// radius against SHAFT_R at the size of that spine (the scene is drawn at the scale of the spine),
// the spine against its true size (scale 1), and whether the branch goes on to both sides.
// shaft: the contact is on the dendrite itself (SHAFT_SYN), so that only its radius counts.
function diveFit(b, sp, shaft) {
  const r = b.radii[sp.si] + (b.radii[sp.si + 1] - b.radii[sp.si]) * sp.t, d = b.dists[sp.si] + (b.dists[sp.si + 1] - b.dists[sp.si]) * sp.t;
  const size = Math.max(0, Math.abs(Math.log(r / (shaft ? shaft.R * 1e-3 : SHAFT_R * sp.scale))) - 0.05), own = shaft ? 0 : Math.max(0, Math.abs(sp.scale - 1) - 0.04);
  return size + 2 * own + (d - b.dists[0] < 5 || b.dists[b.dists.length - 1] - d < 5 ? 1 : 0);
}

// A detailed piece of dendrite (±half µm along the branch around a spine): the same centre line,
// many more sides and a gently uneven surface. It is always a little wider than the simple tube it
// covers (whose corners would otherwise show through).
function shaftPatch(b, sp, half) {
  if (!b) return null;
  const at = (d) => {   // point and radius at distance d along the branch
    const D = b.dists;
    let i = 0;
    while (i < D.length - 2 && D[i + 1] < d) i++;
    const t = Math.min(1, Math.max(0, (d - D[i]) / Math.max(1e-6, D[i + 1] - D[i])));
    return [b.pts[i].clone().lerp(b.pts[i + 1], t), b.radii[i] + (b.radii[i + 1] - b.radii[i]) * t];   // same centre line as the tube
  };
  const d0 = b.dists[sp.si] + (b.dists[sp.si + 1] - b.dists[sp.si]) * sp.t;
  const a = Math.max(b.dists[0], d0 - half), e = Math.min(b.dists[b.dists.length - 1], d0 + half);
  if (e - a < 1) return null;
  const pts = [], radii = [], dists = [];
  const rng = new Rng(sp.inst * 13 + sp.variant + 1);
  const w = [rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)];
  for (let d = a; d <= e + 1e-6; d += 0.12) {
    const [c, r] = at(d);
    // varicose calibre: slow swellings and constrictions of the shaft (a few % of its radius)
    const k = 1.045 + 0.028 * Math.sin(d / 2.3 + w[0]) + 0.01 * Math.sin(d / 0.9 + w[1]);
    pts.push(c); radii.push(r * k); dists.push(d);
  }
  const g = buildTubes([{ pts, radii, dists }], 40);
  // fine unevenness of the membrane (radial, <1% of the radius)
  const P = g.attributes.position, N = g.attributes.normal, v = new V3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const s = 0.005 * radii[Math.floor(i / 40)] * (Math.sin(v.x * 2.1 + w[2]) * Math.sin(v.y * 1.7 + w[0]) + Math.sin(v.z * 2.6 + w[1]) * 0.6);
    P.setXYZ(i, v.x + N.getX(i) * s, v.y + N.getY(i) * s, v.z + N.getZ(i) * s);
  }
  g.computeVertexNormals();
  return g;
}
