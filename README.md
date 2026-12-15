# BrainZoom — explorador 3D do cérebro humano

Visualizador 3D com zoom contínuo do cérebro inteiro (~15 cm) até a sinapse (~20 nm), cerca de 7
ordens de grandeza. A visita começa na superfície real de um cérebro humano, obtida por
ressonância magnética, atravessa um corte histológico com coloração de Nissl, entra nas camadas e
colunas do córtex e chega aos neurônios, aos espinhos dendríticos e à sinapse em detalhe molecular.

**Abrir no navegador:** <https://userhardt.github.io/BrainZoom/>

## Como executar

Não precisa instalar nada. No Windows, basta dar dois cliques em:

```
iniciar.bat
```

No macOS, dois cliques em:

```
iniciar.command
```

No Linux, no terminal, dentro da pasta do projeto:

```
./iniciar.sh
```

Ou, no PowerShell (Windows):

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1          # abre http://localhost:8080
```

Se a porta 8080 estiver ocupada, o servidor usa a próxima livre (8081, 8082...) e mostra qual escolheu.

Use um navegador com WebGL2, descompactação gzip e Web Workers em módulo (Chrome ou Edge 80+, Firefox 114+, Safari 16.4+). O Three.js (r160) está em
`vendor/` e as malhas do cérebro estão em `data/`, então funciona offline. Abrir o `index.html`
direto do disco (`file://`) não funciona, porque os navegadores bloqueiam módulos ES e `fetch`
nesse modo.

No macOS, na primeira vez, o sistema pode bloquear o `iniciar.command` por ter vindo da internet:
clique nele com o botão direito, escolha "Abrir" e confirme. Se os scripts perderem a permissão de
execução (por exemplo, ao copiar a pasta), rode `chmod +x iniciar.sh iniciar.command` ou use
`bash iniciar.sh`.

## Como o servidor funciona

O aplicativo é só um conjunto de arquivos estáticos (HTML, JavaScript, CSS e dados). Ele precisa
ser servido por HTTP porque os navegadores bloqueiam módulos ES (`import`) e `fetch` em páginas
abertas direto do disco (`file://`). Os scripts de início sobem um servidor HTTP mínimo, com o que
já vem no sistema.

### Windows: `serve.ps1`

Servidor escrito em PowerShell, sem nada para instalar:

1. **`iniciar.bat`** entra na pasta do projeto e chama `serve.ps1` com `-ExecutionPolicy Bypass`,
   que libera a execução só desse script, sem mudar a configuração do Windows. Se o servidor
   falhar, a janela fica aberta para mostrar o erro.
2. **Porta:** usa a classe `HttpListener` do .NET em `http://localhost:8080/`. Se a porta estiver
   ocupada, tenta as 19 seguintes e avisa qual escolheu.
3. **Só nesta máquina:** o endereço é `localhost`, então nenhum outro computador da rede consegue
   acessar.
4. **Navegador:** abre a página automaticamente (`-NoBrowser` desliga isso).
5. **Atendimento:** para cada pedido, converte o caminho da URL num arquivo dentro da pasta do
   projeto (`/` vira `index.html`) e devolve o conteúdo com o tipo certo: `.html`, `.js`, `.css`,
   `.json`, `.bin`, `.gz`, `.png`, `.svg`, `.ico` e `.txt`. Outros tipos vão como binário genérico.
   - Pedidos que tentam sair da pasta (`../`) ou apontam para arquivos inexistentes recebem 404.
   - O cabeçalho `Cache-Control: no-cache` faz o navegador sempre buscar a versão atual dos
     arquivos depois de uma edição, sem precisar limpar o cache.
   - Um erro num pedido (por exemplo, o navegador cancelou o download de `data/brain.mesh.gz`) não
     derruba o servidor.
6. **Parar:** `Ctrl+C` ou fechar a janela do PowerShell.

Opções: `serve.ps1 -Port 9000` escolhe outra porta inicial; `serve.ps1 -NoBrowser` não abre o
navegador.

### Linux e macOS: `iniciar.sh`

1. **`iniciar.command`** (macOS) só chama o `iniciar.sh`. O Finder abre arquivos `.command` no
   Terminal, por isso basta dar dois cliques.
2. **Porta:** a mesma regra do Windows: começa em 8080 e, se estiver ocupada, tenta as 19 seguintes.
3. **Servidor:** usa o módulo `http.server` do Python 3, que já vem no Linux e no macOS, ajustado
   para se comportar como o `serve.ps1`: só `127.0.0.1`, `Cache-Control: no-cache`, os mesmos tipos
   de arquivo, 404 para pastas e caminhos fora do projeto, e um pedido com erro não derruba o
   servidor.
   - Sem Python 3, tenta, nesta ordem, o Ruby, o PHP e o BusyBox (sem o `no-cache`).
   - No macOS sem as ferramentas de linha de comando da Apple, o `python3` do sistema é só um
     atalho para o instalador. O script percebe isso e passa para o Ruby, que o macOS ainda inclui.
4. **Navegador:** abre a página com `open` (macOS) ou `xdg-open` (Linux).
5. **Parar:** `Ctrl+C` ou fechar o Terminal.

Opções: `./iniciar.sh -p 9000` escolhe outra porta inicial; `./iniciar.sh -n` não abre o
navegador; `./iniciar.sh --ajuda` mostra as opções.

Qualquer outro servidor estático também funciona, por exemplo `python3 -m http.server` ou
`npx serve`, desde que seja aberto na pasta do projeto.

## Níveis de escala

O zoom é um só, contínuo, sem troca de cena. Funciona como um atlas histológico (no estilo do
brainmaps.org): ao se aproximar do córtex, a vista se inclina até ficar de frente para um corte que
atravessa o cérebro real naquele ponto. A face do corte aparece corada por Nissl e, conforme o zoom
avança, mostra primeiro a faixa do córtex, depois as camadas, as minicolunas e os corpos celulares,
e por fim os neurônios completos em 3D.

| Nível | Escala | Conteúdo | Base |
|---|---|---|---|
| Cérebro inteiro / regiões | 30 cm a 1 cm | Superfície pial real, 68 regiões corticais (atlas Desikan-Killiany) e 32 malhas de estruturas subcorticais (tálamo, núcleos da base, hipocampo, amígdala, cerebelo, tronco, ventrículos, corpo caloso) | Ressonância de um cérebro real (FreeSurfer) |
| Corte histológico | 2 cm a 1 mm | Plano de corte que segue o contorno real dos giros e sulcos. A coloração de Nissl é gerada na GPU: córtex com as camadas do tipo de tecido local, substância branca pálida, núcleos subcorticais e ventrículos | Malhas reais + shader procedural |
| Camadas e colunas | 3 mm a 0,4 mm | Corpos celulares em minicolunas (~35 µm), núcleo e nucléolo visíveis, glia e vasos. Por cima, como numa coloração de Golgi, uma amostra de neurônios completos aparece aos poucos | Modelo procedural baseado em histologia |
| Neurônio | 300 µm a 30 µm | Neurônio em foco em 3D: soma, dendritos afunilados, axônio | Procedural |
| Dendrito e espinhos | 30 µm a 2 µm | Espinhos dendríticos (~1/µm) e botões pré-sinápticos | Procedural |
| Sinapse | 2 µm a 50 nm | Axônio amielínico com botões em passagem (*en passant*), espinho em cogumelo com pescoço fino e dendrito com outros espinhos (fino, cogumelo, atarracado, filopódio) e mitocôndrias, todos com contorno orgânico contínuo. Membranas em bicamada lipídica, vesículas com glutamato, mitocôndrias com cristas, microtúbulos, actina, aparelho do espinho; zona ativa com canais de Ca²⁺, SNAREs, sinaptotagmina; receptores AMPA/NMDA (com bloqueio por Mg²⁺) e mGluR, PSD-95/Homer/Shank, CaMKII, neurexina–neuroligina, astrócito com transportadores EAAT. Ciclo animado em 7 etapas: potencial de ação, entrada de Ca²⁺, fusão em Ω, difusão, abertura dos receptores e PPSE, recaptação, endocitose por clatrina | Procedural |

O tecido mostrado depende de onde você mergulha:

- **Giro pré-central / paracentral** → córtex motor agranular com células de Betz
- **Pós-central, Heschl** → koniocórtex sensorial (camada IV espessa)
- **Pericalcarino** → V1 com a estria de Gennari
- **Demais áreas corticais** → isocórtex associativo de 6 camadas
- **Cerebelo** → folium (camada molecular, camada de Purkinje, camada granular, fibras paralelas)
- **Hipocampo** → CA1
- **Caudado, putâmen, accumbens** → estriado com neurônios espinhosos médios
- **Tálamo** → neurônios de relé
- **Outros núcleos** → neurônios multipolares
- **Corpo caloso, substância branca do cerebelo, ventrículos** → só axônios mielinizados e glia. Não há sinapses aí, então o zoom para nesse nível.

## Controles

- **Roda do mouse / pinça**: zoom em direção ao cursor. Perto do córtex, a vista se inclina e o corte aparece. Continuar dando zoom mostra as camadas, as colunas, os neurônios, os espinhos e a sinapse.
- **Arrastar**: girar. **Botão direito ou Shift + arrastar**: mover. **Dois dedos** (toque): afastar ou juntar aproxima e afasta em torno do ponto entre eles; mover os dois juntos arrasta a vista, como num mapa.
- **Clique**: mostra informações da estrutura ou do tipo celular. **Duplo clique**: aproxima.
- **Barra lateral de níveis**: voa até o nível escolhido.
- **Busca**: digite o nome de uma estrutura, com ou sem acentos (ex.: "cortex motor", "pos-central"). O nome do FreeSurfer em inglês também funciona (ex.: `precentral`, `Hippocampus`).
- **Viagem guiada**: faz o percurso automático do cérebro até a sinapse. Durante a viagem o botão vira **■ Parar viagem**; **Esc**, arrastar ou usar a roda do mouse também a interrompem.
- **Nível do cérebro**: cores (natural, regiões FreeSurfer, lobos), transparência do córtex, mostrar/ocultar cada hemisfério ou as estruturas subcorticais, cortes sagital, coronal e axial.
- **Nível da sinapse**: botão para disparar um potencial de ação; **espaço** faz o mesmo.
- **Dados e fontes** (barra superior): origem de cada dado e bibliografia, como nas seções abaixo.
- **Copiar link** (barra superior): copia um link que reabre a vista atual em qualquer nível, do cérebro inteiro à sinapse, com a estrutura selecionada, as cores, os hemisférios visíveis, a transparência e o corte. Abaixo da superfície, o link desce até o corte e monta o mesmo bloco de tecido; como os modelos procedurais usam sementes fixas, voltam os mesmos neurônios.
- **Leitores de tela**: um aviso discreto lê, quando a vista se acomoda, o nível de zoom e um resumo do painel (estrutura, tecido ou célula selecionada), sem ler o painel inteiro a cada mudança. O nível atual fica marcado na barra de níveis.
- **Celular e telas pequenas** (até 900 px de largura ou 560 px de altura): a barra de níveis mostra só o nível atual e abre a lista ao toque; os controles do cérebro ficam atrás de **⚙ Controles**; **Dados e fontes** e **Copiar link** ficam no menu **⋯**; o painel de informações fica embaixo e pode ser recolhido até o título (**▾**/**▴**; no celular ele já começa recolhido). Tocar fora de um menu ou **Esc** o fecha. Se o aparelho não sustenta a animação, o aplicativo desenha com menos pixels: mede o tempo dos quadros e, abaixo de ~38 quadros por segundo, baixa a resolução em degraus (de 2 até 1 pixel por pixel da tela).
- **Reduzir movimento** (configuração do sistema): a sinapse só dispara quando pedido, os impulsos dos neurônios ficam parados, os voos ficam mais curtos e o logo do carregamento não pulsa.

## Testes

A pasta `tests/` tem testes que abrem o aplicativo num Chromium sem janela (Playwright), com WebGL
por software. Eles conferem:

- **Carregamento:** as 100 malhas chegam completas, com 506.143 vértices e 890.432 triângulos.
- **Viagem guiada:** vai do cérebro inteiro até a sinapse, monta o bloco de tecido do córtex motor,
  mergulha num espinho dendrítico e, no fim, o botão volta a "▶ Viagem guiada".
- **Botão de nível "Sinapse":** chega à sinapse pelo mesmo caminho.
- **Busca:** "pos central", sem acento nem hífen, acha e seleciona o giro pós-central.
- **Link da vista:** um link copiado na sinapse, aberto numa página nova, volta ao mesmo bloco de
  tecido e ao mesmo espinho dendrítico, com o zoom e o ponto em foco iguais.
- **Celular (390 × 760):** nenhum painel cobre outro nem sai da tela, com o painel recolhido ou
  aberto, e a lista de níveis e o menu **⋯** abrem e fecham.
- **Dois dedos:** afastar os dedos aproxima, e movê-los juntos arrasta a vista na mesma medida.
- **Seleção rápida:** a seleção por raio (índice de blocos de triângulos) acha a mesma estrutura, no
  mesmo ponto, que a do three.js, que testa os triângulos um a um.
- **Reduzir movimento:** com a preferência ligada, a sinapse não dispara sozinha.
- **Janela "Dados e fontes":** o foco entra nela, o Tab não sai dela e o Esc devolve o foco ao botão.

Qualquer erro de script ou mensagem de erro no console reprova o teste. A viagem e o voo usam o
modo de simulação do aplicativo (`?debug&sim=tour`, `?debug&sim=level&to=6`): a lógica real de
cada quadro roda a 60 passos por segundo sem desenhar, então o teste leva segundos e não depende
da placa de vídeo.

O GitHub Actions roda os testes a cada envio e pull request (`.github/workflows/testes.yml`) e
também confere se a janela "Dados e fontes" do `index.html` está em dia com este README (veja
`tools/build-sources.ps1` abaixo). Para rodar os testes localmente, com Node.js e Python 3 instalados:

```
cd tests
npm install
npx playwright install chromium
npx playwright test
```

## Dados: malhas reais do cérebro

`data/brain.mesh.gz` guarda a geometria 3D de um cérebro humano real: 100 malhas de triângulos, com
cerca de 506 mil vértices e 890 mil triângulos (3,4 MB compactados; 8,4 MB depois de descompactar).

- **68 malhas do córtex:** a superfície pial dividida nas 34 regiões do atlas Desikan-Killiany, em
  cada hemisfério.
- **32 malhas subcorticais:** tálamo, caudado, putâmen, pálido, accumbens, hipocampo, amígdala e
  diencéfalo ventral, nos dois lados; córtex e substância branca do cerebelo; ventrículos laterais,
  3º e 4º ventrículos e cornos temporais; tronco encefálico; corpo caloso, dividido em 5 partes.

O cérebro inteiro mede cerca de 139 × 170 × 124 mm.

**Formato:** as posições dos vértices são inteiros em centésimos de milímetro (precisão de
0,01 mm, muito acima da resolução da ressonância, de ~1 mm). Os índices dos triângulos apontam para
esses vértices. Dentro do gzip, para cada malha em sequência, vêm primeiro as posições (todos os x,
depois todos os y, depois todos os z) e depois os índices. Cada valor é guardado como a diferença
para o anterior, em 16 bits sem sinal (codificação *zigzag*: 0, −1, 1, −2… viram 0, 1, 2, 3…).
Primeiro vêm todos os bytes baixos do bloco, depois todos os altos. Vértices e índices vizinhos são
próximos, então as diferenças são pequenas e quase todos os bytes altos são 0. Assim o gzip reduz
8,4 MB para 3,4 MB; só com gzip, o binário cairia para 5,8 MB. A compressão não perde nada: o
navegador descompacta o arquivo (`DecompressionStream`) e refaz exatamente os mesmos números.
`data/brain.json` é o índice: arquivo e formato, tamanhos compactado e descompactado, e, para cada
malha, o nome (`ctx.lh.precentral`, `sub.Left-Hippocampus`…), o número de vértices e de índices, a
caixa envolvente em mm, a escala e o crédito da fonte.

**Como é gerado:** `tools/convert-meshes.ps1` lê os arquivos OBJ do *Brain for Blender*, que são
texto puro. As linhas `v x y z` viram vértices (multiplicados por 100 e arredondados) e as linhas
`f a b c` viram triângulos. As malhas `*.unknown.obj` (áreas sem região do atlas) são descartadas.
O conversor é um trecho de C# que o próprio PowerShell compila. Ele grava um binário intermediário
(`data/brain.bin`) e chama `tools/compress-brain.ps1`, que gera `data/brain.mesh.gz`. Antes de gravar,
o compressor descompacta o resultado e confere cada valor com o binário. Depois o binário
intermediário é apagado; a opção `-KeepBin` o mantém. A geometria não é editada, só muda de formato.

Para regenerar `data/`, baixe `pial_DK_obj.tar.bz2` e `subcortical_obj.tar.bz2` em
<https://brainder.org/research/brain-for-blender/>, extraia os dois e rode:

```powershell
powershell -File tools\convert-meshes.ps1 -CortexDir <pasta pial_DK_obj> -SubDir <pasta subcortical_obj>
```

## Precisão

**Real (das malhas):** a forma e a posição de todo o córtex e das estruturas subcorticais, a
divisão do córtex em 68 regiões, os giros e sulcos que o corte histológico acompanha e as
dimensões do cérebro.

**Modelado:**
- *Corte histológico.* A coloração de Nissl é gerada por um shader a partir das malhas; não são
  imagens de lâminas reais. A superfície do córtex não tem a parede medial (a região sem área no atlas
  é descartada pelo FreeSurfer), então o lado de dentro do cérebro é decidido pelo número de
  enrolamento da superfície, que continua correto mesmo com esse buraco.
  As colunas de células seguem a distância ao longo da pia, por isso ficam perpendiculares à
  superfície em todo o giro.
- *Superfície de perto.* As malhas têm resolução de ~1 mm. Abaixo de alguns centésimos de
  milímetro por pixel, um shader acrescenta à superfície do córtex um relevo fino e uma rede de
  pequenos vasos da pia-máter, para ela não parecer borrada; esse detalhe é ilustrativo, não vem
  dos dados.
- *Camadas, células e sinapse.* Os níveis micro e nano são modelos procedurais, não reconstruções
  de um tecido específico. Espessuras de camadas, tamanhos (soma, espinho ~1 µm, vesícula ~40 nm,
  fenda ~20 nm), densidades relativas e a organização (fibras paralelas perpendiculares às árvores
  de Purkinje, células candelabro no segmento inicial, Martinotti projetando para a camada I etc.)
  seguem valores típicos da histologia. Como numa coloração de Golgi, só uma pequena amostra dos
  neurônios aparece completa.
- *Tipo de tecido de cada região* (lista em "Níveis de escala"): escolhido pela região do atlas,
  sem medir a citoarquitetura deste cérebro.
- *Metadados das regiões.* Nomes em português, funções e áreas de Brodmann foram escritos a partir
  de conhecimento geral de neuroanatomia; a correspondência com Brodmann é aproximada.

## Estrutura

```
index.html, style.css     interface e aba "Dados e fontes"
favicon.svg               ícone da aba do navegador
og-image.png              imagem da pré-visualização do link (1200 × 630), feita por tools/og-card.html
src/main.js               vista única em mm (float64), referenciais de cada escala, inclinação e corte automáticos, voos, UI; só redesenha quando algo muda
src/brain.js              cena macro (mm): malhas reais, sombreamento de sulcos, seleção, cortes
src/section.js            corte histológico: shader da coloração de Nissl e consulta do tecido sob um ponto
src/section-worker.js     fatia das malhas reais e grade de aceleração, num Web Worker (o zoom não trava)
src/micro.js              cena micro (µm): perfis de tecido, tipos celulares, neurônio em foco
src/morph.js              geração procedural de morfologias, shaders de neuritos/pontos, tubos
src/synapse.js            cena nano (nm): sinapse e animação da transmissão
src/cellshape.js          superfícies orgânicas das células (campos de distância + surface nets)
src/regions.js            metadados anatômicos (nomes em português, funções, áreas de Brodmann)
data/brain.mesh.gz|json   malhas compactadas (3,4 MB) e índice
data/LICENSE-meshes.txt   licença das malhas (CC BY-SA 3.0)
tools/convert-meshes.ps1  conversor OBJ → binário → brain.mesh.gz
tools/compress-brain.ps1  compressor sem perdas do binário (diferenças + gzip), com verificação
tools/build-sources.ps1   copia "Origem dos dados" e "Bibliografia" deste README para a janela "Dados e fontes"
tools/og-card.html        cartão de pré-visualização do link (fotografado num navegador sem janela)
vendor/three/             Three.js r160 (MIT)
iniciar.bat, serve.ps1    servidor local (Windows)
iniciar.sh                servidor local (Linux e macOS)
iniciar.command           atalho de dois cliques para o macOS
tests/                    testes de navegador (Playwright): carregamento, viagem, sinapse, busca, link, celular, toque, acessibilidade

.github/workflows/        roda os testes no GitHub Actions a cada envio
LICENSE.txt               licença MIT do código
```

Links de vista (botão "Copiar link") ficam depois do `#`: `T` é o ponto em foco (mm), `L` o zoom, `o` os ângulos da órbita, `n` a normal da superfície, `b`, `k` e `bm` o bloco de tecido, e `sel`, `cor`, `ver`, `op` e `corte` os controles do cérebro. Colar um link na mesma aba também funciona.

URLs de depuração: `?L=-2.8&at=ctx.lh.precentral&depth=1.7` vai direto a um nível de zoom (log10
do campo de visão em metros) sobre uma estrutura, `depth` em mm abaixo da superfície.
`?level=0..6` voa até um nível, `?tour` inicia a viagem guiada e `?clip=cor&pos=0.1` liga um corte.

As seções "Origem dos dados" e "Bibliografia" abaixo também aparecem no aplicativo, na janela
"Dados e fontes". Edite-as só aqui e rode `tools/build-sources.ps1`, que reescreve o trecho
correspondente do `index.html` (o CI reprova o envio se os dois estiverem diferentes).

## Origem dos dados


| Dado | Origem | Como entrou no projeto | Onde é usado |
|---|---|---|---|
| Malhas 3D: superfície pial com 68 regiões corticais e 32 estruturas subcorticais (~506 mil vértices, ~890 mil triângulos) | *Brain for Blender*, Anderson M. Winkler (brainder.org): arquivos `pial_DK_obj.tar.bz2` e `subcortical_obj.tar.bz2`. Um único cérebro real, com média de 12 aquisições de ressonância processadas no FreeSurfer | `tools/convert-meshes.ps1` e `tools/compress-brain.ps1` convertem os OBJ em binário compacto e o compactam sem perdas, sem editar a geometria → `data/brain.mesh.gz` e `data/brain.json` | Cérebro inteiro, regiões, cortes, corte histológico |
| Divisão do córtex em 34 regiões por hemisfério | Atlas Desikan-Killiany, aplicado pelo FreeSurfer (já vem nas malhas) | Nomes das malhas | Regiões, cores, busca |
| Estruturas subcorticais (tálamo, núcleos da base, hipocampo, amígdala, cerebelo, tronco, ventrículos, corpo caloso) | Segmentação automática do FreeSurfer (`aseg`), já nas malhas | Nomes das malhas | Estruturas internas, busca |
| Nomes em português, lobos, áreas de Brodmann, descrições e funções | Escritos para este projeto a partir de conhecimento geral de neuroanatomia. A correspondência entre as regiões Desikan-Killiany e as áreas de Brodmann é aproximada | `src/regions.js` | Painel de informações, busca |
| Corte histológico com coloração de Nissl | Gerado na GPU por um shader procedural a partir das malhas. Não são imagens de lâminas reais. O estilo visual se inspira no brainmaps.org, mas nenhum dado de lá foi usado | `src/section.js`, `src/section-worker.js` | Nível do corte histológico |
| Camadas, minicolunas, neurônios, espinhos dendríticos e sinapse | **Modelos procedurais.** Os valores (espessura das camadas, minicolunas de ~35 µm, ~1 espinho/µm, espinho de ~1 µm, vesícula de ~40 nm, fenda de ~20 nm, componentes moleculares e etapas da transmissão) seguem valores típicos da neuro-histologia, escritos a partir de conhecimento geral. Nenhum tecido específico foi reconstruído e nenhuma fonte foi consultada valor a valor durante a criação | `src/micro.js`, `src/morph.js`, `src/synapse.js`, `src/cellshape.js` | Níveis micro e nano |

**Software:** Three.js r160 (MIT), incluído em `vendor/three/`.

## Bibliografia

### Fontes dos dados

- Winkler, A. M. *Brain for Blender*. brainder.org. <https://brainder.org/research/brain-for-blender/>
  (licença CC BY-SA 3.0; aviso em `data/LICENSE-meshes.txt`).
- Fischl, B. FreeSurfer. *NeuroImage*, 62(2), 774–781, 2012.
- Desikan, R. S.; Ségonne, F.; Fischl, B. et al. An automated labeling system for subdividing the
  human cerebral cortex on MRI scans into gyral based regions of interest. *NeuroImage*, 31(3),
  968–980, 2006.
- Fischl, B.; Salat, D. H.; Busa, E. et al. Whole brain segmentation: automated labeling of
  neuroanatomical structures in the human brain. *Neuron*, 33(3), 341–355, 2002.
- Brodmann, K. *Vergleichende Lokalisationslehre der Grosshirnrinde*. Leipzig: J. A. Barth, 1909.

### Para conferir os modelos procedurais

Estas obras não foram consultadas durante a criação. São referências clássicas onde os valores dos
modelos micro e nano podem ser conferidos:

- Kandel, E. R.; Koester, J. D.; Mack, S. H.; Siegelbaum, S. A. (orgs.). *Principles of Neural
  Science*. 6. ed. McGraw-Hill, 2021.
- Peters, A.; Palay, S. L.; Webster, H. deF. *The Fine Structure of the Nervous System*. 3. ed.
  Oxford University Press, 1991.
- Mountcastle, V. B. The columnar organization of the neocortex. *Brain*, 120(4), 701–722, 1997.
- Harris, K. M.; Kater, S. B. Dendritic spines: cellular specializations imparting both stability
  and flexibility to synaptic function. *Annual Review of Neuroscience*, 17, 341–371, 1994.
- Südhof, T. C. Neurotransmitter release: the last millisecond in the life of a synaptic vesicle.
  *Neuron*, 80(3), 675–690, 2013.

### Inspiração visual

- brainmaps.org: atlas de lâminas histológicas de alta resolução. Só o estilo de navegação serviu de
  inspiração; nenhum dado foi usado.

## Licença

Desenvolvido por Daniel Hardt Lima • Coautoria: Claude Opus 5.5  
<https://github.com/userhardt>

O código e os textos originais deste projeto estão sob a **licença MIT** (`LICENSE.txt`). Ela não
cobre os dados descritos abaixo nem o Three.js (`vendor/three/LICENSE`, MIT).

### Licença dos dados

As malhas do *Brain for Blender* são de Anderson M. Winkler, liberadas sob a licença **Creative
Commons Atribuição-CompartilhaIgual 3.0** (CC BY-SA 3.0). `data/brain.mesh.gz` e `data/brain.json` são
obras derivadas e seguem a mesma licença: quem redistribuir esses arquivos, modificados ou não, deve
dar o crédito, manter o aviso de `data/LICENSE-meshes.txt` e usar a mesma licença. Essa licença
permite uso comercial. O crédito aparece também no rodapé, no canto inferior direito do aplicativo,
e a origem de cada dado está em "Origem dos dados", acima, e na aba "Dados e fontes" do aplicativo.
