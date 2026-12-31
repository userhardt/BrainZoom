// Anatomical metadata for the Desikan-Killiany cortical parcellation and FreeSurfer aseg
// subcortical structures. Colours follow the FreeSurferColorLUT.
import { tr } from './i18n.js';

export const LOBES = {
  frontal:   { name: 'Lobo frontal',   color: [0.36, 0.55, 0.95] },
  parietal:  { name: 'Lobo parietal',  color: [0.98, 0.78, 0.30] },
  temporal:  { name: 'Lobo temporal',  color: [0.40, 0.82, 0.48] },
  occipital: { name: 'Lobo occipital', color: [0.93, 0.40, 0.40] },
  limbic:    { name: 'Lobo límbico (cíngulo)', color: [0.75, 0.50, 0.90] },
  insula:    { name: 'Ínsula', color: [0.98, 0.55, 0.20] },
  sub:       { name: 'Estruturas subcorticais', color: [0.70, 0.70, 0.72] },
};

// key -> { pt, lobe, ba (Brodmann areas), lut, desc, micro }
export const CORTEX = {
  superiorfrontal: { pt: 'Giro frontal superior', lobe: 'frontal', ba: '6, 8, 9', lut: [20,220,160], micro: 'association',
    desc: 'A parte de trás é a área motora suplementar e o córtex pré-motor (área 6: planejamento e sequência de movimentos); a da frente inclui porções do córtex pré-frontal dorsolateral ligadas à memória de trabalho e autoconsciência.' },
  rostralmiddlefrontal: { pt: 'Giro frontal médio (rostral)', lobe: 'frontal', ba: '9, 10, 46', lut: [75,50,125], micro: 'association',
    desc: 'Núcleo do córtex pré-frontal dorsolateral: memória de trabalho, controle executivo, planejamento e flexibilidade cognitiva.' },
  caudalmiddlefrontal: { pt: 'Giro frontal médio (caudal)', lobe: 'frontal', ba: '6, 8', lut: [100,25,0], micro: 'premotor',
    desc: 'Córtex pré-motor dorsal (área 6) e, à frente dele, a área 8. Contém o campo ocular frontal, que no ser humano fica perto do limite entre as duas e comanda movimentos sacádicos voluntários dos olhos e a atenção espacial.' },
  parsopercularis: { pt: 'Parte opercular (giro frontal inferior)', lobe: 'frontal', ba: '44', lut: [220,180,140], micro: 'association',
    desc: 'Metade posterior da área de Broca. No hemisfério dominante, essencial para a produção e a sintaxe da linguagem.' },
  parstriangularis: { pt: 'Parte triangular (giro frontal inferior)', lobe: 'frontal', ba: '45', lut: [220,60,20], micro: 'association',
    desc: 'Metade anterior da área de Broca: processamento semântico e seleção lexical na fala.' },
  parsorbitalis: { pt: 'Parte orbital (giro frontal inferior)', lobe: 'frontal', ba: '47', lut: [20,100,50], micro: 'association',
    desc: 'Processamento semântico, avaliação de recompensas e controle inibitório.' },
  lateralorbitofrontal: { pt: 'Córtex orbitofrontal lateral', lobe: 'frontal', ba: '11, 47', lut: [35,75,50], micro: 'association',
    desc: 'Avalia punições e mudanças de contingência; fundamental para a tomada de decisão flexível.' },
  medialorbitofrontal: { pt: 'Córtex orbitofrontal medial', lobe: 'frontal', ba: '11, 12', lut: [200,35,75], micro: 'association',
    desc: 'Codifica o valor subjetivo de recompensas; integra emoção e decisão. Lesões alteram o comportamento social. A parte posterior não tem uma camada IV definida. (A área 14 de alguns atlas vem da numeração do macaco.)' },
  precentral: { pt: 'Giro pré-central (córtex motor primário, M1)', lobe: 'frontal', ba: '4, 6', lut: [60,20,220], micro: 'motor',
    desc: 'Comando motor voluntário, organizado de forma somatotópica (homúnculo motor). O córtex motor primário (área 4) ocupa a parede anterior do sulco central e, perto da linha média, também parte da coroa do giro; é agranular, com as gigantes células de Betz na camada V, cujos axônios participam do trato corticoespinhal. À frente dele, o giro já é córtex pré-motor (área 6).' },
  paracentral: { pt: 'Lóbulo paracentral', lobe: 'frontal', ba: '4, 6, 3, 1, 2', lut: [60,220,60], micro: 'motor',
    desc: 'Continuação medial dos giros pré e pós-central: motora na frente e sensitiva atrás. Controle motor e sensitivo dos membros inferiores e controle voluntário da bexiga.' },
  frontalpole: { pt: 'Polo frontal', lobe: 'frontal', ba: '10', lut: [100,0,100], micro: 'association',
    desc: 'O ponto mais anterior do cérebro: metacognição, raciocínio abstrato e manter múltiplos objetivos simultaneamente.' },
  postcentral: { pt: 'Giro pós-central (córtex somatossensorial primário, S1)', lobe: 'parietal', ba: '3, 1, 2', lut: [220,20,20], micro: 'sensory',
    desc: 'Recebe tato, dor, temperatura e propriocepção do corpo via tálamo (homúnculo sensitivo). O koniocórtex, de camada IV espessa, é a área 3b, na parede posterior do sulco central; as áreas 1 e 2, na coroa do giro e atrás dela, são isocórtex comum de 6 camadas.' },
  superiorparietal: { pt: 'Lóbulo parietal superior', lobe: 'parietal', ba: '5, 7', lut: [20,180,140], micro: 'association',
    desc: 'Integração visuomotora e espacial: alcançar e manipular objetos, esquema corporal.' },
  inferiorparietal: { pt: 'Lóbulo parietal inferior (giro angular)', lobe: 'parietal', ba: '39, 40', lut: [220,60,220], micro: 'association',
    desc: 'Giro angular: leitura, cálculo, cognição semântica e atenção. Hub da rede de modo padrão.' },
  supramarginal: { pt: 'Giro supramarginal', lobe: 'parietal', ba: '40', lut: [80,160,20], micro: 'association',
    desc: 'Processamento fonológico, empatia e praxia (planejamento de gestos).' },
  precuneus: { pt: 'Pré-cúneo', lobe: 'parietal', ba: '7', lut: [160,140,180], micro: 'association',
    desc: 'Imagens mentais, memória episódica autobiográfica e autoconsciência; nó central da rede de modo padrão.' },
  superiortemporal: { pt: 'Giro temporal superior', lobe: 'temporal', ba: '22, 41, 42', lut: [140,220,220], micro: 'association',
    desc: 'Córtex auditivo associativo; no hemisfério dominante contém a área de Wernicke (compreensão da linguagem).' },
  middletemporal: { pt: 'Giro temporal médio', lobe: 'temporal', ba: '21', lut: [160,100,50], micro: 'association',
    desc: 'Memória semântica, reconhecimento de palavras e processamento de movimento visual (área MT/V5 em sua porção posterior).' },
  inferiortemporal: { pt: 'Giro temporal inferior', lobe: 'temporal', ba: '20', lut: [180,40,120], micro: 'association',
    desc: 'Final da via visual ventral ("o quê?"): reconhecimento de objetos e formas complexas.' },
  bankssts: { pt: 'Margens do sulco temporal superior', lobe: 'temporal', ba: '22', lut: [25,100,40], micro: 'association',
    desc: 'Percepção de movimento biológico, olhar e cognição social; integração audiovisual da fala.' },
  fusiform: { pt: 'Giro fusiforme', lobe: 'temporal', ba: '20, 36, 37', lut: [180,220,140], micro: 'association',
    desc: 'Contém a área fusiforme de faces e a área da forma visual das palavras (leitura).' },
  transversetemporal: { pt: 'Giro temporal transverso (de Heschl, A1)', lobe: 'temporal', ba: '41, 42', lut: [150,150,200], micro: 'sensory',
    desc: 'Córtex auditivo primário: mapa tonotópico das frequências sonoras. O koniocórtex granular é a área 41, no centro do giro; em volta dela fica a área 42.' },
  entorhinal: { pt: 'Córtex entorrinal', lobe: 'temporal', ba: '28, 34', lut: [220,20,10], micro: 'entorhinal',
    desc: 'Porta de entrada do hipocampo; contém as células de grade (grid cells) que mapeiam o espaço. Uma das primeiras áreas afetadas na doença de Alzheimer.' },
  parahippocampal: { pt: 'Giro para-hipocampal', lobe: 'temporal', ba: '35, 36; TH, TF', lut: [20,220,60], micro: 'limbic',
    desc: 'Reconhecimento de cenas e lugares, memória contextual. As áreas 35 e 36 são o córtex perirrinal, na parte da frente; atrás fica o córtex para-hipocampal propriamente dito (TH e TF de von Economo).' },
  temporalpole: { pt: 'Polo temporal', lobe: 'temporal', ba: '38', lut: [70,20,170], micro: 'limbic',
    desc: 'Conhecimento semântico sobre pessoas e conceitos, processamento socioemocional.' },
  lateraloccipital: { pt: 'Córtex occipital lateral', lobe: 'occipital', ba: '18, 19', lut: [20,30,140], micro: 'association',
    desc: 'Córtex visual associativo: reconhecimento de formas e objetos (complexo occipital lateral).' },
  lingual: { pt: 'Giro lingual', lobe: 'occipital', ba: '17, 18, 19', lut: [225,140,140], micro: 'association',
    desc: 'Processamento visual de letras, cores e cenas; contém parte do V1 abaixo do sulco calcarino.' },
  cuneus: { pt: 'Cúneo', lobe: 'occipital', ba: '17, 18, 19', lut: [220,20,100], micro: 'association',
    desc: 'Processamento visual básico do campo visual inferior.' },
  pericalcarine: { pt: 'Córtex pericalcarino (visual primário, V1)', lobe: 'occipital', ba: '17', lut: [120,100,60], micro: 'v1',
    desc: 'Córtex visual primário (área estriada). Camada IV extremamente desenvolvida e subdividida, com a estria de Gennari visível a olho nu.' },
  rostralanteriorcingulate: { pt: 'Cíngulo anterior (rostral)', lobe: 'limbic', ba: '24, 32, 33', lut: [80,20,140], micro: 'limbic',
    desc: 'Regulação emocional, humor e avaliação afetiva.' },
  caudalanteriorcingulate: { pt: 'Cíngulo anterior (caudal)', lobe: 'limbic', ba: '24, 32', lut: [125,100,160], micro: 'limbic',
    desc: 'Monitoramento de conflito e de erros, controle cognitivo, motivação; componente afetivo da dor.' },
  posteriorcingulate: { pt: 'Cíngulo posterior', lobe: 'limbic', ba: '23, 24, 31', lut: [220,180,220], micro: 'association',
    desc: 'Nesta divisão do atlas, a metade da frente é córtex do cíngulo médio (área 24), ligado ao movimento e à atenção. A de trás (áreas 23 e 31) é um nó central da rede de modo padrão: pensamento autorreferente, recordação e divagação mental.' },
  isthmuscingulate: { pt: 'Istmo do cíngulo', lobe: 'limbic', ba: '23, 26, 29, 30', lut: [140,20,140], micro: 'limbic',
    desc: 'Inclui o córtex retroesplenial: navegação espacial e memória episódica.' },
  insula: { pt: 'Ínsula', lobe: 'insula', ba: '13 a 16 (numeração do macaco)', lut: [255,192,32], micro: 'limbic',
    desc: 'Interocepção (batimento cardíaco, fome, dor), paladar, nojo e consciência emocional. Oculta no fundo do sulco lateral. A parte da frente quase não tem camada IV; a de trás tem as seis camadas.' },
};

// micro: the tissue drawn by the zoom (PROFILES in micro.js); null: a ventricle, with fluid and no tissue
export const SUBCORTICAL = {
  'Thalamus-Proper': { pt: 'Tálamo', lut: [0,118,14], micro: 'thalamus',
    desc: 'Estação de retransmissão de quase toda informação sensorial (exceto olfato) a caminho do córtex, além de regular sono, vigília e atenção.' },
  'Caudate': { pt: 'Núcleo caudado', lut: [122,186,220], micro: 'striatum',
    desc: 'Parte do estriado (núcleos da base): aprendizado de objetivos, controle de movimentos e cognição. Composto na maior parte (~89% no ser humano) por neurônios espinhosos médios.' },
  'Putamen': { pt: 'Putâmen', lut: [236,13,176], micro: 'striatum',
    desc: 'Estriado sensório-motor: hábitos motores e aprendizagem por reforço. Recebe dopamina da substância negra; afetado na doença de Parkinson.' },
  'Pallidum': { pt: 'Globo pálido', lut: [12,48,255], micro: 'pallidum',
    desc: 'Dois segmentos, reunidos nesta malha. O interno é, com a parte reticulada da substância negra, a saída inibitória (GABAérgica) dos núcleos da base para o tálamo motor; o externo se liga sobretudo ao núcleo subtalâmico e aos outros núcleos da base.' },
  'Hippocampus': { pt: 'Hipocampo', lut: [220,216,20], micro: 'hippocampus',
    desc: 'Formação de novas memórias declarativas e navegação espacial (células de lugar). Arquicórtex de 3 camadas.' },
  'Amygdala': { pt: 'Amígdala', lut: [103,255,255], micro: 'amygdala',
    desc: 'Detecção de ameaças, medo condicionado e atribuição de valor emocional aos estímulos.' },
  'Accumbens-area': { pt: 'Núcleo accumbens', lut: [255,165,0], micro: 'striatum',
    desc: 'Estriado ventral: centro do circuito de recompensa e motivação, alvo da dopamina mesolímbica.' },
  'VentralDC': { pt: 'Diencéfalo ventral', lut: [165,42,42], micro: 'nucleus',
    desc: 'Rótulo do FreeSurfer para um conjunto que a ressonância não separa; o nome engana, porque parte dele é mesencéfalo. Inclui hipotálamo (homeostase, hormônios, fome, temperatura) com os corpos mamilares, núcleo subtalâmico, zona incerta, corpos geniculados, substância negra, núcleo rubro e o pedúnculo cerebral, de substância branca.' },
  'Cerebellum-Cortex': { pt: 'Córtex cerebelar', lut: [230,148,34], micro: 'cerebellum',
    desc: 'Coordenação motora fina, equilíbrio, aprendizagem motora e temporização. Contém cerca de 80% de todos os neurônios do encéfalo (~69 bilhões, quase todos células granulares).' },
  'Cerebellum-White-Matter': { pt: 'Substância branca do cerebelo', lut: [220,248,164], micro: 'whitematter',
    desc: 'Árvore da vida (arbor vitae): fibras de entrada (musgosas e trepadeiras) e saída do cerebelo.' },
  'Lateral-Ventricle': { pt: 'Ventrículo lateral', lut: [120,18,134], micro: null,
    desc: 'Cavidade preenchida por líquido cefalorraquidiano, produzido pelo plexo coroide.' },
  'Inf-Lat-Vent': { pt: 'Corno inferior do ventrículo lateral', lut: [196,58,250], micro: null,
    desc: 'Extensão temporal do ventrículo lateral, adjacente ao hipocampo.' },
  '3rd-Ventricle': { pt: 'Terceiro ventrículo', lut: [204,182,142], micro: null,
    desc: 'Cavidade mediana entre os dois tálamos, ligada ao quarto ventrículo pelo aqueduto cerebral.' },
  '4th-Ventricle': { pt: 'Quarto ventrículo', lut: [42,204,164], micro: null,
    desc: 'Cavidade entre tronco encefálico e cerebelo; drena o líquor para o espaço subaracnóideo.' },
  'Brain-Stem': { pt: 'Tronco encefálico', lut: [119,159,176], micro: 'brainstem',
    desc: 'Mesencéfalo, ponte e bulbo: funções vitais (respiração, ritmo cardíaco), núcleos dos nervos cranianos e tratos ascendentes/descendentes.' },
  'CC_Anterior': { pt: 'Corpo caloso — joelho', lut: [0,0,255], micro: 'whitematter',
    desc: 'Maior comissura do cérebro (~200 milhões de axônios). O joelho conecta os córtices pré-frontais dos dois hemisférios. A malha é uma fatia de ~5 mm na linha média, que o FreeSurfer corta em cinco partes iguais: os limites entre joelho, tronco e esplênio são aproximados.' },
  'CC_Mid_Anterior': { pt: 'Corpo caloso — tronco anterior', lut: [0,0,208], micro: 'whitematter',
    desc: 'Conecta áreas pré-motoras e motoras suplementares dos dois hemisférios.' },
  'CC_Central': { pt: 'Corpo caloso — tronco central', lut: [0,0,160], micro: 'whitematter',
    desc: 'Conecta os córtices motor e somatossensorial dos dois hemisférios.' },
  'CC_Mid_Posterior': { pt: 'Corpo caloso — tronco posterior', lut: [0,0,112], micro: 'whitematter',
    desc: 'Conecta áreas parietais e temporais posteriores.' },
  'CC_Posterior': { pt: 'Corpo caloso — esplênio', lut: [0,0,64], micro: 'whitematter',
    desc: 'Conecta os lobos occipitais e temporais: informação visual entre os hemisférios.' },
};

// the texts in English (i18n.js); keys and colours stay
for (const l of Object.values(LOBES)) l.name = tr(l.name);
for (const r of [...Object.values(CORTEX), ...Object.values(SUBCORTICAL)]) { r.ptName = r.pt; r.pt = tr(r.pt); r.desc = tr(r.desc); }
const HEMI = { L: tr('Hemisfério esquerdo'), R: tr('Hemisfério direito'), mid: tr('Linha média') };

// Parse a mesh name from brain.json ("ctx.lh.precentral", "sub.Left-Putamen") into metadata.
export function describeMesh(name) {
  if (name.startsWith('ctx.')) {
    const [, hemi, key] = name.split('.');
    const r = CORTEX[key];
    return {
      kind: 'cortex', key, hemi: hemi === 'lh' ? 'L' : 'R',
      title: r.pt, titlePt: r.ptName, hemiName: hemi === 'lh' ? HEMI.L : HEMI.R,
      lobe: r.lobe, lobeName: LOBES[r.lobe].name, ba: r.ba, lut: r.lut, desc: r.desc, micro: r.micro,
    };
  }
  let base = name.slice(4);
  let hemi = null;
  if (base.startsWith('Left-')) { hemi = 'L'; base = base.slice(5); }
  else if (base.startsWith('Right-')) { hemi = 'R'; base = base.slice(6); }
  const r = SUBCORTICAL[base] || { pt: base, lut: [180,180,180], desc: '', micro: 'nucleus' };
  return {
    kind: 'sub', key: base, hemi,
    title: r.pt, titlePt: r.ptName, hemiName: hemi === 'L' ? HEMI.L : hemi === 'R' ? HEMI.R : HEMI.mid,
    lobe: 'sub', lobeName: LOBES.sub.name, ba: null, lut: r.lut, desc: r.desc, micro: r.micro,
    isVentricle: /Vent/.test(base), isWhite: /CC_|White/.test(base),
  };
}
