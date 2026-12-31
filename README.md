# Brain Zoom — explorador 3D do cérebro humano

[English version](README.en.md)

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

### Contagem de visitas

A última linha do `index.html` carrega o Cloudflare Web Analytics
(`static.cloudflareinsights.com/beacon.min.js`), que conta as visitas à página publicada. É o único
arquivo que o aplicativo busca fora da própria pasta, e sem internet tudo funciona do mesmo jeito. Quem
publicar uma cópia deve apagar essa linha ou trocar o código (`token`) pelo seu.

## Níveis de escala

O zoom é um só, contínuo, sem troca de cena. Funciona como um atlas histológico (no estilo do
brainmaps.org): ao se aproximar do córtex, a vista se inclina até ficar de frente para um corte que
atravessa o cérebro real naquele ponto. A face do corte aparece corada por Nissl e, conforme o zoom
avança, mostra primeiro a faixa do córtex, depois as camadas, as minicolunas e os corpos celulares,
e por fim os neurônios completos em 3D.

| Nível | Escala | Conteúdo | Base |
|---|---|---|---|
| Cérebro inteiro / regiões | 30 cm a 1 cm | Superfície pial real, 68 regiões corticais (atlas Desikan-Killiany) e 32 malhas de estruturas subcorticais (tálamo, núcleos da base, hipocampo, amígdala, cerebelo, tronco, ventrículos, corpo caloso), mais 25 malhas de núcleos do tronco encefálico e do subtálamo, trazidas de dois atlas. No cerebelo, folhas e fissuras principais desenhadas por shader sobre a malha | Ressonância de um cérebro real (FreeSurfer); folhas do cerebelo procedurais |
| Corte histológico | 2 cm a 1 mm | Plano de corte que segue o contorno real dos giros e sulcos, com a espessura do córtex deste cérebro em cada ponto. A coloração de Nissl é gerada na GPU: córtex com as camadas do tipo de tecido local, substância branca pálida, hipocampo e cerebelo com as suas camadas (no cerebelo, também as folhas), núcleos subcorticais e ventrículos | Malhas reais + shader procedural |
| Camadas e colunas | 3 mm a 0,4 mm | Corpos celulares em minicolunas (~40 µm), núcleo e nucléolo visíveis, glia e vasos. Por cima, como numa coloração de Golgi, uma amostra de neurônios completos aparece aos poucos, uma célula de cada vez | Modelo procedural baseado em histologia |
| Neurônio | 300 µm a 30 µm | Neurônio em foco em 3D: soma, dendritos afunilados, axônio com segmento inicial e bainha de mielina | Procedural |
| Dendrito e espinhos | 30 µm a 2 µm | Espinhos dendríticos (~1/µm) de formas variadas, sorteadas de um contínuo medido em espinhos humanos (pescoços curtos e longos, cabeças pequenas e grandes, alguns atarracados, ramificados e filopódios), cada um com o botão em passagem (*en passant*) de um axônio fino; superfície do dendrito irregular perto do espinho em foco | Procedural |
| Sinapse | 2 µm a 50 nm | Axônio amielínico com botões em passagem (*en passant*), espinho em cogumelo com pescoço fino e dendrito com outros espinhos (fino, cogumelo, atarracado, filopódio) e mitocôndrias, todos com contorno orgânico contínuo. Membranas em bicamada lipídica, vesículas com glutamato, mitocôndrias com cristas, microtúbulos, actina, aparelho do espinho; zona ativa com canais de Ca²⁺, SNAREs, sinaptotagmina; receptores AMPA/NMDA (com bloqueio por Mg²⁺) e mGluR, PSD-95/Homer/Shank, CaMKII, neurexina–neuroligina, astrócito com transportadores EAAT. Ciclo animado em 7 etapas: potencial de ação, entrada de Ca²⁺, fusão em Ω, difusão, abertura dos receptores e PPSE, recaptação, endocitose por clatrina. O tálamo, o globo pálido e a substância negra têm cenas próprias, sobre o tronco do dendrito | Procedural |

O tecido mostrado depende de onde você mergulha:

- **Giro pré-central** → córtex motor primário (área 4), agranular e com células de Betz, na parede do
  sulco central e, perto da linha média, também em parte da coroa do giro; o resto do giro é córtex
  pré-motor (área 6), sem células de Betz
- **Frontal médio caudal e parte de trás do frontal superior** → córtex pré-motor
- **Lóbulo paracentral** → córtex motor primário na frente, sensorial atrás
- **Pós-central** → koniocórtex sensorial (área 3b, camada IV espessa) na parede do sulco central;
  isocórtex de 6 camadas na coroa e atrás dela (áreas 1 e 2)
- **Heschl** → koniocórtex sensorial
- **Pericalcarino** → V1 com a estria de Gennari
- **Cíngulo anterior e médio, istmo do cíngulo, parte da frente da ínsula, parte de trás do
  orbitofrontal, polo temporal e giro para-hipocampal** → córtex límbico, sem camada IV ou só com um
  esboço dela
- **Entorrinal** → ilhas de células na camada II e lamina dissecans no lugar da camada IV
- **Demais áreas corticais** → isocórtex associativo de 6 camadas
- **Cerebelo** → folium (camada molecular, camada de Purkinje, camada granular, fibras paralelas)
- **Hipocampo** → CA1 humano, da superfície do ventrículo para dentro: álveo, estratos oriens, piramidal, radiado e lacunoso-molecular. No corte, também o subículo, o CA2, o CA3 e o giro denteado, em posições esquemáticas
- **Caudado, putâmen, accumbens** → estriado com neurônios espinhosos médios
- **Tálamo** → neurônios de relé
- **Amígdala** → complexo basolateral, com neurônios espinhosos parecidos com piramidais
- **Globo pálido** → neurônios grandes, quase sem espinhos, entre feixes de mielina
- **Núcleos do mesencéfalo, da ponte e do subtálamo** → tecido próprio: substância negra compacta (dopamina, com neuromelanina) e reticulada (GABA), área tegmental ventral, núcleo rubro, núcleo subtalâmico, substância cinzenta periaquedutal, núcleos da rafe (serotonina), locus cerúleo (noradrenalina), núcleos pedunculopontino e laterodorsal (acetilcolina), complexo parabraquial e formação reticular
- **Resto do tronco encefálico e do diencéfalo ventral** → neurônios multipolares, um tecido médio que não representa um núcleo em particular
- **Corpo caloso, substância branca do cerebelo** → só axônios mielinizados e glia. Não há sinapses aí, então o zoom para nesse nível.
- **Ventrículos** → líquido cefalorraquidiano, sem tecido nervoso: não há mergulho até as células.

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
- **English** (barra superior): a mesma página em inglês, na mesma vista; o botão vira **Português** para voltar. A escolha fica guardada no navegador, e `?lang=en` ou `?lang=pt` no endereço também a definem.
- **Copiar link** (barra superior): copia um link que reabre a vista atual em qualquer nível, do cérebro inteiro à sinapse, com a estrutura selecionada, as cores, os hemisférios visíveis, a transparência e o corte. Abaixo da superfície, o link desce até o corte e monta o mesmo bloco de tecido; como os modelos procedurais usam sementes fixas, voltam os mesmos neurônios.
- **Leitores de tela**: um aviso discreto lê, quando a vista se acomoda, o nível de zoom e um resumo do painel (estrutura, tecido ou célula selecionada), sem ler o painel inteiro a cada mudança. O nível atual fica marcado na barra de níveis.
- **Celular e telas pequenas** (até 900 px de largura ou 560 px de altura): a barra de níveis mostra só o nível atual e abre a lista ao toque; os controles do cérebro ficam atrás de **⚙ Controles**; **Dados e fontes**, **Copiar link** e **English** ficam no menu **⋯**; o painel de informações fica embaixo e pode ser recolhido até o título (**▾**/**▴**; no celular ele já começa recolhido). Tocar fora de um menu ou **Esc** o fecha. Se o aparelho não sustenta a animação, o aplicativo desenha com menos pixels: mede o tempo dos quadros e, abaixo de ~38 quadros por segundo, baixa a resolução em degraus (de 2 até 1 pixel por pixel da tela).
- **Reduzir movimento** (configuração do sistema): a sinapse só dispara quando pedido, os impulsos dos neurônios ficam parados, os voos ficam mais curtos e o logo do carregamento não pulsa.

## Testes

A pasta `tests/` tem testes que abrem o aplicativo num Chromium sem janela (Playwright), com WebGL
por software. Eles conferem:

- **Carregamento:** as 125 malhas chegam completas, com 535.253 vértices e 948.632 triângulos; sem o arquivo
  dos núcleos do tronco encefálico, o resto abre e funciona.
- **Viagem guiada:** vai do cérebro inteiro até a sinapse, monta o bloco de tecido do córtex motor,
  mergulha num espinho dendrítico e, no fim, o botão volta a "▶ Viagem guiada".
- **Botão de nível "Sinapse":** chega à sinapse pelo mesmo caminho.
- **Busca:** "pos central", sem acento nem hífen, acha e seleciona o giro pós-central. O nome que
  começa com o texto digitado vem primeiro ("ventrículo lateral" não abre o corno inferior), e os outros
  achados aparecem no painel.
- **Corte:** em sete cortes nos três eixos, nenhuma célula da grade é pintada como de uma estrutura em que não
  está, os contornos do córtex só têm pontas soltas na parede medial e a superfície branca está presente.
- **Tipo de córtex:** área 4 só no pré-central e no lóbulo paracentral, sempre com córtex pré-motor no resto do
  pré-central; pós-central com 3b e isocórtex; entorrinal e V1 inteiros.
- **Corte do estriado:** entre os neurônios médios aparecem os interneurônios colinérgicos gigantes, contados numa
  foto da tela.
- **Link da vista:** um link copiado na sinapse, aberto numa página nova, volta ao mesmo bloco de
  tecido e ao mesmo espinho dendrítico, com o zoom e o ponto em foco iguais. Um link antigo, sem versão nem espessura,
  chega ao tecido do mesmo lugar.
- **Celular (390 × 760):** nenhum painel cobre outro nem sai da tela, com o painel recolhido ou
  aberto, e a lista de níveis e o menu **⋯** abrem e fecham.
- **Dois dedos:** afastar os dedos aproxima, e movê-los juntos arrasta a vista na mesma medida.
- **Seleção rápida:** a seleção por raio (índice de blocos de triângulos) acha a mesma estrutura, no
  mesmo ponto, que a do three.js, que testa os triângulos um a um.
- **Mergulho em cada estrutura:** "Mergulhar nesta região" chega ao tecido da própria estrutura nas 119
  que têm tecido; os ventrículos não têm o botão, e o diencéfalo ventral não conta como ventrículo.
- **Núcleos do tronco encefálico:** ficam escondidos até que se escolha o tronco, o diencéfalo ventral ou um
  deles; o painel diz de que atlas vêm; e o corte, no meio de cada um, acha o próprio núcleo.
- **Cenas próprias de sinapse:** no globo pálido, no tálamo e na substância negra reticulada, o zoom chega à cena
  do tecido, todas as etapas passam, os receptores abrem e o link da vista reabre a mesma cena.
- **Blocos de tecido:** o espinho do mergulho fica num dendrito da espessura do da cena da sinapse, em
  todos os tecidos, as moléculas ficam no tamanho real (escala 1), a sinapse do cerebelo não tem NMDA, as células
  de Betz ficam só na camada Vb e as camadas do hipocampo têm a ordem e as espessuras do CA1 humano.
- **Reduzir movimento:** com a preferência ligada, a sinapse não dispara sozinha.
- **Janela "Dados e fontes":** o foco entra nela, o Tab não sai dela e o Esc devolve o foco ao botão.
- **Em inglês (`?lang=en`):** em nenhum nível sobra texto em português na tela, e nenhum texto ficou sem tradução; os dados (regiões, tecidos, tipos celulares, etapas da sinapse) estão todos traduzidos; a janela de fontes vem do `README.en.md`; a busca aceita nomes nos dois idiomas; e o botão do idioma recarrega a página na mesma vista.

Qualquer erro de script ou mensagem de erro no console reprova o teste. A viagem e o voo usam o
modo de simulação do aplicativo (`?debug&sim=tour`, `?debug&sim=level&to=6`): a lógica real de
cada quadro roda a 60 passos por segundo sem desenhar, então o teste leva segundos e não depende
da placa de vídeo.

O GitHub Actions roda os testes a cada envio e pull request (`.github/workflows/testes.yml`),
divididos em três partes simultâneas, e também confere se a janela "Dados e fontes" está em dia com os dois README, em português e em inglês (veja
`tools/build-sources.ps1` abaixo). Para rodar os testes localmente, com o Node.js instalado (o servidor dos testes, `tests/servidor.mjs`, é em Node):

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

`data/nuclei.mesh.gz` (0,2 MB) guarda 25 núcleos que a segmentação do FreeSurfer não separa, com 29.110
vértices e 58.200 triângulos: substância negra compacta e reticulada, área tegmental ventral, núcleo rubro e
núcleo subtalâmico, do atlas CIT168; substância cinzenta periaquedutal, núcleos dorsal e mediano da rafe,
locus cerúleo, núcleos laterodorsal e pedunculopontino, complexo parabraquial, núcleo reticular pontino oral e
formação reticular do mesencéfalo, do atlas Harvard Ascending Arousal Network. **Eles não foram vistos neste
cérebro:** foram postos nele pela forma do tronco (veja "Outras aproximações"). Se esse arquivo faltar, o
aplicativo abre sem eles.

`data/white.mesh.gz` (1,2 MB) guarda a superfície da substância branca do mesmo cérebro, que é o limite
interno do córtex. O FreeSurfer cria a superfície pial empurrando para fora os vértices da branca, então
as duas têm os mesmos vértices e triângulos, na mesma ordem: o arquivo só guarda as posições. A
distância entre as duas é a espessura do córtex, que o corte histológico usa ponto a ponto. Se esse
arquivo faltar, o corte usa a espessura média de cada tipo de córtex.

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

Depois, com `white_DK_obj.tar.bz2` (do mesmo endereço) extraído, rode o conversor da superfície branca, que
acrescenta a entrada dela ao `data/brain.json` e também confere cada valor antes de gravar:

```powershell
powershell -File tools\convert-white.ps1 -WhiteDir <pasta white_DK_obj>
```

Por último, os núcleos. O conversor é em Node (18 ou mais novo) e não precisa de mais nada; o cabeçalho dele diz
quais arquivos dos atlas CIT168 e Harvard AAN a pasta deve ter. Com `--fit`, ele refaz também o ajuste entre os
cérebros:

```
node tools/convert-nuclei.mjs <pasta com os arquivos dos atlas>
```

## Precisão

O que segue dados publicados, o que vem de outra espécie e o que é aproximação.

**Real (das malhas):** a forma e a posição de todo o córtex e das estruturas subcorticais, a
divisão do córtex em 68 regiões, os giros e sulcos que o corte histológico acompanha, a espessura do
córtex em cada ponto do corte e as dimensões do cérebro. Os 25 núcleos do tronco encefálico e do subtálamo são
a exceção: a forma vem de atlas, e a posição é aproximada.

### Córtex e células

- **Espessura do córtex.** No corte, ela é a distância entre as superfícies pial e branca deste cérebro,
  obtidas da ressonância. A medida em cada ponto é a do FreeSurfer (Fischl e Dale 2000): a média das
  distâncias mais curtas de uma superfície à outra, nos dois sentidos, com teto de 5 mm. Médias por região
  (hemisfério esquerdo e direito): pericalcarino 1,5 e 2,0 mm; pós-central 2,5 e 2,5; pré-central 2,9 e 2,9;
  ínsula 3,5; entorrinal 4,5 e 4,1; quase todas as outras, de 2,5 a 3,3 mm. O corte mede só dentro do seu
  plano: no alto de um giro, o valor pode passar um pouco do real. Onde o plano corta o córtex de viés, a faixa aparece mais larga, como numa lâmina real; o
  painel dá a espessura corrigida. O bloco de tecido usa a espessura do ponto do mergulho: as camadas do
  perfil são esticadas ou encurtadas todas na mesma proporção.
- **Espessura média de cada tipo.** Sem estiramento, os perfis somam 2,5 mm (associativo), 3,5 mm (motor), 2,0 mm
  (sensorial) e 1,8 mm (V1). A ressonância e a histologia não dão os mesmos valores: o pré-central deste
  cérebro tem 2,9 mm, abaixo da faixa histológica. No atlas de von Economo e Koskinas, o giro pré-central (área FA) tem 3,5 a 4,5 mm e
  o sulco calcarino, 1,8 a 2,3 mm. No BigBrain (o cérebro de um homem de 65 anos, cortado e
  digitalizado a 20 µm), o pré-central passa de 4,5 mm e o calcarino fica entre 1,67 e 2,86 mm
  (Wagstyl et al. 2020). O córtex motor do modelo está na ponta fina dessa faixa.
- **Espessura das camadas.** No perfil associativo, as camadas I a VI ocupam 9, 7, 30, 9, 18 e 27 %
  da espessura. Nas camadas marcadas à mão para treinar a segmentação do BigBrain, as médias,
  convertidas para a soma das seis camadas, são 10, 8, 29, 8, 21 e 25 %. É uma média de exemplos de
  treino, não do atlas inteiro. No motor, a camada IV do modelo é só um vestígio; García-Cabezas e Barbas
  (2014) defendem que a área 4 de primatas adultos tem camada IV. O mesmo trabalho do BigBrain descreve a camada III espessa no córtex motor e
  fina em V1, e a camada IV larga e subdividida em V1, como nos perfis. As espessuras dos outros
  perfis não foram conferidas camada a camada.
- **Minicolunas.** As células do corte se alinham em colunas a cada 40 µm. No ser humano, as
  minicolunas medem de 35 a ~60 µm, conforme a área (Buxhoeveden e Casanova 2002, visto em resumo).
- **Quantas células.** Num milímetro cúbico de córtex temporal humano reconstruído por microscopia
  eletrônica (H01; Shapson-Coe et al. 2024) há 57.180 células: 16.087 neurônios e 32.315 células da
  glia (20.139 oligodendrócitos e 5.474 astrócitos), além das células dos vasos. Dos neurônios,
  65,5 % têm espinhos (quase todos piramidais) e 29,1 % são interneurônios sem espinhos. O painel do
  córtex associativo usa esses números. O modelo não desenha todas essas células: o corte de Nissl
  tem uma ocupação por camada escolhida a olho, com ~1,7 célula da glia por neurônio, e a amostra de Golgi tem algumas dezenas de
  neurônios por camada.
- **Quantas sinapses.** Na camada III do giro temporal médio, contadas em 3D por FIB-SEM, há
  0,60 ± 0,11 sinapse por µm³ (0,49 em autópsias e 0,66 em biópsias); 93 % são assimétricas
  (excitatórias), e ~75 % das excitatórias ficam em espinhos (Cano-Astorga et al. 2021). O mesmo
  artigo cita 0,89 por µm³ para as camadas I a VI (Alonso-Nanclares et al. 2008). Daí o "0,6 a 0,9
  bilhão por mm³" do painel. Os valores dependem do método: o H01 achou ~150 milhões de sinapses no
  seu volume, com detecção automática que deixa escapar parte delas.
- **Sinapses por neurônio.** Os 15 a 30 mil por piramidal das camadas II e III humanas vêm de
  DeFelipe et al. (2002), como citado por Eyal et al. (2016, 2018). Os ~150 trilhões (0,15 × 10¹⁵) do neocórtex vêm de Pakkenberg et al. (2003); o mesmo grupo achou
  164 × 10¹² em cinco homens jovens (Tang et al. 2001). Os dois foram vistos só no resumo.
- **Espinhos dendríticos.** O neurônio em foco tem ~1 espinho por µm de dendrito, um valor de livro
  que não foi conferido para o ser humano. Em ~8 mil espinhos reconstruídos em 3D de piramidais da
  camada III humana, cada medida tem distribuição unimodal: "fino", "cogumelo" e "atarracado" são
  pontos de um contínuo, não tipos separados (Ofer et al. 2022, com os dados de Benavides-Piccione et
  al. 2013). As medianas são: volume da cabeça de ~0,3 µm³ (0,03 a 1,6 µm³); pescoço de 0,57 a
  0,61 µm nos espinhos em que cabeça e pescoço se separam, 0,73 a 0,88 µm contando os reparados.
  Dos mesmos dados, Eyal et al. (2018) citam pescoço de 1,34 ± 0,50 µm × 0,24 ± 0,08 µm e cabeça com
  2,88 ± 1,37 µm² de membrana (~1 µm de diâmetro); a diferença vem do modo de medir. No bloco de
  tecido, cada espinho usa uma de 28 formas sorteadas desse contínuo:
  - volume da cabeça com mediana de 0,32 µm³ e pescoço com mediana de 0,75 µm × 0,22 µm;
  - cabeça um pouco alongada e achatada (esfericidade média de ~0,86 no artigo), pescoço curvo e face
    achatada contra o botão;
  - ~12 % atarracados, ~5 % ramificados com duas cabeças e ~2 % filopódios sem sinapse.

  Cada espinho recebe o botão em passagem de um axônio fino (~0,15 a 0,2 µm), com 1 a 1,5 µm de
  comprimento; em CA1 do rato, as varicosidades medem 1,1 ± 0,7 µm (Shepherd e Harris 1998, visto em
  resumo). Perto do ponto em foco, os espinhos são desenhados com mais detalhe. O espinho em que a
  vista mergulha tem as medidas da cena da sinapse (pescoço de ~0,94 µm × 0,13 a 0,16 µm e cabeça de
  0,68 µm), menores que as medianas humanas.
- **Células de Purkinje.** No ser humano, a árvore costuma partir de 2 ou 3 troncos (Masoli et al.
  2024), tem 6 a 7 cm de dendritos e ~6,9 espinhos por µm, contra 4,9 no camundongo; estimam-se 500
  mil a 1 milhão de entradas por célula (Busch e Hansel 2025, vistos em resumo). As duas fontes discordam:
  Masoli et al. mediram ~2 cm de dendritos e ~2 espinhos por µm, cerca de três vezes menos. O aplicativo usa os
  valores de Busch e Hansel, que também descrevem células humanas com mais de uma fibra trepadeira (a regra
  clássica, de roedores, é uma só). O modelo usa 2 ou 3
  troncos e a densidade humana, mas a árvore desenhada é bem menor e o desenho para em ~12 mil
  espinhos. As ~175 mil sinapses de fibras paralelas no rato são de Napper e Harvey (1988).
- **Células de Betz.** O corpo celular tem 60 a 110 µm de comprimento (Braak e Braak 1976, citado
  por Szocsics et al. 2021), e as células de Betz são ~1/10 dos piramidais da camada Vb (Rivara et al.
  2003, visto em resumo). No bloco motor, a camada V está dividida em Va e Vb, e só a Vb tem células de Betz, 1
  em cada 10 piramidais. O soma piramidal do modelo tem 64 a 89 µm de altura e 50 a 70 µm de largura.
- **Estriado.** Em roedores, ~95 % dos neurônios são espinhosos médios. No estriado dorsal humano,
  os interneurônios foram 10,67 % dos núcleos de neurônios sequenciados (Garma et al., versão de
  2023 do trabalho publicado em 2024; visto em resumo), o que dá ~89 % de espinhosos médios. Os interneurônios
  colinérgicos gigantes são 1 a 2 % das células e estão entre as maiores: 361 por mm³ em média no ser humano, com o
  corpo triangular, oval, globoso ou fusiforme (Bernácer et al. 2007). O corte histológico os desenha nessa densidade,
  com 30 µm como no bloco 3D, só na substância cinzenta entre os feixes de fibras. A densidade real varia de uma parte
  do estriado para outra; o aplicativo usa a média em todas.
- **Outros tipos celulares.** Interneurônios VIP, que no córtex humano são quase um terço dos
  interneurônios (Fang et al. 2022, visto em resumo), aparecem nas camadas II e III. Os astrócitos têm ~140 µm de diâmetro, 2,6
  vezes o do camundongo (Oberheim et al. 2009, visto em resumo). Os dendritos do globo pálido são quase sem espinhos
  (Sato et al. 2000, visto em resumo), e os neurônios principais da amígdala basolateral se parecem com
  piramidais (Rasia-Filho et al. 2021, visto em resumo). Ilhas da camada II e lamina dissecans do entorrinal
  seguem a descrição clássica. As proporções de células desses blocos são aproximadas.
- **Números do cérebro inteiro.** Em quatro cérebros de homens de 50 a 71 anos, Azevedo et al. (2009)
  contaram 86,1 ± 8,1 bilhões de neurônios: 69,0 ± 6,7 bilhões no cerebelo (80 %) e 16,3 ± 2,2
  bilhões no córtex cerebral (19 %), que tem 82 % da massa do encéfalo. Contaram também 84,6 ± 9,8
  bilhões de células não neuronais (glia e células dos vasos), quase uma por neurônio: 1,48 por
  neurônio na substância cinzenta do córtex e só 0,23 no cerebelo. O painel do cérebro usa esses
  números. Os ~200 milhões de axônios do corpo caloso (Aboitiz et al. 1992) e a espessura média do
  córtex de 2,5 mm (Fischl e Dale 2000) não foram conferidos no texto original.
- **Circuito da coluna.** O painel do nível "Camadas e colunas" descreve o caminho clássico: tálamo →
  camada IV → camadas II e III → camada V → saídas para fora do córtex, e camada VI → tálamo (Douglas e
  Martin 2004; revisão de Thomson e Lamy 2007). A entrada do tálamo é minoria: no gato, ~6 % das
  sinapses das células estreladas da camada IV (parte da revisão vista em resumo); a maior parte das
  sinapses excitatórias vem de neurônios vizinhos. Os alvos dos interneurônios PV e SST seguem a mesma
  revisão. O modelo não desenha essas ligações: os neurônios da amostra são postos por camada, sem
  conexões explícitas.
- **Fisiologia do neurônio.** Nos piramidais humanos das camadas II e III, a capacitância específica da
  membrana é 0,47 ± 0,03 µF/cm² nos modelos e 0,51 ± 0,11 µF/cm² medida em patches nucleados, contra
  ~1 µF/cm² nos roedores (Eyal et al. 2016). Beaulieu-Laroche et al. (2018) não acharam essa diferença: na
  camada V, mediram ~0,9 µF/cm² também no ser humano. O painel cita os dois resultados. Os dendritos geram potenciais de ação de Ca²⁺ (dCaAPs) de
  43,8 ± 13,8 mV e 4,4 ± 1,4 ms de largura, que o TTX não bloqueia e o Cd²⁺ abole; o potencial de ação
  que volta pelo dendrito decai com constante de comprimento de 290 µm (Gidon et al. 2020). Nos
  piramidais da camada V humana, a resistência de entrada dos dendritos distais é de 35,1 MΩ
  (mediana), contra 15,7 MΩ no rato, com registros até 1.834 µm do soma (Beaulieu-Laroche et al.
  2018). O neurônio em foco mostra o segmento inicial do axônio (~40 µm) e, nos axônios mielinizados,
  internodos de 80 µm separados por nós de ~1 µm; esses comprimentos são aproximados. A alta densidade
  de canais de Na⁺ no segmento inicial é de Kole et al. (2008), vista em resumo. Os pulsos desenhados nascem ali
  e perdem brilho ao voltar pelos dendritos, com uma constante de comprimento escolhida por tipo celular: curta
  na célula de Purkinje, longa nos piramidais da camada V. Os textos dos outros tipos celulares (Purkinje, CA1,
  tálamo, estriado, pálido, amígdala, entorrinal) são de conhecimento geral, sobretudo de roedores.
- **Morfologias.** Os neurônios são gerados por regras (ramificação, afunilamento, direção
  preferida), com comprimentos e tamanhos de soma típicos de cada tipo. Não são reconstruções de
  células reais. Como numa coloração de Golgi, só uma pequena amostra aparece completa.

### Sinapse

| Medida | No modelo | Medido | Fonte |
|---|---|---|---|
| Fenda sináptica | 20 nm | 20,0 ± 2,8 nm (CA1 de camundongo); 14 nm na borda e 16,5 nm no centro (camada 4 humana); 17–19 nm (camada 5 humana) | Schikorski e Stevens 1997; Yakoubi et al. 2019 |
| Vesícula sináptica (diâmetro externo) | 40 nm | 41,6 nm (vesículas purificadas de cérebro de rato); 35,2 ± 3,4 nm (CA1 de camundongo) | Takamori et al. 2006; Schikorski e Stevens 1997 |
| Glutamato por vesícula | ~2.000 | ~1.790 moléculas, se o interior (19,9 × 10⁻²¹ L) tiver 150 mM | Takamori et al. 2006 (estimativa) |
| Vesículas ancoradas na zona ativa | 10 | 10,3 ± 5,6 (CA1 de camundongo); 5,5 ± 0,8 (camada 4 humana, tomografia) | Schikorski e Stevens 1997; Yakoubi et al. 2019 |
| Vesículas no botão | até 200 | 270 ± 176 (CA1 de camundongo); ~1.800 (camada 4 humana, de 368 a 5.053); ~1.500 (camada 5 humana) | Schikorski e Stevens 1997; Yakoubi et al. 2019 |
| Zona ativa / densidade pós-sináptica | disco de 0,30 µm (0,07 µm²) | 0,039 µm² (CA1 de camundongo); 0,13 µm² (camada 4 humana); 0,23–0,29 µm² (camada 5 humana) | Schikorski e Stevens 1997; Yakoubi et al. 2019 |
| Volume do botão | ~0,5 µm³ | 0,086 µm³ (CA1 de camundongo); 0,16 µm³ (camada 4 humana); 0,63 µm³ (camada 5 humana) | Schikorski e Stevens 1997; Yakoubi et al. 2019 |
| Sinapses envolvidas por astrócito | sim | ~80 % (camada 4 humana) | Yakoubi et al. 2019 |
| Espinhos com aparelho do espinho | sim | ~40–50 % (camada 4 humana) | Yakoubi et al. 2019 |
| Vesículas que se fundem por disparo | 0 a 3, sorteadas (nenhuma em 20 % das vezes, uma em 40 %, duas em 28 %, três em 12 %) | não medido nas fontes lidas; a proporção é uma escolha do modelo, para mostrar que a liberação varia e às vezes falha | — |
| Complexo SNARE | 10 nm, 3 por vesícula ancorada | o complexo completo tem 12 nm; a vesícula tem ~70 sinaptobrevinas e ~15 sinaptotagminas, das quais só uma parte forma complexos | Takamori et al. 2006 |
| Tempo da liberação | etapas 2 a 5 | à temperatura fisiológica, a fusão vem ~60 µs depois da entrada de Ca²⁺ e a resposta começa ~150 µs depois do início do potencial de ação (cerebelo de rato) | Sabatini e Regehr 1996 (resumo) |
| Receptores AMPA / NMDA | 34 / 11 | nas sinapses do CA1 de rato, 8 a 9 partículas de ouro por sinapse para AMPA e 6 a 10 para NMDA; quase todas as sinapses têm NMDA, e ~12 % não têm AMPA | Racca et al. 2000 |
| Transportadores de glutamato do astrócito | 30 desenhados | 12.000 GLT e 3.200 GLAST por µm³ de tecido (CA1 de rato) | Lehre e Danbolt 1998 (resumo) |

As partículas de ouro marcam receptores, mas não são uma contagem de moléculas: o número de
receptores por sinapse não foi achado nos textos lidos, e as dezenas do modelo são uma estimativa.
O modelo fica entre a sinapse de roedor e a humana: a zona ativa e o botão são maiores que no
camundongo e perto dos da camada 5 humana, as vesículas ancoradas são as do camundongo, e o número
de vesículas no botão é bem menor que o humano, para a cena continuar leve. O espinho e o botão em
foco são de uma sinapse excitatória típica do córtex, não de uma camada em particular. As moléculas têm
sempre o mesmo tamanho: o zoom só mergulha em espinhos com as medidas da cena.

**Outros tecidos.** No cerebelo, a cena muda para a sinapse entre uma fibra paralela e a célula de Purkinje:
sem receptores NMDA funcionais no adulto, com AMPA e mGluR1 (Hoxha et al. 2016, visto em resumo), glia de Bergmann e
depressão de longo prazo. Em três lugares a cena é outra, e o contato fica no tronco do dendrito, sem espinho:

- *Globo pálido e substância negra: sinapse inibitória (GABA).* Botão de um axônio, em geral do estriado, com
  195 receptores GABA-A a ~11 nm uns dos outros sobre uma folha fina de gefirina (Liu et al. 2020, em neurônios
  de rato em cultura), vesículas em parte ovais (Tao et al. 2018), receptores GABA-B fora do contato (Kaneda e Kita 2005) e
  transportadores GAT-1 nos axônios e GAT-3 na glia (Jin et al. 2011). Outros terminais cobrem o dendrito, e um
  deles é excitatório, do núcleo subtalâmico: em macacos, mais de 80 % dos terminais são GABAérgicos e de 10 a 15 %,
  subtalâmicos (Shink e Smith 1995). Nos neurônios de dopamina, a parte GABAérgica é de 50 % (Henny et al. 2012) ou
  de 70 % ou mais (citado por Brazhnik et al. 2008), em roedores.
- *Tálamo: terminal de um axônio sensorial.* Um terminal grande com nove zonas ativas a ~0,6 µm umas das outras, sem
  glia entre elas, e o terminal de um interneurônio que forma a tríade. No tálamo visual do rato, um contato
  simples tem em média 27 sinapses, e a probabilidade de liberação de cada uma foi de 0,37 com 1 mM de Ca²⁺ e
  0,70 com 2 mM (Budisantoso et al. 2012). Nos animais estudados, esses terminais são a minoria das sinapses do
  neurônio de relé (Wilson 1989; Bickford 2019).

Essas cenas não mostram a curva do potencial no soma: não achamos medidas dela em neurônios humanos desses núcleos.
O número de receptores, de vesículas e de terminais vizinhos, onde não há fonte acima, é uma escolha do modelo.
Nos outros núcleos, a cena continua a ser a do córtex, e o painel avisa em que a sinapse de lá é diferente.

**Receptores e reciclagem.** O receptor NMDA tem dois sítios de glutamato e dois de coagonista (glicina ou
D-serina), estes já ocupados, e só abre com os dois de glutamato ocupados e a membrana despolarizada, que
expulsa o Mg²⁺ de volta para a fenda. A animação mostra a endocitose por clatrina; a ultrarrápida, sem
clatrina, de 50 a 100 ms (Watanabe et al. 2013, em camundongos, visto em resumo), é só citada no texto.

A fenda de ~20 nm atravessada "em menos de 1 µs" é uma conta, não uma medida: com o coeficiente de difusão do glutamato
estimado na fenda, ~0,33 µm²/ms (Nielsen et al. 2004, citado por Zheng et al. 2008; em solução livre,
~0,76 µm²/ms), o tempo médio para percorrer 20 nm é x²/2D ≈ 0,6 µs. Os componentes moleculares (canais, SNAREs,
sinaptotagmina, receptores, PSD-95/Homer/Shank, CaMKII, neurexina–neuroligina, mGluR, EAAT,
clatrina, microtúbulos e actina) têm tamanhos e posições aproximados, mas as formas são
simplificadas (grupos de esferas e cilindros), não estruturas atômicas.

**Fisiologia da conexão.** Entre piramidais das camadas II e III do giro temporal médio humano, a
34 °C, 14 % dos pares testados estavam ligados (25 de 185), e as conexões humanas não falharam (0 %,
contra 25 % no camundongo) e foram ~3 vezes mais fortes (Hunt et al. 2023). O painel e o gráfico de tempo
real usam os valores do artigo: PPSE de 1,12 mV e subida de 2,6 ms (de 10 a 90 %), que são medianas;
decaimento de 31,3 ms e ~4 contatos por conexão, que são médias (os contatos, de só 5 conexões). O artigo
também dá 0,55, mas é o parâmetro de utilização (U) de um modelo de plasticidade, não uma probabilidade
de liberação medida. A curva do gráfico tem essa mesma subida e chega ao pico ~5 ms depois do começo do PPSE.
O gráfico liga cada etapa da animação a um tempo real aproximado, com os 60 µs e 150 µs de
Sabatini e Regehr (1996) e o PPSE de Hunt et al. (2023); a duração da reciclagem por clatrina ("segundos")
não foi conferida.

### Outras aproximações

- *Corte histológico.* A coloração de Nissl é gerada por um shader a partir das malhas; não são
  imagens de lâminas reais. O lado de dentro do córtex e da substância branca é decidido pelo número de
  enrolamento das duas superfícies. Elas não têm a parede medial (a região sem área no atlas foi
  descartada na conversão): ali o corte liga as pontas soltas dos contornos por linhas retas. Onde o plano
  corre ao longo do córtex, longe das duas superfícies, a profundidade das camadas é estimada pelo ângulo entre
  a superfície e o corte.
  As colunas de células seguem a distância ao longo da pia, por isso ficam perpendiculares à
  superfície em todo o giro.
- *Superfície de perto.* As malhas têm resolução de ~1 mm. Abaixo de alguns centésimos de
  milímetro por pixel, um shader acrescenta à superfície do córtex um relevo fino e uma rede de
  pequenos vasos da pia-máter, para ela não parecer borrada; esse detalhe é ilustrativo, não vem
  dos dados.
- *Folhas do cerebelo.* A ressonância de ~1 mm não resolve as folhas do cerebelo, que têm "poucos mm"
  de largura e ficam encostadas umas nas outras: a malha é só o contorno externo, liso. O córtex
  cerebelar real tem 1.590 cm², quase 80 % da área do neocórtex, e desdobrado seria uma faixa de
  ~1 m por ~10 cm; as folhas correm de um lado ao outro (mediolaterais) (Sereno et al. 2020). Um
  shader desenha as folhas sobre a malha:
  - num corte sagital, as folhas se abrem em leque em torno do teto do quarto ventrículo; cada sulco
    é uma linha de ângulo constante em torno de um eixo mediolateral que passa por ali;
  - na face lateral dos hemisférios, o centro do leque passa para a frente, e as folhas correm em
    arcos quase horizontais;
  - espaçamento de ~2,4 mm a 35 mm do eixo, um pouco ondulado e com profundidade variável;
  - sulcos mais fundos marcam as fissuras primária, superior posterior, horizontal, pré-piramidal,
    secundária e posterolateral, em ângulos aproximados, sem medir este cérebro;
  - nada de folhas onde o cerebelo encosta no tronco encefálico (pedúnculos).

  Na superfície, as folhas mudam só a luz e a cor; o contorno e a seleção continuam sendo os da malha.
  No corte histológico, as mesmas fissuras entram no tecido como fendas finas, e as camadas molecular,
  de Purkinje e granular acompanham cada folha até a substância branca. A profundidade dos sulcos é
  ilustrativa, e a substância branca no centro das folhas também é desenhada, pois a malha não a tem.
- *Hipocampo.* As espessuras das camadas são as médias medidas no CA1 de cérebros humanos: álveo 340 µm,
  oriens 60, piramidal 1.130, radiado 550 e lacunoso-molecular 620 (Montero-Crespo et al. 2020). A malha é
  um contorno liso, sem as subdivisões, que a ressonância de 1 mm não separa. O corte põe os subcampos pela
  posição em volta do eixo longo do hipocampo, num plano coronal: CA1 do lado do ventrículo e embaixo, CA2 e
  CA3 em cima, subículo embaixo e para dentro, giro denteado e fímbria do lado medial. Cada um tem camadas
  mais finas e mais ou menos densas que as do CA1, com proporções escolhidas a olho. É um esquema do corpo do
  hipocampo: a cabeça, a cauda e o enrolamento real das camadas não aparecem. O bloco de tecido é sempre CA1.
- *Espinho do mergulho.* A sinapse sobre um espinho é uma cena só, com um dendrito de ~1 µm de diâmetro. O zoom escolhe, no
  neurônio em foco, um espinho num dendrito dessa espessura, para nada mudar de tamanho na passagem de
  um nível ao outro; por isso ele pode não ser o mais próximo do centro da tela.
- *Tipo de tecido de cada região* (lista em "Níveis de escala"): a ressonância não mostra a
  citoarquitetura, e as regiões do atlas seguem os giros, não as áreas. Dentro de algumas regiões, o tipo muda
  por regras de posição, em `src/tissue.js`: a área 4 vai até 4 mm do giro pós-central na parte lateral do
  pré-central e até 12 mm perto da linha média; a área 3b, até 6 mm do pré-central; a área 6, até 26 mm à
  frente da área motora; a ínsula, o orbitofrontal e o cíngulo posterior são divididos por planos. Os limites reais variam
  muitos milímetros de uma pessoa para outra. As distâncias foram escolhidas para este projeto. O perfil
  "límbico" é um só para áreas agranulares e disgranulares bem diferentes entre si. O giro lingual e
  o cúneo, que têm parte do V1, usam o perfil associativo, e em Heschl todo o giro é koniocórtex. Para uma
  classificação feita na histologia, veja García-Cabezas et al. (2020) e Scholtens et al. (2015).
- *Núcleos.* O tálamo não tem o núcleo reticular, a amígdala mostra só o complexo basolateral, os dois
  segmentos do globo pálido são uma malha só, e fora dos núcleos que têm malha própria o tronco encefálico é um tecido
  médio, sem os seus outros núcleos e tratos. Os do bulbo, como a oliva inferior, e os núcleos da base da ponte não
  estão em nenhum dos dois atlas.
- *Núcleos do tronco encefálico e do subtálamo.* A ressonância de 1 mm deste cérebro não os mostra. As formas são
  de dois atlas em espaço MNI152, trazidas por uma transformação afim: primeiro pelos centros do putâmen, do caudado,
  do accumbens e do pálido; depois pela borda do tronco encefálico e do quarto ventrículo, encostada na imagem T1 do
  atlas (o método de Greve e Fischl 2009). No fim, a borda do tronco fica a 0,75 mm da borda na imagem (mediana;
  75 % dos pontos, a até 1,75 mm). Esse é o erro da superfície do tronco: o de cada núcleo, por dentro, não pôde ser
  medido, e deve ser de 1 a 2 mm. As formas foram suavizadas (0,8 mm) e recortadas para caber no tronco e no
  diencéfalo ventral, e guardam de 69 a 97 % do volume do atlas. No locus cerúleo e no núcleo laterodorsal,
  finos, a grade de 1 mm dos atlas pesa mais. Os contornos entre um núcleo e outro são os dos atlas e, na realidade, são graduais.
- *Tecido desses núcleos.* Quantidade de neurônios de contagens em cérebros humanos: substância negra (Rudow et al.
  2008; Alho et al. 2016), núcleo subtalâmico (Bokulić et al. 2021; Zwirner et al. 2017), núcleo dorsal da rafe
  (Baker et al. 1991), núcleos pedunculopontino e laterodorsal (Manaye et al. 1999). No locus cerúleo, os estudos vão
  de ~20 mil (German et al. 1988) a ~50 mil de cada lado (Sharma et al. 2010). O tamanho dos corpos celulares, a
  mistura de tipos e a mielina são aproximados, e o complexo parabraquial usa o tecido da formação reticular.
- *Nomes e funções das regiões.* Os nomes das estruturas foram conferidos na *Terminologia Neuroanatomica* (FIPAT
  2017); só "diencéfalo ventral" e "margens do sulco temporal superior" não estão nela, porque são rótulos do FreeSurfer.
  Cada função descrita no painel foi comparada com revisões e estudos da região, vistos em resumo e listados na
  bibliografia. As frases de anatomia descritiva, como as que dizem por onde passa um ventrículo, são conhecimento geral. Uma
  descrição de duas linhas simplifica: quase toda região participa de mais funções do que as citadas.
- *Áreas de Brodmann.* São as que se costumam atribuir a cada região, mais as que dois atlas do mapa de Brodmann põem
  ali (Van Essen 2005; Pijnenburg et al. 2021): pelo menos 10 % da região em cada um e 15 % na média, medidos no cérebro
  médio do FreeSurfer por `tools/brodmann-overlap.mjs`. A correspondência continua aproximada: os dois atlas passam o
  desenho de Brodmann para o cérebro pelos sulcos, sem histologia, e às vezes discordam. No córtex entorrinal, por
  exemplo, um põe sobretudo a área 20, e o outro, a 28. A área 12 não está em nenhum dos dois. As áreas 13 a 16, que
  alguns atlas põem na ínsula, vêm da numeração do macaco, não do mapa humano de Brodmann.
- *Organização dos circuitos.* Fibras paralelas perpendiculares às árvores de Purkinje, células
  candelabro no segmento inicial do axônio, Martinotti projetando para a camada I etc. seguem a
  descrição clássica, sem medidas.

## Estrutura

```
index.html, style.css     interface e aba "Dados e fontes"
favicon.svg               ícone da aba do navegador
og-image.png              imagem da pré-visualização do link (1200 × 630), feita por tools/og-card.html
src/main.js               vista única em mm (float64), referenciais de cada escala, inclinação e corte automáticos, voos, UI; só redesenha quando algo muda
src/brain.js              cena macro (mm): malhas reais, sombreamento de sulcos, seleção, cortes
src/folia.js              folhas e fissuras do cerebelo: as mesmas na superfície, no corte e no bloco de tecido
src/tissue.js             tipo de córtex em cada ponto da superfície (regras de posição dentro das regiões)
src/section.js            corte histológico: shader da coloração de Nissl e consulta do tecido sob um ponto
src/section-worker.js     fatia das malhas reais e grade de aceleração, num Web Worker (o zoom não trava)
src/micro.js              cena micro (µm): perfis de tecido, tipos celulares, neurônio em foco
src/morph.js              geração procedural de morfologias, shaders de neuritos/pontos, tubos
src/synapse.js            cena nano (nm): sinapse e animação da transmissão
src/synapse-shaft.js      as outras cenas de sinapse: a inibitória do globo pálido e da substância negra, e a sensorial do tálamo
src/cellshape.js          superfícies orgânicas das células (campos de distância + surface nets)
src/spines.js             espinhos e botões do nível micro (formas sorteadas de um contínuo)
src/regions.js            metadados anatômicos (nomes, funções, áreas de Brodmann)
src/i18n.js               idioma da página; troca cada texto pela tradução
src/en.js                 os textos em inglês, pela frase em português
sources.en.html           janela "Data and sources", gerada a partir do README.en.md
data/brain.mesh.gz|json   malhas compactadas (3,4 MB) e índice
data/white.mesh.gz        superfície da substância branca (1,2 MB), limite interno do córtex
data/nuclei.mesh.gz       núcleos do tronco encefálico e do subtálamo (0,2 MB), de dois atlas
data/LICENSE-meshes.txt   licença das malhas (CC BY-SA 3.0; os núcleos, CC BY-SA 4.0)
tools/convert-meshes.ps1  conversor OBJ → binário → brain.mesh.gz
tools/convert-white.ps1   conversor da superfície branca → white.mesh.gz, com verificação
tools/convert-nuclei.mjs  núcleos dos atlas → nuclei.mesh.gz: ajuste ao cérebro, recorte e malhas
tools/brodmann-overlap.mjs  confere as áreas de Brodmann de src/regions.js com dois atlas
tools/compress-brain.ps1  compressor sem perdas do binário (diferenças + gzip), com verificação
tools/build-sources.ps1   copia "Origem dos dados" e "Bibliografia" dos dois README para a janela "Dados e fontes"
tools/og-card.html        cartão de pré-visualização do link (fotografado num navegador sem janela)
vendor/three/             Three.js r160 (MIT)
iniciar.bat, serve.ps1    servidor local (Windows)
iniciar.sh                servidor local (Linux e macOS)
iniciar.command           atalho de dois cliques para o macOS
tests/                    testes de navegador (Playwright): carregamento, viagem, sinapse, busca, link, celular, toque, acessibilidade, inglês

.github/workflows/        roda os testes no GitHub Actions a cada envio
LICENSE.txt               licença MIT do código
```

Links de vista (botão "Copiar link") ficam depois do `#`: `T` é o ponto em foco (mm), `L` o zoom, `o` os ângulos da órbita, `n` a normal da superfície, `b`, `k`, `bm` e `e` o bloco de tecido (`e` é o estiramento da espessura), `v` a versão do link, e `sel`, `cor`, `ver`, `op` e `corte` os controles do cérebro. Colar um link na mesma aba também funciona.

URLs de depuração: `?L=-2.8&at=ctx.lh.precentral&depth=1.7` vai direto a um nível de zoom (log10
do campo de visão em metros) sobre uma estrutura, `depth` em mm abaixo da superfície.
`?level=0..6` voa até um nível, `?tour` inicia a viagem guiada e `?clip=cor&pos=0.1` liga um corte.

As seções "Origem dos dados" e "Bibliografia" abaixo também aparecem no aplicativo, na janela
"Dados e fontes". Edite-as só aqui e rode `tools/build-sources.ps1`, que reescreve o trecho
correspondente do `index.html` (o CI reprova o envio se os dois estiverem diferentes). A janela em
inglês, `sources.en.html`, é gerada do mesmo jeito a partir das seções "Data sources" e
"Bibliography" do `README.en.md`; quem muda uma fonte aqui muda também lá.

## Origem dos dados

| Dado | Origem | Como entrou no projeto | Onde é usado |
|---|---|---|---|
| Superfície da substância branca (limite interno do córtex) | *Brain for Blender*: arquivo `white_DK_obj.tar.bz2`, do mesmo cérebro | `tools/convert-white.ps1` guarda só as posições dos vértices, sem perdas → `data/white.mesh.gz` | Espessura do córtex no corte e no bloco de tecido |
| Malhas 3D: superfície pial com 68 regiões corticais e 32 estruturas subcorticais (~506 mil vértices, ~890 mil triângulos) | *Brain for Blender*, Anderson M. Winkler (brainder.org): arquivos `pial_DK_obj.tar.bz2` e `subcortical_obj.tar.bz2`. Um único cérebro real, com média de 12 aquisições de ressonância processadas no FreeSurfer | `tools/convert-meshes.ps1` e `tools/compress-brain.ps1` convertem os OBJ em binário compacto e o compactam sem perdas, sem editar a geometria → `data/brain.mesh.gz` e `data/brain.json` | Cérebro inteiro, regiões, cortes, corte histológico |
| Núcleos do tronco encefálico e do subtálamo (25 malhas) | Atlas CIT168 v1.1.0 (Pauli et al. 2018, CC BY 4.0): substância negra, área tegmental ventral, núcleo rubro, núcleo subtalâmico. Harvard Ascending Arousal Network Atlas v2.0 (Edlow et al. 2023, CC0): os outros | `tools/convert-nuclei.mjs` leva os atlas do espaço MNI152 a este cérebro pela forma do tronco encefálico, suaviza, recorta e faz as malhas → `data/nuclei.mesh.gz`. Posição aproximada: os núcleos não aparecem na ressonância deste cérebro | Estruturas internas, busca, corte, bloco de tecido |
| Divisão do córtex em 34 regiões por hemisfério | Atlas Desikan-Killiany, aplicado pelo FreeSurfer (já vem nas malhas) | Nomes das malhas | Regiões, cores, busca |
| Estruturas subcorticais (tálamo, núcleos da base, hipocampo, amígdala, cerebelo, tronco, ventrículos, corpo caloso) | Segmentação automática do FreeSurfer (`aseg`), já nas malhas | Nomes das malhas | Estruturas internas, busca |
| Nomes, lobos, áreas de Brodmann, descrições e funções | Escritos para este projeto. Nomes conferidos na Terminologia Neuroanatomica (FIPAT 2017), funções comparadas com artigos vistos em resumo (lista na bibliografia) e áreas de Brodmann medidas em dois atlas (Van Essen 2005; Pijnenburg et al. 2021). A correspondência entre as regiões Desikan-Killiany e as áreas de Brodmann é aproximada | `src/regions.js` | Painel de informações, busca |
| Tipo de córtex dentro de cada região (área 4 e 6, 3b, agranular ou granular) | Regras de posição escritas para este projeto, a partir de conhecimento geral de citoarquitetura; os limites não foram medidos neste cérebro | `src/tissue.js` | Corte, bloco de tecido |
| Corte histológico com coloração de Nissl | Gerado na GPU por um shader procedural a partir das malhas. Não são imagens de lâminas reais. O estilo visual se inspira no brainmaps.org, mas nenhum dado de lá foi usado | `src/section.js`, `src/section-worker.js` | Nível do corte histológico |
| Espessura média de cada tipo de córtex e proporção das camadas | Atlas de von Economo e Koskinas e BigBrain, como relatados em Wagstyl et al. 2020; proporções das camadas conferidas no perfil associativo | `src/micro.js` (perfis), `src/section.js` | Corte, camadas e colunas |
| Espessura das camadas do hipocampo | CA1 de cérebros humanos (Montero-Crespo et al. 2020). A posição dos outros subcampos é um esquema deste projeto | `src/micro.js` (perfil), `src/section.js` | Corte, camadas |
| Largura das minicolunas | Faixa humana de 35 a 60 µm (Buxhoeveden e Casanova 2002, visto em resumo) | `src/section.js` | Corte (colunas de células) |
| Número de neurônios, de células da glia e de sinapses no encéfalo e no córtex humano | Azevedo et al. 2009, H01 (Shapson-Coe et al. 2024) e contagem por FIB-SEM (Cano-Astorga et al. 2021) | Textos de `src/micro.js` e `src/main.js` | Painéis do cérebro, do córtex e da sinapse |
| Espinhos humanos, células de Purkinje, células de Betz, neurônios do estriado | Ofer et al. 2022 e Eyal et al. 2018 (com os dados de Benavides-Piccione et al. 2013); Shepherd e Harris 1998 (botões, visto em resumo); Busch e Hansel 2025 e Masoli et al. 2024; Rivara et al. 2003; Garma et al. 2024 (os quatro últimos vistos em resumo) | Parâmetros e textos de `src/micro.js`; formas dos espinhos e dos botões em `src/spines.js` | Bloco de tecido, neurônio em foco, dendrito e espinhos |
| Dimensões e composição da sinapse | CA1 de camundongo (Schikorski e Stevens 1997), botões das camadas 4 e 5 do córtex humano (Yakoubi et al. 2019), vesículas sinápticas (Takamori et al. 2006), receptores (Racca et al. 2000), tempo da liberação (Sabatini e Regehr 1996), transportadores (Lehre e Danbolt 1998), sinapse do cerebelo (Hoxha et al. 2016); tabela em "Precisão" | `src/synapse.js` | Nível da sinapse |
| Sinapses do globo pálido, da substância negra e do tálamo | Shink e Smith 1995, Liu et al. 2020, Tao et al. 2018, Kaneda e Kita 2005, Jin et al. 2011, Sims et al. 2008, Henny et al. 2012, Budisantoso et al. 2012, Wilson 1989, Bickford 2019; notas em "Precisão" | `src/synapse-shaft.js`, `src/spines.js` | Nível da sinapse nesses tecidos |
| Número de neurônios dos núcleos do tronco encefálico e do subtálamo | Rudow et al. 2008, Alho et al. 2016, Bokulić et al. 2021, Zwirner et al. 2017, Baker et al. 1991, Manaye et al. 1999, German et al. 1988, Sharma et al. 2010, Stacho et al. 2024, Sos et al. 2017 | `src/micro.js`, `src/regions.js` | Corte, bloco de tecido, painéis |
| Circuito da coluna, fisiologia do neurônio e da conexão sináptica | Thomson e Lamy 2007, Eyal et al. 2016, Gidon et al. 2020, Beaulieu-Laroche et al. 2018, Hunt et al. 2023; tabela e notas em "Precisão" | Textos de `src/main.js`; segmento inicial e mielina em `src/micro.js`; gráfico de tempo real em `src/main.js` | Camadas e colunas, neurônio, sinapse |
| Formas das células, das moléculas e dos circuitos | **Modelos procedurais**, gerados por regras e com sementes fixas; formas simplificadas, não reconstruções nem estruturas atômicas | `src/micro.js`, `src/morph.js`, `src/spines.js`, `src/synapse.js`, `src/cellshape.js` | Níveis micro e nano |
| Textos em português e em inglês | Escritos para este projeto | `src/regions.js`, `src/micro.js`, `src/synapse.js`, `src/main.js`, `src/en.js` | Toda a interface |

**Software:** Three.js r160 (MIT), incluído em `vendor/three/`.

## Bibliografia

### Fontes dos dados

- Winkler, A. M. *Brain for Blender*. brainder.org. <https://brainder.org/research/brain-for-blender/>
  (licença CC BY-SA 3.0; aviso em `data/LICENSE-meshes.txt`).
- Fischl, B. FreeSurfer. *NeuroImage*, 62(2), 774–781, 2012.
  <https://doi.org/10.1016/j.neuroimage.2012.01.021>
- Desikan, R. S.; Ségonne, F.; Fischl, B. et al. An automated labeling system for subdividing the
  human cerebral cortex on MRI scans into gyral based regions of interest. *NeuroImage*, 31(3),
  968–980, 2006.
  <https://doi.org/10.1016/j.neuroimage.2006.01.021>
- Fischl, B.; Salat, D. H.; Busa, E. et al. Whole brain segmentation: automated labeling of
  neuroanatomical structures in the human brain. *Neuron*, 33(3), 341–355, 2002.
  <https://doi.org/10.1016/S0896-6273(02)00569-X>
- Brodmann, K. *Vergleichende Lokalisationslehre der Grosshirnrinde*. Leipzig: J. A. Barth, 1909.
- Pauli, W. M.; Nili, A. N.; Tyszka, J. M. A high-resolution probabilistic in vivo atlas of human subcortical brain
  nuclei. *Scientific Data*, 5, 180063, 2018 (atlas CIT168; licença CC BY 4.0; arquivos em <https://osf.io/jkzwp/>).
  <https://doi.org/10.1038/sdata.2018.63>
- Edlow, B. L.; Olchanyi, M.; Freeman, H. J. et al. *Harvard Ascending Arousal Network Atlas — Version 2.0*. Dryad, 2023
  (licença CC0). <https://doi.org/10.5061/dryad.zw3r228d2>
- Edlow, B. L.; Olchanyi, M.; Freeman, H. J. et al. Multimodal MRI reveals brainstem connections that sustain
  wakefulness in human consciousness. *Science Translational Medicine*, 16(745), eadj4303, 2024.
  <https://doi.org/10.1126/scitranslmed.adj4303>
- Greve, D. N.; Fischl, B. Accurate and robust brain image alignment using boundary-based registration.
  *NeuroImage*, 48(1), 63–72, 2009. <https://doi.org/10.1016/j.neuroimage.2009.06.060>

### Sobre o córtex e as células humanas

Lidos (no todo ou em parte) durante a criação:

- Shapson-Coe, A.; Januszewski, M.; Berger, D. R. et al. A petavoxel fragment of human cerebral cortex
  reconstructed at nanoscale resolution. *Science*, 384(6696), eadk4858, 2024 (contagens de células, de
  neurônios e de sinapses). <https://doi.org/10.1126/science.adk4858>
- Cano-Astorga, N.; DeFelipe, J.; Alonso-Nanclares, L. Three-dimensional synaptic organization of
  layer III of the human temporal neocortex. *Cerebral Cortex*, 31(10), 4742–4764, 2021 (densidade, tipo
  e alvo das sinapses; tabela de valores da literatura). <https://doi.org/10.1093/cercor/bhab120>
- Wagstyl, K.; Larocque, S.; Cucurull, G. et al. BigBrain 3D atlas of cortical layers: cortical and
  laminar thickness gradients diverge in sensory and motor cortices. *PLoS Biology*, 18(4), e3000678,
  2020 (texto; as figuras e as tabelas de dados não foram lidas). <https://doi.org/10.1371/journal.pbio.3000678>
- Eyal, G.; Verhoog, M. B.; Testa-Silva, G. et al. Human cortical pyramidal neurons: from spines to
  spikes via models. *Frontiers in Cellular Neuroscience*, 12, 181, 2018 (lida a primeira metade; dela
  vêm as medidas dos espinhos de Benavides-Piccione et al. 2013 e o número de sinapses por neurônio).
  <https://doi.org/10.3389/fncel.2018.00181>
- Azevedo, F. A. C.; Carvalho, L. R. B.; Grinberg, L. T. et al. Equal numbers of neuronal and nonneuronal
  cells make the human brain an isometrically scaled-up primate brain. *Journal of Comparative
  Neurology*, 513(5), 532–541, 2009 (resultados e tabela 1). <https://doi.org/10.1002/cne.21974>
- Eyal, G.; Verhoog, M. B.; Testa-Silva, G. et al. Unique membrane properties and enhanced signal processing
  in human neocortical neurons. *eLife*, 5, e16553, 2016 (métodos, resultados até a figura 3 e tabelas 1 e 2). <https://doi.org/10.7554/eLife.16553>
- Gidon, A.; Zolnik, T. A.; Fidzinski, P. et al. Dendritic action potentials and computation in human layer
  2/3 cortical neurons. *Science*, 367(6473), 83–87, 2020 (manuscrito dos autores, texto completo). <https://doi.org/10.1126/science.aax6239>
- Beaulieu-Laroche, L.; Toloza, E. H. S.; van der Goes, M.-S. et al. Enhanced dendritic compartmentalization
  in human cortical neurons. *Cell*, 175(3), 643–651, 2018 (resultados e legendas das figuras). <https://doi.org/10.1016/j.cell.2018.08.045>
- Thomson, A. M.; Lamy, C. Functional maps of neocortical local circuitry. *Frontiers in Neuroscience*,
  1(1), 19–42, 2007 (primeira parte; o resto em resumo). <https://doi.org/10.3389/neuro.01.1.1.002.2007>
- Ofer, N.; Benavides-Piccione, R.; DeFelipe, J.; Yuste, R. Structural analysis of human and mouse
  dendritic spines reveals a morphological continuum and differences across ages and species.
  *eNeuro*, 9(3), ENEURO.0039-22.2022, 2022 (resumo, métodos e resultados; os valores das tabelas em
  resumo). <https://doi.org/10.1523/ENEURO.0039-22.2022>
- Sereno, M. I.; Diedrichsen, J.; Tachrount, M.; Testa-Silva, G.; d'Arceuil, H.; De Zeeuw, C. The
  human cerebellum has almost 80% of the surface area of the neocortex. *PNAS*, 117(32),
  19538–19543, 2020 (texto principal; o apêndice não foi lido). <https://doi.org/10.1073/pnas.2002896117>
- Montero-Crespo, M.; Dominguez-Alvaro, M.; Rondon-Carrillo, P.; Alonso-Nanclares, L.; DeFelipe, J.;
  Blazquez-Llorca, L. Three-dimensional synaptic organization of the human hippocampal CA1 field.
  *eLife*, 9, e57013, 2020 (espessuras das camadas). <https://doi.org/10.7554/eLife.57013>

Vistos só em resumos de busca, sem ler o texto completo:

- Buxhoeveden, D. P.; Casanova, M. F. The minicolumn hypothesis in neuroscience. *Brain*, 125(5),
  935–951, 2002. <https://doi.org/10.1093/brain/awf110>
- Benavides-Piccione, R. et al. Age-based comparison of human dendritic spine structure using
  complete three-dimensional reconstructions. *Cerebral Cortex*, 23, 1798–1810, 2013.
  <https://doi.org/10.1093/cercor/bhs154>
- Busch, S. E.; Hansel, C. Non-allometric expansion and enhanced compartmentalization of Purkinje cell
  dendrites in the human cerebellum. *eLife*, 14, RP105013, 2025. <https://doi.org/10.7554/eLife.105013>
- Masoli, S. et al. Human Purkinje cells outperform mouse Purkinje cells in dendritic complexity and
  computational capacity. *Communications Biology*, 7, 5, 2024. <https://doi.org/10.1038/s42003-023-05689-y>
- Rivara, C. B.; Sherwood, C. C.; Bouras, C.; Hof, P. R. Stereologic characterization and spatial
  distribution patterns of Betz cells in the human primary motor cortex. *The Anatomical Record*,
  270A(2), 137–151, 2003. <https://doi.org/10.1002/ar.a.10015>
- Szocsics, P.; Papp, P.; Havas, L.; Watanabe, M.; Maglóczky, Z. Perisomatic innervation and neurochemical
  features of giant pyramidal neurons in both hemispheres of the human primary motor cortex. *Brain
  Structure and Function*, 226(1), 281–296, 2021 (tamanho das células de Betz, 60–110 µm, de Braak e
  Braak 1976). <https://doi.org/10.1007/s00429-020-02182-8>
- Garma, L. D. et al. Interneuron diversity in the human dorsal striatum. *Nature Communications*, 15,
  6164, 2024; a proporção de interneurônios (10,67 %) é da versão preliminar de 2023.
  <https://doi.org/10.1038/s41467-024-50414-w> e <https://pmc.ncbi.nlm.nih.gov/articles/PMC10246286/>
- Alonso-Nanclares, L.; Gonzalez-Soriano, J.; Rodriguez, J. R.; DeFelipe, J. Gender differences in
  human cortical synaptic density. *PNAS*, 105(38), 14615–14619, 2008 (valor citado por Cano-Astorga et al.).
  <https://doi.org/10.1073/pnas.0803652105>
- Pakkenberg, B.; Pelvig, D.; Marner, L. et al. Aging and the human neocortex. *Experimental
  Gerontology*, 38, 95–99, 2003. <https://doi.org/10.1016/S0531-5565(02)00151-1>
- Tang, Y.; Nyengaard, J. R.; De Groot, D. M.; Gundersen, H. J. Total regional and global number of
  synapses in the human brain neocortex. *Synapse*, 41(3), 258–273, 2001.
  <https://doi.org/10.1002/syn.1083>
- Kole, M. H. P.; Ilschner, S. U.; Kampa, B. M. et al. Action potential generation requires a high sodium
  channel density in the axon initial segment. *Nature Neuroscience*, 11, 178–186, 2008.
  <https://doi.org/10.1038/nn2040>
- García-Cabezas, M. Á.; Barbas, H. Area 4 has layer IV in adult primates. *European Journal of Neuroscience*,
  39(11), 1824–1834, 2014. <https://doi.org/10.1111/ejn.12585>
- García-Cabezas, M. Á.; Hacker, J. L.; Zikopoulos, B. A protocol for cortical type analysis of the human
  neocortex applied on histological samples, the atlas of von Economo and Koskinas, and magnetic resonance
  imaging. *Frontiers in Neuroanatomy*, 14, 576015, 2020. <https://doi.org/10.3389/fnana.2020.576015>
- Scholtens, L. H.; de Reus, M. A.; van den Heuvel, M. P. Linking contemporary high resolution magnetic
  resonance imaging to the von Economo legacy: a study on the comparison of MRI cortical thickness and
  histological measurements of cortical structure. *Human Brain Mapping*, 36(8), 3038–3046, 2015.
  <https://doi.org/10.1002/hbm.22826>
- Zilles, K. Brodmann: a pioneer of human brain mapping — his impact on concepts of cortical organization.
  *Brain*, 141(11), 3262–3278, 2018. <https://doi.org/10.1093/brain/awy273>
- de Flores, R.; Berron, D.; Ding, S.-L. et al. Characterization of hippocampal subfields using ex vivo MRI and
  histology data: lessons for in vivo segmentation. *Hippocampus*, 30(6), 545–564, 2020.
  <https://doi.org/10.1002/hipo.23172>
- Oberheim, N. A.; Takano, T.; Han, X. et al. Uniquely hominid features of adult human astrocytes. *Journal of
  Neuroscience*, 29(10), 3276–3287, 2009. <https://doi.org/10.1523/JNEUROSCI.4707-08.2009>
- Fang, R.; Xia, C.; Close, J. L. et al. Conservation and divergence of cortical cell organization in human and
  mouse revealed by MERFISH. *Science*, 377(6601), 56–62, 2022. <https://doi.org/10.1126/science.abm1741>
- Rasia-Filho, A. A.; Guerra, K. T. K.; Vásquez, C. E. et al. The subcortical-allocortical-neocortical continuum
  for the emergence and morphological heterogeneity of pyramidal neurons in the human brain. *Frontiers in
  Synaptic Neuroscience*, 13, 616607, 2021. <https://doi.org/10.3389/fnsyn.2021.616607>
- Sato, F.; Lavallée, P.; Lévesque, M.; Parent, A. Single-axon tracing study of neurons of the external segment
  of the globus pallidus in primate. *Journal of Comparative Neurology*, 417(1), 17–31, 2000.
  <https://pubmed.ncbi.nlm.nih.gov/10660885/>

Lido em parte (densidade, tamanho relativo e forma dos interneurônios colinérgicos):

- Bernácer, J.; Prensa, L.; Giménez-Amaya, J. M. Cholinergic interneurons are differentially distributed in the human
  striatum. *PLoS ONE*, 2(11), e1174, 2007. <https://doi.org/10.1371/journal.pone.0001174>

### Sobre os núcleos do tronco encefálico e do subtálamo

Lidos em parte (os trechos de onde vêm os números):

- Rudow, G.; O'Brien, R.; Savonenko, A. V. et al. Morphometry of the human substantia nigra in ageing and Parkinson's
  disease. *Acta Neuropathologica*, 115(4), 461–470, 2008. <https://doi.org/10.1007/s00401-008-0352-8>
- Di Lorenzo Alho, A. T.; Suemoto, C. K.; Polichiso, L. et al. Three-dimensional and stereological characterization of the
  human substantia nigra during aging. *Brain Structure and Function*, 221(7), 3393–3403, 2016.
  <https://doi.org/10.1007/s00429-015-1108-6>
- Sharma, Y.; Xu, T.; Graf, W. M. et al. Comparative anatomy of the locus coeruleus in humans and nonhuman primates.
  *Journal of Comparative Neurology*, 518(7), 963–971, 2010. <https://doi.org/10.1002/cne.22249>
- Bokulić, E.; Medenica, T.; Knezović, V. et al. The stereological analysis and spatial distribution of neurons in the
  human subthalamic nucleus. *Frontiers in Neuroanatomy*, 15, 749390, 2021. <https://doi.org/10.3389/fnana.2021.749390>
- Zwirner, J.; Möbius, D.; Bechmann, I. et al. Subthalamic nucleus volumes are highly consistent but decrease
  age-dependently: a combined magnetic resonance imaging and stereology approach in humans. *Human Brain Mapping*,
  38(2), 909–922, 2017. <https://doi.org/10.1002/hbm.23427>
- Stacho, M.; Häusler, A. N.; Brandstetter, A. et al. Phylogenetic reduction of the magnocellular red nucleus in primates
  and inter-subject variability in humans. *Frontiers in Neuroanatomy*, 18, 1331305, 2024.
  <https://doi.org/10.3389/fnana.2024.1331305>

Vistos em resumo:

- German, D. C.; Walker, B. S.; Manaye, K. et al. The human locus coeruleus: computer reconstruction of cellular
  distribution. *Journal of Neuroscience*, 8(5), 1776–1788, 1988. <https://doi.org/10.1523/JNEUROSCI.08-05-01776.1988>
- Baker, K. G.; Halliday, G. M.; Hornung, J. P. et al. Distribution, morphology and number of monoamine-synthesizing and
  substance P-containing neurons in the human dorsal raphe nucleus. *Neuroscience*, 42(3), 757–775, 1991.
  <https://doi.org/10.1016/0306-4522(91)90043-N>
- Manaye, K. F.; Zweig, R.; Wu, D. et al. Quantification of cholinergic and select non-cholinergic mesopontine neuronal
  populations in the human brain. *Neuroscience*, 89(3), 759–770, 1999. <https://doi.org/10.1016/S0306-4522(98)00380-7>
- Sos, K. E.; Mayer, M. I.; Cserép, C. et al. Cellular architecture and transmitter phenotypes of neurons of the mouse
  median raphe region. *Brain Structure and Function*, 222(1), 287–299, 2017. <https://doi.org/10.1007/s00429-016-1217-x>

### Sobre os nomes, as funções e as áreas de Brodmann das regiões

Nomes e áreas. A terminologia e os arquivos dos dois atlas foram usados diretamente; os artigos, vistos em resumo:

- FIPAT. *Terminologia Neuroanatomica*. Federative International Programme for Anatomical Terminology, 2017.
  <https://libraries.dal.ca/Fipat/tna.html>
- Van Essen, D. C. A Population-Average, Landmark- and Surface-based (PALS) atlas of human cerebral cortex.
  *NeuroImage*, 28(3), 635–662, 2005. <https://doi.org/10.1016/j.neuroimage.2005.06.058>
- Pijnenburg, R.; Scholtens, L. H.; Ardesch, D. J. et al. Myelo- and cytoarchitectonic microstructural and functional
  human cortical atlases reconstructed in common MRI space. *NeuroImage*, 239, 118274, 2021.
  <https://doi.org/10.1016/j.neuroimage.2021.118274>
- Zilles, K.; Amunts, K. Centenary of Brodmann's map — conception and fate. *Nature Reviews Neuroscience*, 11(2),
  139–145, 2010. <https://doi.org/10.1038/nrn2776>

Funções descritas no painel, por região. Vistos em resumo:

- **Giro frontal superior.** Nachev, P.; Kennard, C.; Husain, M. Functional role of the supplementary and
  pre-supplementary motor areas. *Nature Reviews Neuroscience*, 9(11), 856–869, 2008. <https://doi.org/10.1038/nrn2478>
- du Boisgueheneuc, F.; Levy, R.; Volle, E. et al. Functions of the left superior frontal gyrus in humans: a lesion
  study. *Brain*, 129(12), 3315–3328, 2006. <https://doi.org/10.1093/brain/awl244>
- Goldberg, I. I.; Harel, M.; Malach, R. When the brain loses its self: prefrontal inactivation during sensorimotor
  processing. *Neuron*, 50(2), 329–339, 2006. <https://doi.org/10.1016/j.neuron.2006.03.015>
- **Giro frontal médio.** Petrides, M. Lateral prefrontal cortex: architectonic and functional organization.
  *Philosophical Transactions of the Royal Society B*, 360(1456), 781–795, 2005.
  <https://doi.org/10.1098/rstb.2005.1631>
- Miller, E. K.; Cohen, J. D. An integrative theory of prefrontal cortex function. *Annual Review of Neuroscience*, 24,
  167–202, 2001. <https://doi.org/10.1146/annurev.neuro.24.1.167>
- Kim, C.; Johnson, N. F.; Cilles, S. E. et al. Common and distinct mechanisms of cognitive flexibility in prefrontal
  cortex. *Journal of Neuroscience*, 31(13), 4771–4779, 2011. <https://doi.org/10.1523/JNEUROSCI.5923-10.2011>
- Vernet, M.; Quentin, R.; Chanes, L. et al. Frontal eye field, where art thou? Anatomy, function, and non-invasive
  manipulation of frontal regions involved in eye movements and associated cognitive operations. *Frontiers in
  Integrative Neuroscience*, 8, 66, 2014. <https://doi.org/10.3389/fnint.2014.00066>
- **Giro frontal inferior.** Amunts, K.; Schleicher, A.; Bürgel, U. et al. Broca's region revisited: cytoarchitecture
  and intersubject variability. *Journal of Comparative Neurology*, 412(2), 319–341, 1999.
  <https://doi.org/10.1002/(SICI)1096-9861(19990920)412:2%3C319::AID-CNE10%3E3.0.CO;2-7>
- Friederici, A. D. The brain basis of language processing: from structure to function. *Physiological Reviews*, 91(4),
  1357–1392, 2011. <https://doi.org/10.1152/physrev.00006.2011>
- Badre, D.; Wagner, A. D. Left ventrolateral prefrontal cortex and the cognitive control of memory. *Neuropsychologia*,
  45(13), 2883–2901, 2007. <https://doi.org/10.1016/j.neuropsychologia.2007.06.015>
- Aron, A. R.; Robbins, T. W.; Poldrack, R. A. Inhibition and the right inferior frontal cortex: one decade on. *Trends
  in Cognitive Sciences*, 18(4), 177–185, 2014. <https://doi.org/10.1016/j.tics.2013.12.003>
- **Córtex orbitofrontal.** Kringelbach, M. L.; Rolls, E. T. The functional neuroanatomy of the human orbitofrontal
  cortex: evidence from neuroimaging and neuropsychology. *Progress in Neurobiology*, 72(5), 341–372, 2004.
  <https://doi.org/10.1016/j.pneurobio.2004.03.006>
- **Polo frontal.** Mansouri, F. A.; Koechlin, E.; Rosa, M. G. P. et al. Managing competing goals - a key role for the
  frontopolar cortex. *Nature Reviews Neuroscience*, 18(11), 645–657, 2017. <https://doi.org/10.1038/nrn.2017.111>
- Fleming, S. M.; Weil, R. S.; Nagy, Z. et al. Relating introspective accuracy to individual differences in brain
  structure. *Science*, 329(5998), 1541–1543, 2010. <https://doi.org/10.1126/science.1191883>
- **Giro pré-central.** Geyer, S.; Ledberg, A.; Schleicher, A. et al. Two different areas within the primary motor
  cortex of man. *Nature*, 382(6594), 805–807, 1996. <https://doi.org/10.1038/382805a0>
- Gordon, E. M.; Chauvin, R. J.; Van, A. N. et al. A somato-cognitive action network alternates with effector regions in
  motor cortex. *Nature*, 617(7960), 351–359, 2023. <https://doi.org/10.1038/s41586-023-05964-2>
- **Lóbulo paracentral.** Yani, M. S.; Wondolowski, J. H.; Eckel, S. P. et al. Distributed representation of pelvic
  floor muscles in human motor cortex. *Scientific Reports*, 8(1), 7213, 2018.
  <https://doi.org/10.1038/s41598-018-25705-0>
- Asavasopon, S.; Rana, M.; Kirages, D. J. et al. Cortical activation associated with muscle synergies of the human male
  pelvic floor. *Journal of Neuroscience*, 34(41), 13811–13818, 2014. <https://doi.org/10.1523/JNEUROSCI.2073-14.2014>
- **Giro pós-central.** Geyer, S.; Schleicher, A.; Zilles, K. Areas 3a, 3b, and 1 of human primary somatosensory cortex.
  *NeuroImage*, 10(1), 63–83, 1999. <https://doi.org/10.1006/nimg.1999.0440>
- Vierck, C. J.; Whitsel, B. L.; Favorov, O. V. et al. Role of primary somatosensory cortex in the coding of pain.
  *Pain*, 154(3), 334–344, 2013. <https://doi.org/10.1016/j.pain.2012.10.021>
- **Lóbulo parietal superior.** Culham, J. C.; Valyear, K. F. Human parietal cortex in action. *Current Opinion in
  Neurobiology*, 16(2), 205–212, 2006. <https://doi.org/10.1016/j.conb.2006.03.005>
- Wolpert, D. M.; Goodbody, S. J.; Husain, M. Maintaining internal representations: the role of the human superior
  parietal lobe. *Nature Neuroscience*, 1(6), 529–533, 1998. <https://doi.org/10.1038/2245>
- **Giro angular.** Seghier, M. L. The angular gyrus: multiple functions and multiple subdivisions. *The
  Neuroscientist*, 19(1), 43–61, 2013. <https://doi.org/10.1177/1073858412440596>
- **Giro supramarginal.** Hartwigsen, G.; Baumgaertner, A.; Price, C. J. et al. Phonological decisions require both the
  left and right supramarginal gyri. *PNAS*, 107(38), 16494–16499, 2010. <https://doi.org/10.1073/pnas.1008121107>
- Silani, G.; Lamm, C.; Ruff, C. C. et al. Right supramarginal gyrus is crucial to overcome emotional egocentricity bias
  in social judgments. *Journal of Neuroscience*, 33(39), 15466–15476, 2013.
  <https://doi.org/10.1523/JNEUROSCI.1488-13.2013>
- Buxbaum, L. J.; Shapiro, A. D.; Coslett, H. B. Critical brain regions for tool-related and imitative actions: a
  componential analysis. *Brain*, 137(7), 1971–1985, 2014. <https://doi.org/10.1093/brain/awu111>
- **Pré-cúneo.** Cavanna, A. E.; Trimble, M. R. The precuneus: a review of its functional anatomy and behavioural
  correlates. *Brain*, 129(3), 564–583, 2006. <https://doi.org/10.1093/brain/awl004>
- **Rede de modo padrão.** Buckner, R. L.; Andrews-Hanna, J. R.; Schacter, D. L. The brain's default network: anatomy,
  function, and relevance to disease. *Annals of the New York Academy of Sciences*, 1124, 1–38, 2008.
  <https://doi.org/10.1196/annals.1440.011>
- **Giro temporal superior e giro de Heschl.** Binder, J. R. The Wernicke area: Modern evidence and a reinterpretation.
  *Neurology*, 85(24), 2170–2175, 2015. <https://doi.org/10.1212/WNL.0000000000002219>
- Morosan, P.; Rademacher, J.; Schleicher, A. et al. Human primary auditory cortex: cytoarchitectonic subdivisions and
  mapping into a spatial reference system. *NeuroImage*, 13(4), 684–701, 2001. <https://doi.org/10.1006/nimg.2000.0715>
- Da Costa, S.; van der Zwaag, W.; Marques, J. P. et al. Human primary auditory cortex follows the shape of Heschl's
  gyrus. *Journal of Neuroscience*, 31(40), 14067–14075, 2011. <https://doi.org/10.1523/JNEUROSCI.2000-11.2011>
- **Sulco temporal superior.** Deen, B.; Koldewyn, K.; Kanwisher, N. et al. Functional Organization of Social Perception
  and Cognition in the Superior Temporal Sulcus. *Cerebral Cortex*, 25(11), 4596–4609, 2015.
  <https://doi.org/10.1093/cercor/bhv111>
- **Giro temporal médio.** Binder, J. R.; Desai, R. H.; Graves, W. W. et al. Where is the semantic system? A critical
  review and meta-analysis of 120 functional neuroimaging studies. *Cerebral Cortex*, 19(12), 2767–2796, 2009.
  <https://doi.org/10.1093/cercor/bhp055>
- Malikovic, A.; Amunts, K.; Schleicher, A. et al. Cytoarchitectonic analysis of the human extrastriate cortex in the
  region of V5/MT+: a probabilistic, stereotaxic map of area hOc5. *Cerebral Cortex*, 17(3), 562–574, 2007.
  <https://doi.org/10.1093/cercor/bhj181>
- **Giro temporal inferior.** Conway, B. R. The Organization and Operation of Inferior Temporal Cortex. *Annual Review
  of Vision Science*, 4, 381–402, 2018. <https://doi.org/10.1146/annurev-vision-091517-034202>
- **Giro fusiforme.** Weiner, K. S.; Zilles, K. The anatomical and functional specialization of the fusiform gyrus.
  *Neuropsychologia*, 83, 48–62, 2016. <https://doi.org/10.1016/j.neuropsychologia.2015.06.033>
- Grill-Spector, K.; Weiner, K. S. The functional architecture of the ventral temporal cortex and its role in
  categorization. *Nature Reviews Neuroscience*, 15(8), 536–548, 2014. <https://doi.org/10.1038/nrn3747>
- Dehaene, S.; Cohen, L. The unique role of the visual word form area in reading. *Trends in Cognitive Sciences*, 15(6),
  254–262, 2011. <https://doi.org/10.1016/j.tics.2011.04.003>
- **Córtex entorrinal.** Jacobs, J.; Weidemann, C. T.; Miller, J. F. et al. Direct recordings of grid-like neuronal
  activity in human spatial navigation. *Nature Neuroscience*, 16(9), 1188–1190, 2013. <https://doi.org/10.1038/nn.3466>
- Braak, H.; Braak, E. Neuropathological stageing of Alzheimer-related changes. *Acta Neuropathologica*, 82(4), 239–259,
  1991. <https://doi.org/10.1007/BF00308809>
- **Giro para-hipocampal.** Aminoff, E. M.; Kveraga, K.; Bar, M. The role of the parahippocampal cortex in cognition.
  *Trends in Cognitive Sciences*, 17(8), 379–390, 2013. <https://doi.org/10.1016/j.tics.2013.06.009>
- **Polo temporal.** Olson, I. R.; Plotzker, A.; Ezzyat, Y. The Enigmatic temporal pole: a review of findings on social
  and emotional processing. *Brain*, 130(7), 1718–1731, 2007. <https://doi.org/10.1093/brain/awm052>
- **Lobo occipital.** Amunts, K.; Malikovic, A.; Mohlberg, H. et al. Brodmann's areas 17 and 18 brought into stereotaxic
  space-where and how variable? *NeuroImage*, 11(1), 66–84, 2000. <https://doi.org/10.1006/nimg.1999.0516>
- DeYoe, E. A.; Carman, G. J.; Bandettini, P. et al. Mapping striate and extrastriate visual areas in human cerebral
  cortex. *PNAS*, 93(6), 2382–2386, 1996. <https://doi.org/10.1073/pnas.93.6.2382>
- Wandell, B. A.; Dumoulin, S. O.; Brewer, A. A. Visual field maps in human cortex. *Neuron*, 56(2), 366–383, 2007.
  <https://doi.org/10.1016/j.neuron.2007.10.012>
- Grill-Spector, K.; Kourtzi, Z.; Kanwisher, N. The lateral occipital complex and its role in object recognition.
  *Vision Research*, 41(10–11), 1409–1422, 2001. <https://doi.org/10.1016/S0042-6989(01)00073-6>
- Palejwala, A. H.; Dadario, N. B.; Young, I. M. et al. Anatomy and White Matter Connections of the Lingual Gyrus and
  Cuneus. *World Neurosurgery*, 151, e426–e437, 2021. <https://doi.org/10.1016/j.wneu.2021.04.050>
- Mechelli, A.; Humphreys, G. W.; Mayall, K. et al. Differential effects of word length and visual contrast in the
  fusiform and lingual gyri during reading. *Proceedings of the Royal Society B*, 267(1455), 1909–1913, 2000.
  <https://doi.org/10.1098/rspb.2000.1229>
- **Cíngulo.** Vogt, B. A. Pain and emotion interactions in subregions of the cingulate gyrus. *Nature Reviews
  Neuroscience*, 6(7), 533–544, 2005. <https://doi.org/10.1038/nrn1704>
- Bush, G.; Luu, P.; Posner, M. I. Cognitive and emotional influences in anterior cingulate cortex. *Trends in Cognitive
  Sciences*, 4(6), 215–222, 2000. <https://doi.org/10.1016/S1364-6613(00)01483-2>
- Etkin, A.; Egner, T.; Kalisch, R. Emotional processing in anterior cingulate and medial prefrontal cortex. *Trends in
  Cognitive Sciences*, 15(2), 85–93, 2011. <https://doi.org/10.1016/j.tics.2010.11.004>
- Shackman, A. J.; Salomons, T. V.; Slagter, H. A. et al. The integration of negative affect, pain and cognitive control
  in the cingulate cortex. *Nature Reviews Neuroscience*, 12(3), 154–167, 2011. <https://doi.org/10.1038/nrn2994>
- Leech, R.; Sharp, D. J. The role of the posterior cingulate cortex in cognition and disease. *Brain*, 137(1), 12–32,
  2014. <https://doi.org/10.1093/brain/awt162>
- Vann, S. D.; Aggleton, J. P.; Maguire, E. A. What does the retrosplenial cortex do? *Nature Reviews Neuroscience*,
  10(11), 792–802, 2009. <https://doi.org/10.1038/nrn2733>
- **Ínsula.** Craig, A. D. How do you feel — now? The anterior insula and human awareness. *Nature Reviews
  Neuroscience*, 10(1), 59–70, 2009. <https://doi.org/10.1038/nrn2555>
- Small, D. M. Taste representation in the human insula. *Brain Structure and Function*, 214(5–6), 551–561, 2010.
  <https://doi.org/10.1007/s00429-010-0266-9>
- Uddin, L. Q.; Nomi, J. S.; Hébert-Seropian, B. et al. Structure and Function of the Human Insula. *Journal of Clinical
  Neurophysiology*, 34(4), 300–306, 2017. <https://doi.org/10.1097/WNP.0000000000000377>
- Holtmann, O.; Bruchmann, M.; Mönig, C. et al. Lateralized Deficits of Disgust Processing After Insula-Basal Ganglia
  Damage. *Frontiers in Psychology*, 11, 1429, 2020. <https://doi.org/10.3389/fpsyg.2020.01429>
- **Tálamo.** Sherman, S. M. Thalamus plays a central role in ongoing cortical functioning. *Nature Neuroscience*,
  19(4), 533–541, 2016. <https://doi.org/10.1038/nn.4269>
- McCormick, D. A.; Bal, T. Sleep and arousal: thalamocortical mechanisms. *Annual Review of Neuroscience*, 20, 185–215,
  1997. <https://doi.org/10.1146/annurev.neuro.20.1.185>
- Halassa, M. M.; Kastner, S. Thalamic functions in distributed cognitive control. *Nature Neuroscience*, 20(12),
  1669–1679, 2017. <https://doi.org/10.1038/s41593-017-0020-1>
- Courtiol, E.; Wilson, D. A. The olfactory thalamus: unanswered questions about the role of the mediodorsal thalamic
  nucleus in olfaction. *Frontiers in Neural Circuits*, 9, 49, 2015. <https://doi.org/10.3389/fncir.2015.00049>
- **Núcleos da base.** Lanciego, J. L.; Luquin, N.; Obeso, J. A. Functional neuroanatomy of the basal ganglia. *Cold
  Spring Harbor Perspectives in Medicine*, 2(12), a009621, 2012. <https://doi.org/10.1101/cshperspect.a009621>
- Grahn, J. A.; Parkinson, J. A.; Owen, A. M. The cognitive functions of the caudate nucleus. *Progress in
  Neurobiology*, 86(3), 141–155, 2008. <https://doi.org/10.1016/j.pneurobio.2008.09.004>
- Balleine, B. W.; O'Doherty, J. P. Human and rodent homologies in action control: corticostriatal determinants of
  goal-directed and habitual action. *Neuropsychopharmacology*, 35(1), 48–69, 2010.
  <https://doi.org/10.1038/npp.2009.131>
- Haber, S. N.; Knutson, B. The reward circuit: linking primate anatomy and human imaging. *Neuropsychopharmacology*,
  35(1), 4–26, 2010. <https://doi.org/10.1038/npp.2009.129>
- Hikosaka, O.; Takikawa, Y.; Kawagoe, R. Role of the basal ganglia in the control of purposive saccadic eye movements.
  *Physiological Reviews*, 80(3), 953–978, 2000. <https://doi.org/10.1152/physrev.2000.80.3.953>
- Hamani, C.; Saint-Cyr, J. A.; Fraser, J. et al. The subthalamic nucleus in the context of movement disorders. *Brain*,
  127(1), 4–20, 2004. <https://doi.org/10.1093/brain/awh029>
- **Hipotálamo.** Saper, C. B.; Lowell, B. B. The hypothalamus. *Current Biology*, 24(23), R1111–R1116, 2014.
  <https://doi.org/10.1016/j.cub.2014.10.023>
  (sem resumo; conferido só o registro)
- **Hipocampo.** Burgess, N.; Maguire, E. A.; O'Keefe, J. The human hippocampus and spatial and episodic memory.
  *Neuron*, 35(4), 625–641, 2002. <https://doi.org/10.1016/s0896-6273(02)00830-9>
- Ekstrom, A. D.; Kahana, M. J.; Caplan, J. B. et al. Cellular networks underlying human spatial navigation. *Nature*,
  425(6954), 184–188, 2003. <https://doi.org/10.1038/nature01964>
- **Amígdala.** Janak, P. H.; Tye, K. M. From circuits to behaviour in the amygdala. *Nature*, 517(7534), 284–292, 2015.
  <https://doi.org/10.1038/nature14188>
- **Cerebelo.** Manto, M.; Bower, J. M.; Conforto, A. B. et al. Consensus paper: roles of the cerebellum in motor
  control — the diversity of ideas on cerebellar involvement in movement. *Cerebellum*, 11(2), 457–487, 2012.
  <https://doi.org/10.1007/s12311-011-0331-9>
- Schmahmann, J. D. The cerebellum and cognition. *Neuroscience Letters*, 688, 62–75, 2019.
  <https://doi.org/10.1016/j.neulet.2018.07.005>
- **Corpo caloso.** Hofer, S.; Frahm, J. Topography of the human corpus callosum revisited — comprehensive fiber
  tractography using diffusion tensor magnetic resonance imaging. *NeuroImage*, 32(3), 989–994, 2006.
  <https://doi.org/10.1016/j.neuroimage.2006.05.044>
- **Ventrículos.** Sakka, L.; Coll, G.; Chazal, J. Anatomy and physiology of cerebrospinal fluid. *European Annals of
  Otorhinolaryngology, Head and Neck Diseases*, 128(6), 309–316, 2011. <https://doi.org/10.1016/j.anorl.2011.03.002>
- **Tronco encefálico.** Fernández-Gil, M. A.; Palacios-Bote, R.; Leo-Barahona, M. et al. Anatomy of the brainstem: a
  gaze into the stem of life. *Seminars in Ultrasound, CT and MRI*, 31(3), 196–219, 2010.
  <https://doi.org/10.1053/j.sult.2010.03.006>
- Brown, R. E.; Basheer, R.; McKenna, J. T. et al. Control of sleep and wakefulness. *Physiological Reviews*, 92(3),
  1087–1187, 2012. <https://doi.org/10.1152/physrev.00032.2011>
- **Área tegmental ventral.** Morales, M.; Margolis, E. B. Ventral tegmental area: cellular heterogeneity, connectivity
  and behaviour. *Nature Reviews Neuroscience*, 18(2), 73–85, 2017. <https://doi.org/10.1038/nrn.2016.165>
- **Núcleo rubro.** Basile, G. A.; Quartu, M.; Bertino, S. et al. Red nucleus structure and function: from anatomy to
  clinical neurosciences. *Brain Structure and Function*, 226(1), 69–91, 2021.
  <https://doi.org/10.1007/s00429-020-02171-x>
- **Substância cinzenta periaquedutal.** Behbehani, M. M. Functional characteristics of the midbrain periaqueductal
  gray. *Progress in Neurobiology*, 46(6), 575–605, 1995. <https://doi.org/10.1016/0301-0082(95)00009-K>
- Faull, O. K.; Subramanian, H. H.; Ezra, M. et al. The midbrain periaqueductal gray as an integrative and interoceptive
  neural structure for breathing. *Neuroscience and Biobehavioral Reviews*, 98, 135–144, 2019.
  <https://doi.org/10.1016/j.neubiorev.2018.12.020>
- **Núcleos da rafe.** Hornung, J. P. The human raphe nuclei and the serotonergic system. *Journal of Chemical
  Neuroanatomy*, 26(4), 331–343, 2003. <https://doi.org/10.1016/j.jchemneu.2003.10.002>
- Michelsen, K. A.; Prickaerts, J.; Steinbusch, H. W. The dorsal raphe nucleus and serotonin: implications for
  neuroplasticity linked to major depression and Alzheimer's disease. *Progress in Brain Research*, 172, 233–264, 2008.
  <https://doi.org/10.1016/S0079-6123(08)00912-6>
- Monti, J. M. The structure of the dorsal raphe nucleus and its relevance to the regulation of sleep and wakefulness.
  *Sleep Medicine Reviews*, 14(5), 307–317, 2010. <https://doi.org/10.1016/j.smrv.2009.11.004>
- Huang, W.; Ikemoto, S.; Wang, D. V. Median Raphe Nonserotonergic Neurons Modulate Hippocampal Theta Oscillations.
  *Journal of Neuroscience*, 42(10), 1987–1998, 2022. <https://doi.org/10.1523/JNEUROSCI.1536-21.2022>
- **Locus cerúleo.** Sara, S. J. The locus coeruleus and noradrenergic modulation of cognition. *Nature Reviews
  Neuroscience*, 10(3), 211–223, 2009. <https://doi.org/10.1038/nrn2573>
- Weinshenker, D. Long Road to Ruin: Noradrenergic Dysfunction in Neurodegenerative Disease. *Trends in Neurosciences*,
  41(4), 211–223, 2018. <https://doi.org/10.1016/j.tins.2018.01.010>
- **Núcleos laterodorsal e pedunculopontino.** Wang, H. L.; Morales, M. Pedunculopontine and laterodorsal tegmental
  nuclei contain distinct populations of cholinergic, glutamatergic and GABAergic neurons in the rat. *European Journal
  of Neuroscience*, 29(2), 340–358, 2009. <https://doi.org/10.1111/j.1460-9568.2008.06576.x>
- Kaneda, K. Neuroplasticity in cholinergic neurons of the laterodorsal tegmental nucleus contributes to the development
  of cocaine addiction. *European Journal of Neuroscience*, 50(3), 2239–2246, 2019. <https://doi.org/10.1111/ejn.13962>
- Mena-Segovia, J.; Bolam, J. P. Rethinking the Pedunculopontine Nucleus: From Cellular Organization to Function.
  *Neuron*, 94(1), 7–18, 2017. <https://doi.org/10.1016/j.neuron.2017.02.027>
- Thevathasan, W.; Debu, B.; Aziz, T. et al. Pedunculopontine nucleus deep brain stimulation in Parkinson's disease: A
  clinical review. *Movement Disorders*, 33(1), 10–20, 2018. <https://doi.org/10.1002/mds.27098>
- **Complexo parabraquial.** Chiang, M. C.; Bowen, A.; Schier, L. A. et al. Parabrachial Complex: A Hub for Pain and
  Aversion. *Journal of Neuroscience*, 39(42), 8225–8230, 2019. <https://doi.org/10.1523/JNEUROSCI.1162-19.2019>
- Kaur, S.; Pedersen, N. P.; Yokota, S. et al. Glutamatergic signaling from the parabrachial nucleus plays a critical
  role in hypercapnic arousal. *Journal of Neuroscience*, 33(18), 7627–7640, 2013.
  <https://doi.org/10.1523/JNEUROSCI.0173-13.2013>
- **Formação reticular.** Torterolo, P.; Sampogna, S.; Chase, M. H. MCHergic projections to the nucleus pontis oralis
  participate in the control of active (REM) sleep. *Brain Research*, 1268, 76–87, 2009.
  <https://doi.org/10.1016/j.brainres.2009.02.055>
- Wang, N.; Perkins, E.; Zhou, L. et al. Reticular Formation Connections Underlying Horizontal Gaze: The Central
  Mesencephalic Reticular Formation (cMRF) as a Conduit for the Collicular Saccade Signal. *Frontiers in Neuroanatomy*,
  11, 36, 2017. <https://doi.org/10.3389/fnana.2017.00036>
- Bohlen, M. O.; Warren, S.; May, P. J. Is the central mesencephalic reticular formation a purely horizontal gaze
  center? *Brain Structure and Function*, 227(7), 2367–2393, 2022. <https://doi.org/10.1007/s00429-022-02532-8>

### Sobre a sinapse

Lidos (no todo ou em parte) durante a criação:

- Schikorski, T.; Stevens, C. F. Quantitative ultrastructural analysis of hippocampal excitatory
  synapses. *Journal of Neuroscience*, 17(15), 5858–5867, 1997 (texto até a metade e tabela 1).
  <https://doi.org/10.1523/JNEUROSCI.17-15-05858.1997>
- Yakoubi, R.; Rollenhagen, A.; von Lehe, M. et al. Ultrastructural heterogeneity of layer 4 excitatory
  synaptic boutons in the adult human temporal lobe neocortex. *eLife*, 8, e48373, 2019 (resultados e
  tabelas, com os valores da camada 5 humana que o artigo compara). No texto, alguns valores diferem
  dos das tabelas (sinapses em espinhos: 76,6 %, ~82 % ou ~85 %; astrócitos: ~80 % ou ~85 %); aqui
  valem os menores. O diâmetro das vesículas que o artigo dá (19,8 nm) é muito menor que o das outras
  fontes e não foi usado. <https://doi.org/10.7554/eLife.48373>
- Takamori, S.; Holt, M.; Stenius, K. et al. Molecular anatomy of a trafficking organelle. *Cell*,
  127(4), 831–846, 2006 (tabela 2 e discussão). <https://doi.org/10.1016/j.cell.2006.10.030>
- Racca, C.; Stephenson, F. A.; Streit, P.; Roberts, J. D. B.; Somogyi, P. NMDA receptor content of
  synapses in stratum radiatum of the hippocampal CA1 area. *Journal of Neuroscience*, 20(7),
  2512–2522, 2000. <https://doi.org/10.1523/JNEUROSCI.20-07-02512.2000>
- Zheng, K.; Scimemi, A.; Rusakov, D. A. Receptor actions of synaptically released glutamate: the role of
  transporters on the scale from nanometers to microns. *Biophysical Journal*, 95(10), 4584–4596, 2008
  (resumo, métodos e resultados até a figura 3; coeficientes de difusão do glutamato). <https://doi.org/10.1529/biophysj.108.129874>
- Hunt, S.; Leibner, Y.; Mertens, E. J. et al. Strong and reliable synaptic communication between pyramidal
  neurons in adult human cerebral cortex. *Cerebral Cortex*, 33(6), 2857–2878, 2023 (resumo, métodos, legenda da figura 1 e os valores citados dos resultados).
  <https://doi.org/10.1093/cercor/bhac246>
- Liu, Y.-T.; Tao, C.-L.; Zhang, X. et al. Mesophasic organization of GABA(A) receptors in hippocampal inhibitory
  synapses. *Nature Neuroscience*, 23(12), 1589–1596, 2020. <https://doi.org/10.1038/s41593-020-00729-w>
- Tao, C.-L.; Liu, Y.-T.; Sun, R. et al. Differentiation and characterization of excitatory and inhibitory synapses by
  cryo-electron tomography and correlative microscopy. *Journal of Neuroscience*, 38(6), 1493–1510, 2018.
  <https://doi.org/10.1523/JNEUROSCI.1548-17.2017>
- Jin, X.-T.; Galvan, A.; Wichmann, T.; Smith, Y. Localization and function of GABA transporters GAT-1 and GAT-3 in the
  basal ganglia. *Frontiers in Systems Neuroscience*, 5, 63, 2011. <https://doi.org/10.3389/fnsys.2011.00063>
- Henny, P.; Brown, M. T. C.; Northrop, A. et al. Structural correlates of heterogeneous in vivo activity of midbrain
  dopaminergic neurons. *Nature Neuroscience*, 15(4), 613–619, 2012. <https://doi.org/10.1038/nn.3048>
- Brazhnik, E.; Shah, F.; Tepper, J. M. GABAergic afferents activate both GABA(A) and GABA(B) receptors in mouse substantia
  nigra dopaminergic neurons in vivo. *Journal of Neuroscience*, 28(41), 10386–10398, 2008.
  <https://doi.org/10.1523/JNEUROSCI.2387-08.2008>
- Budisantoso, T.; Matsui, K.; Kamasawa, N. et al. Mechanisms underlying signal filtering at a multisynapse contact.
  *Journal of Neuroscience*, 32(7), 2357–2376, 2012. <https://doi.org/10.1523/JNEUROSCI.5243-11.2012>
- Wilson, J. R. Synaptic organization of individual neurons in the macaque lateral geniculate nucleus. *Journal of
  Neuroscience*, 9(8), 2931–2953, 1989. <https://doi.org/10.1523/JNEUROSCI.09-08-02931.1989>
- Bickford, M. E. Synaptic organization of the dorsal lateral geniculate nucleus. *European Journal of Neuroscience*,
  49(7), 938–947, 2019. <https://doi.org/10.1111/ejn.13917>

Vistos só em resumos de busca, sem ler o texto completo:

- Shink, E.; Smith, Y. Differential synaptic innervation of neurons in the internal and external segments of the globus
  pallidus by the GABA- and glutamate-containing terminals in the squirrel monkey. *Journal of Comparative Neurology*,
  358(1), 119–141, 1995. <https://doi.org/10.1002/cne.903580108>
- Sims, R. E.; Woodhall, G. L.; Wilson, C. L.; Stanford, I. M. Functional characterization of GABAergic pallidopallidal and
  striatopallidal synapses in the rat globus pallidus in vitro. *European Journal of Neuroscience*, 28(12), 2401–2408, 2008.
  <https://doi.org/10.1111/j.1460-9568.2008.06546.x>
- Kaneda, K.; Kita, H. Synaptically released GABA activates both pre- and postsynaptic GABA(B) receptors in the rat globus
  pallidus. *Journal of Neurophysiology*, 94(2), 1104–1114, 2005. <https://doi.org/10.1152/jn.00255.2005>
- Sabatini, B. L.; Regehr, W. G. Timing of neurotransmission at fast synapses in the mammalian brain.
  *Nature*, 384, 170–172, 1996. <https://doi.org/10.1038/384170a0>
- Nielsen, T. A.; DiGregorio, D. A.; Silver, R. A. Modulation of glutamate mobility reveals the mechanism
  underlying slow-rising AMPAR EPSCs and the diffusion coefficient in the synaptic cleft. *Neuron*, 42(5),
  757–771, 2004 (o coeficiente de difusão, citado por Zheng et al.). <https://doi.org/10.1016/j.neuron.2004.04.003>
- Watanabe, S.; Rost, B. R.; Camacho-Pérez, M. et al. Ultrafast endocytosis at mouse hippocampal synapses.
  *Nature*, 504(7479), 242–247, 2013. <https://doi.org/10.1038/nature12809>
- Hoxha, E.; Tempia, F.; Lippiello, P.; Miniaci, M. C. Modulation, plasticity and pathophysiology of the parallel
  fiber-Purkinje cell synapse. *Frontiers in Synaptic Neuroscience*, 8, 35, 2016.
  <https://doi.org/10.3389/fnsyn.2016.00035>
- Shepherd, G. M. G.; Harris, K. M. Three-dimensional structure and composition of CA3→CA1 axons in
  rat hippocampal slices: implications for presynaptic connectivity and compartmentalization.
  *Journal of Neuroscience*, 18(20), 8300–8310, 1998.
  <https://doi.org/10.1523/JNEUROSCI.18-20-08300.1998>
- Lehre, K. P.; Danbolt, N. C. The number of glutamate transporter subtype molecules at glutamatergic
  synapses: chemical and stereological quantification in young adult rat brain. *Journal of
  Neuroscience*, 18(21), 8751–8757, 1998.
  <https://doi.org/10.1523/JNEUROSCI.18-21-08751.1998>

### Para conferir os modelos procedurais

Estas obras não foram consultadas valor a valor durante a criação. São referências clássicas onde os
valores dos modelos podem ser conferidos, e as fontes de alguns números gerais citados nos painéis:

- Kandel, E. R.; Koester, J. D.; Mack, S. H.; Siegelbaum, S. A. (orgs.). *Principles of Neural
  Science*. 6. ed. McGraw-Hill, 2021.
- Peters, A.; Palay, S. L.; Webster, H. deF. *The Fine Structure of the Nervous System*. 3. ed.
  Oxford University Press, 1991.
- von Economo, C.; Koskinas, G. N. *Die Cytoarchitektonik der Hirnrinde des erwachsenen Menschen*.
  Springer, 1925.
- Fischl, B.; Dale, A. M. Measuring the thickness of the human cerebral cortex from magnetic resonance
  images. *PNAS*, 97(20), 11050–11055, 2000.
  <https://doi.org/10.1073/pnas.200033797>
- Douglas, R. J.; Martin, K. A. C. Neuronal circuits of the neocortex. *Annual Review of Neuroscience*, 27,
  419–451, 2004.
  <https://doi.org/10.1146/annurev.neuro.27.070203.144152>
- Mountcastle, V. B. The columnar organization of the neocortex. *Brain*, 120(4), 701–722, 1997.
  <https://doi.org/10.1093/brain/120.4.701>
- Harris, K. M.; Kater, S. B. Dendritic spines: cellular specializations imparting both stability
  and flexibility to synaptic function. *Annual Review of Neuroscience*, 17, 341–371, 1994.
  <https://doi.org/10.1146/annurev.ne.17.030194.002013>
- Südhof, T. C. Neurotransmitter release: the last millisecond in the life of a synaptic vesicle.
  *Neuron*, 80(3), 675–690, 2013.
  <https://doi.org/10.1016/j.neuron.2013.10.022>
- Eggermann, E.; Bucurenciu, I.; Goswami, S. P.; Jonas, P. Nanodomain coupling between Ca²⁺ channels
  and sensors of exocytosis at fast mammalian synapses. *Nature Reviews Neuroscience*, 13, 7–21, 2012.
  <https://doi.org/10.1038/nrn3125>

- Aboitiz, F.; Scheibel, A. B.; Fisher, R. S.; Zaidel, E. Fiber composition of the human corpus
  callosum. *Brain Research*, 598, 143–153, 1992.
  <https://doi.org/10.1016/0006-8993(92)90178-C>

- DeFelipe, J.; Alonso-Nanclares, L.; Arellano, J. I. Microstructure of the neocortex: comparative
  aspects. *Journal of Neurocytology*, 31, 299–316, 2002.
  <https://doi.org/10.1023/A:1024130211265>
- Napper, R. M.; Harvey, R. J. Number of parallel fiber synapses on an individual Purkinje cell in the
  cerebellum of the rat. *Journal of Comparative Neurology*, 274(2), 168–177, 1988.
  <https://doi.org/10.1002/cne.902740204>

### Inspiração visual

- brainmaps.org: atlas de lâminas histológicas de alta resolução. Só o estilo de navegação serviu de
  inspiração; nenhum dado foi usado.

## Licença

Desenvolvido por Daniel Hardt Lima • Coautoria: Claude Opus 5.6  
<https://github.com/userhardt>

O código e os textos originais deste projeto estão sob a **licença MIT** (`LICENSE.txt`). Ela não
cobre os dados descritos abaixo nem o Three.js (`vendor/three/LICENSE`, MIT).

### Licença dos dados

As malhas do *Brain for Blender* são de Anderson M. Winkler, liberadas sob a licença **Creative
Commons Atribuição-CompartilhaIgual 3.0** (CC BY-SA 3.0). `data/brain.mesh.gz`, `data/white.mesh.gz` e
`data/brain.json` são obras derivadas e seguem a mesma licença: quem redistribuir esses arquivos, modificados ou não, deve
dar o crédito, manter o aviso de `data/LICENSE-meshes.txt` e usar a mesma licença. Essa licença
permite uso comercial.

`data/nuclei.mesh.gz` (e a entrada `nuclei` do `data/brain.json`) vem de dois atlas: o **CIT168**, de Pauli, Nili e Tyszka
(2018), licença **Creative Commons Atribuição 4.0** (CC BY 4.0), e o **Harvard Ascending Arousal Network Atlas v2.0**,
de Edlow e outros (2023), em domínio público (**CC0**). As formas foram ajustadas a este cérebro, suavizadas e
recortadas pelas malhas dele. Por isso o arquivo é distribuído sob a licença **Creative Commons
Atribuição-CompartilhaIgual 4.0** (CC BY-SA 4.0), com os créditos dos atlas e das malhas.

O crédito aparece também no rodapé, no canto inferior direito do aplicativo,
e a origem de cada dado está em "Origem dos dados", acima, e na aba "Dados e fontes" do aplicativo.
