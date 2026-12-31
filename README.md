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

## Níveis de escala

O zoom é um só, contínuo, sem troca de cena. Funciona como um atlas histológico (no estilo do
brainmaps.org): ao se aproximar do córtex, a vista se inclina até ficar de frente para um corte que
atravessa o cérebro real naquele ponto. A face do corte aparece corada por Nissl e, conforme o zoom
avança, mostra primeiro a faixa do córtex, depois as camadas, as minicolunas e os corpos celulares,
e por fim os neurônios completos em 3D.

| Nível | Escala | Conteúdo | Base |
|---|---|---|---|
| Cérebro inteiro / regiões | 30 cm a 1 cm | Superfície pial real, 68 regiões corticais (atlas Desikan-Killiany) e 32 malhas de estruturas subcorticais (tálamo, núcleos da base, hipocampo, amígdala, cerebelo, tronco, ventrículos, corpo caloso). No cerebelo, folhas e fissuras principais desenhadas por shader sobre a malha | Ressonância de um cérebro real (FreeSurfer); folhas do cerebelo procedurais |
| Corte histológico | 2 cm a 1 mm | Plano de corte que segue o contorno real dos giros e sulcos. A coloração de Nissl é gerada na GPU: córtex com as camadas do tipo de tecido local, substância branca pálida, núcleos subcorticais e ventrículos | Malhas reais + shader procedural |
| Camadas e colunas | 3 mm a 0,4 mm | Corpos celulares em minicolunas (~40 µm), núcleo e nucléolo visíveis, glia e vasos. Por cima, como numa coloração de Golgi, uma amostra de neurônios completos aparece aos poucos, uma célula de cada vez | Modelo procedural baseado em histologia |
| Neurônio | 300 µm a 30 µm | Neurônio em foco em 3D: soma, dendritos afunilados, axônio com segmento inicial e bainha de mielina | Procedural |
| Dendrito e espinhos | 30 µm a 2 µm | Espinhos dendríticos (~1/µm) de formas variadas, sorteadas de um contínuo medido em espinhos humanos (pescoços curtos e longos, cabeças pequenas e grandes, alguns atarracados, ramificados e filopódios), cada um com o botão em passagem (*en passant*) de um axônio fino; superfície do dendrito irregular perto do espinho em foco | Procedural |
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
- **English** (barra superior): a mesma página em inglês, na mesma vista; o botão vira **Português** para voltar. A escolha fica guardada no navegador, e `?lang=en` ou `?lang=pt` no endereço também a definem.
- **Copiar link** (barra superior): copia um link que reabre a vista atual em qualquer nível, do cérebro inteiro à sinapse, com a estrutura selecionada, as cores, os hemisférios visíveis, a transparência e o corte. Abaixo da superfície, o link desce até o corte e monta o mesmo bloco de tecido; como os modelos procedurais usam sementes fixas, voltam os mesmos neurônios.
- **Leitores de tela**: um aviso discreto lê, quando a vista se acomoda, o nível de zoom e um resumo do painel (estrutura, tecido ou célula selecionada), sem ler o painel inteiro a cada mudança. O nível atual fica marcado na barra de níveis.
- **Celular e telas pequenas** (até 900 px de largura ou 560 px de altura): a barra de níveis mostra só o nível atual e abre a lista ao toque; os controles do cérebro ficam atrás de **⚙ Controles**; **Dados e fontes**, **Copiar link** e **English** ficam no menu **⋯**; o painel de informações fica embaixo e pode ser recolhido até o título (**▾**/**▴**; no celular ele já começa recolhido). Tocar fora de um menu ou **Esc** o fecha. Se o aparelho não sustenta a animação, o aplicativo desenha com menos pixels: mede o tempo dos quadros e, abaixo de ~38 quadros por segundo, baixa a resolução em degraus (de 2 até 1 pixel por pixel da tela).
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
- **Em inglês (`?lang=en`):** em nenhum nível sobra texto em português na tela, e nenhum texto ficou sem tradução; os dados (regiões, tecidos, tipos celulares, etapas da sinapse) estão todos traduzidos; a janela de fontes vem do `README.en.md`; a busca aceita nomes nos dois idiomas; e o botão do idioma recarrega a página na mesma vista.

Qualquer erro de script ou mensagem de erro no console reprova o teste. A viagem e o voo usam o
modo de simulação do aplicativo (`?debug&sim=tour`, `?debug&sim=level&to=6`): a lógica real de
cada quadro roda a 60 passos por segundo sem desenhar, então o teste leva segundos e não depende
da placa de vídeo.

O GitHub Actions roda os testes a cada envio e pull request (`.github/workflows/testes.yml`) e
também confere se a janela "Dados e fontes" está em dia com os dois README, em português e em inglês (veja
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

O que segue dados publicados, o que vem de outra espécie e o que é aproximação.

**Real (das malhas):** a forma e a posição de todo o córtex e das estruturas subcorticais, a
divisão do córtex em 68 regiões, os giros e sulcos que o corte histológico acompanha e as
dimensões do cérebro.

### Córtex e células

- **Espessura do córtex.** Os perfis somam 2,5 mm (associativo), 3,5 mm (motor), 2,0 mm (sensorial)
  e 1,8 mm (V1). No atlas de von Economo e Koskinas, o giro pré-central (área FA) tem 3,5 a 4,5 mm e
  o sulco calcarino, 1,8 a 2,3 mm. No BigBrain (o cérebro de um homem de 65 anos, cortado e
  digitalizado a 20 µm), o pré-central passa de 4,5 mm e o calcarino fica entre 1,67 e 2,86 mm
  (Wagstyl et al. 2020). O córtex motor do modelo está na ponta fina dessa faixa.
- **Espessura das camadas.** No perfil associativo, as camadas I a VI ocupam 9, 7, 30, 9, 18 e 27 %
  da espessura. Nas camadas marcadas à mão para treinar a segmentação do BigBrain, as médias,
  convertidas para a soma das seis camadas, são 10, 8, 29, 8, 21 e 25 %. É uma média de exemplos de
  treino, não do atlas inteiro. O mesmo trabalho descreve a camada III espessa no córtex motor e
  fina em V1, e a camada IV larga e subdividida em V1, como nos perfis. As espessuras dos outros
  perfis não foram conferidas camada a camada.
- **Minicolunas.** As células do corte se alinham em colunas a cada 40 µm. No ser humano, as
  minicolunas medem de 35 a ~60 µm, conforme a área (Buxhoeveden e Casanova 2002, visto em resumo).
- **Quantas células.** Num milímetro cúbico de córtex temporal humano reconstruído por microscopia
  eletrônica (H01; Shapson-Coe et al. 2024) há 57.180 células: 16.087 neurônios e 32.315 células da
  glia (20.139 oligodendrócitos e 5.474 astrócitos), além das células dos vasos. Dos neurônios,
  65,5 % têm espinhos (quase todos piramidais) e 29,1 % são interneurônios sem espinhos. O painel do
  córtex associativo usa esses números. O modelo não desenha todas essas células: o corte de Nissl
  tem uma ocupação por camada escolhida a olho, e a amostra de Golgi tem algumas dezenas de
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
  mil a 1 milhão de entradas por célula (Busch e Hansel 2025, vistos em resumo). O modelo usa 2 ou 3
  troncos e a densidade humana, mas a árvore desenhada é bem menor e o desenho para em ~12 mil
  espinhos. As ~175 mil sinapses de fibras paralelas no rato são de Napper e Harvey (1988).
- **Células de Betz.** O corpo celular tem 60 a 110 µm de comprimento (Braak e Braak 1976, citado
  num trabalho de 2021), e as células de Betz são ~1/10 dos piramidais da camada Vb (Rivara et al.
  2003, visto em resumo). O soma piramidal do modelo tem 64 a 89 µm de altura e 50 a 70 µm de largura.
- **Estriado.** Em roedores, ~95 % dos neurônios são espinhosos médios. No estriado dorsal humano,
  os interneurônios foram 10,67 % dos núcleos de neurônios sequenciados (Garma et al., versão de
  2023 do trabalho publicado em 2024; visto em resumo), o que dá ~89 % de espinhosos médios.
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
  ~1 µF/cm² nos roedores (Eyal et al. 2016). Os dendritos geram potenciais de ação de Ca²⁺ (dCaAPs) de
  43,8 ± 13,8 mV e 4,4 ± 1,4 ms de largura, que o TTX não bloqueia e o Cd²⁺ abole; o potencial de ação
  que volta pelo dendrito decai com constante de comprimento de 290 µm (Gidon et al. 2020). Nos
  piramidais da camada V humana, a resistência de entrada dos dendritos distais é de 35,1 MΩ
  (mediana), contra 15,7 MΩ no rato, com registros até 1.834 µm do soma (Beaulieu-Laroche et al.
  2018). O neurônio em foco mostra o segmento inicial do axônio (~40 µm) e, nos axônios mielinizados,
  internodos de 80 µm separados por nós de ~1 µm; esses comprimentos são aproximados. A alta densidade
  de canais de Na⁺ no segmento inicial é de Kole et al. (2008), vista em resumo.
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
| Complexo SNARE | 10 nm, 3 por vesícula ancorada | o complexo completo tem 12 nm; a vesícula tem ~70 sinaptobrevinas e ~15 sinaptotagminas, das quais só uma parte forma complexos | Takamori et al. 2006 |
| Tempo da liberação | etapas 2 a 5 | à temperatura fisiológica, a fusão vem ~60 µs depois da entrada de Ca²⁺ e a resposta começa ~150 µs depois do início do potencial de ação (cerebelo de rato) | Sabatini e Regehr 1996 (resumo) |
| Receptores AMPA / NMDA | 34 / 11 | nas sinapses do CA1 de rato, 8 a 9 partículas de ouro por sinapse para AMPA e 6 a 10 para NMDA; quase todas as sinapses têm NMDA, e ~12 % não têm AMPA | Racca et al. 2000 |
| Transportadores de glutamato do astrócito | 30 desenhados | 12.000 GLT e 3.200 GLAST por µm³ de tecido (CA1 de rato) | Lehre e Danbolt 1998 (resumo) |

As partículas de ouro marcam receptores, mas não são uma contagem de moléculas: o número de
receptores por sinapse não foi achado nos textos lidos, e as dezenas do modelo são uma estimativa.
O modelo fica entre a sinapse de roedor e a humana: a zona ativa e o botão são maiores que no
camundongo e perto dos da camada 5 humana, as vesículas ancoradas são as do camundongo, e o número
de vesículas no botão é bem menor que o humano, para a cena continuar leve. O espinho e o botão em
foco são de uma sinapse excitatória típica, não de uma camada em particular.

A fenda de ~20 nm atravessada "em menos de 1 µs" é uma conta, não uma medida: com o coeficiente de difusão do glutamato
estimado na fenda, ~0,33 µm²/ms (Nielsen et al. 2004, citado por Zheng et al. 2008; em solução livre,
~0,76 µm²/ms), o tempo médio para percorrer 20 nm é x²/2D ≈ 0,6 µs. Os componentes moleculares (canais, SNAREs,
sinaptotagmina, receptores, PSD-95/Homer/Shank, CaMKII, neurexina–neuroligina, mGluR, EAAT,
clatrina, microtúbulos e actina) têm tamanhos e posições aproximados, mas as formas são
simplificadas (grupos de esferas e cilindros), não estruturas atômicas.

**Fisiologia da conexão.** Entre piramidais das camadas II e III do giro temporal médio humano, a
34 °C, 14 % dos pares testados estavam ligados (25 de 185), e as conexões humanas não falharam (0 %,
contra 25 % no camundongo) e foram ~3 vezes mais fortes (Hunt et al. 2023). Os valores medianos usados
no painel e no gráfico de tempo real (PPSE de 1,12 mV, subida de 2,6 ms, decaimento de 31,3 ms, ~4
contatos por conexão, probabilidade de liberação de 0,55) vêm da parte de resultados vista só em
resumo. O gráfico liga cada etapa da animação a um tempo real aproximado, com os 60 µs e 150 µs de
Sabatini e Regehr (1996) e o PPSE de Hunt et al. (2023); a duração da reciclagem ("segundos") não foi
conferida.

### Outras aproximações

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

  As folhas mudam só a luz e a cor; o contorno, a seleção e o corte continuam sendo os da malha.
- *Tipo de tecido de cada região* (lista em "Níveis de escala"): escolhido pela região do atlas,
  sem medir a citoarquitetura deste cérebro. Algumas regiões recebem um perfil simplificado: o córtex
  entorrinal e o para-hipocampal, que não são isocórtex típico, usam o perfil associativo de 6 camadas;
  o giro lingual e o cúneo, que têm parte do V1, também.
- *Metadados das regiões.* Nomes, funções e áreas de Brodmann foram escritos a partir de
  conhecimento geral de neuroanatomia; a correspondência com Brodmann é aproximada.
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
src/section.js            corte histológico: shader da coloração de Nissl e consulta do tecido sob um ponto
src/section-worker.js     fatia das malhas reais e grade de aceleração, num Web Worker (o zoom não trava)
src/micro.js              cena micro (µm): perfis de tecido, tipos celulares, neurônio em foco
src/morph.js              geração procedural de morfologias, shaders de neuritos/pontos, tubos
src/synapse.js            cena nano (nm): sinapse e animação da transmissão
src/cellshape.js          superfícies orgânicas das células (campos de distância + surface nets)
src/spines.js             espinhos e botões do nível micro (formas sorteadas de um contínuo)
src/regions.js            metadados anatômicos (nomes, funções, áreas de Brodmann)
src/i18n.js               idioma da página; troca cada texto pela tradução
src/en.js                 os textos em inglês, pela frase em português
sources.en.html           janela "Data and sources", gerada a partir do README.en.md
data/brain.mesh.gz|json   malhas compactadas (3,4 MB) e índice
data/LICENSE-meshes.txt   licença das malhas (CC BY-SA 3.0)
tools/convert-meshes.ps1  conversor OBJ → binário → brain.mesh.gz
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

Links de vista (botão "Copiar link") ficam depois do `#`: `T` é o ponto em foco (mm), `L` o zoom, `o` os ângulos da órbita, `n` a normal da superfície, `b`, `k` e `bm` o bloco de tecido, e `sel`, `cor`, `ver`, `op` e `corte` os controles do cérebro. Colar um link na mesma aba também funciona.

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
| Malhas 3D: superfície pial com 68 regiões corticais e 32 estruturas subcorticais (~506 mil vértices, ~890 mil triângulos) | *Brain for Blender*, Anderson M. Winkler (brainder.org): arquivos `pial_DK_obj.tar.bz2` e `subcortical_obj.tar.bz2`. Um único cérebro real, com média de 12 aquisições de ressonância processadas no FreeSurfer | `tools/convert-meshes.ps1` e `tools/compress-brain.ps1` convertem os OBJ em binário compacto e o compactam sem perdas, sem editar a geometria → `data/brain.mesh.gz` e `data/brain.json` | Cérebro inteiro, regiões, cortes, corte histológico |
| Divisão do córtex em 34 regiões por hemisfério | Atlas Desikan-Killiany, aplicado pelo FreeSurfer (já vem nas malhas) | Nomes das malhas | Regiões, cores, busca |
| Estruturas subcorticais (tálamo, núcleos da base, hipocampo, amígdala, cerebelo, tronco, ventrículos, corpo caloso) | Segmentação automática do FreeSurfer (`aseg`), já nas malhas | Nomes das malhas | Estruturas internas, busca |
| Nomes, lobos, áreas de Brodmann, descrições e funções | Escritos para este projeto a partir de conhecimento geral de neuroanatomia. A correspondência entre as regiões Desikan-Killiany e as áreas de Brodmann é aproximada | `src/regions.js` | Painel de informações, busca |
| Corte histológico com coloração de Nissl | Gerado na GPU por um shader procedural a partir das malhas. Não são imagens de lâminas reais. O estilo visual se inspira no brainmaps.org, mas nenhum dado de lá foi usado | `src/section.js`, `src/section-worker.js` | Nível do corte histológico |
| Espessura do córtex e das camadas | Atlas de von Economo e Koskinas e BigBrain, como relatados em Wagstyl et al. 2020; proporções das camadas conferidas no perfil associativo | `src/micro.js` (perfis), `src/section.js` | Corte, camadas e colunas |
| Largura das minicolunas | Faixa humana de 35 a 60 µm (Buxhoeveden e Casanova 2002, visto em resumo) | `src/section.js` | Corte (colunas de células) |
| Número de neurônios, de células da glia e de sinapses no encéfalo e no córtex humano | Azevedo et al. 2009, H01 (Shapson-Coe et al. 2024) e contagem por FIB-SEM (Cano-Astorga et al. 2021) | Textos de `src/micro.js` e `src/main.js` | Painéis do cérebro, do córtex e da sinapse |
| Espinhos humanos, células de Purkinje, células de Betz, neurônios do estriado | Ofer et al. 2022 e Eyal et al. 2018 (com os dados de Benavides-Piccione et al. 2013); Shepherd e Harris 1998 (botões, visto em resumo); Busch e Hansel 2025 e Masoli et al. 2024; Rivara et al. 2003; Garma et al. 2024 (os quatro últimos vistos em resumo) | Parâmetros e textos de `src/micro.js`; formas dos espinhos e dos botões em `src/spines.js` | Bloco de tecido, neurônio em foco, dendrito e espinhos |
| Dimensões e composição da sinapse | CA1 de camundongo (Schikorski e Stevens 1997), botões das camadas 4 e 5 do córtex humano (Yakoubi et al. 2019), vesículas sinápticas (Takamori et al. 2006), receptores (Racca et al. 2000), tempo da liberação (Sabatini e Regehr 1996), transportadores (Lehre e Danbolt 1998); tabela em "Precisão" | `src/synapse.js` | Nível da sinapse |
| Circuito da coluna, fisiologia do neurônio e da conexão sináptica | Thomson e Lamy 2007, Eyal et al. 2016, Gidon et al. 2020, Beaulieu-Laroche et al. 2018, Hunt et al. 2023; tabela e notas em "Precisão" | Textos de `src/main.js`; segmento inicial e mielina em `src/micro.js`; gráfico de tempo real em `src/main.js` | Camadas e colunas, neurônio, sinapse |
| Formas das células, das moléculas e dos circuitos | **Modelos procedurais**, gerados por regras e com sementes fixas; formas simplificadas, não reconstruções nem estruturas atômicas | `src/micro.js`, `src/morph.js`, `src/spines.js`, `src/synapse.js`, `src/cellshape.js` | Níveis micro e nano |
| Textos em português e em inglês | Escritos para este projeto | `src/regions.js`, `src/micro.js`, `src/synapse.js`, `src/main.js`, `src/en.js` | Toda a interface |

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

Vistos só em resumos de busca, sem ler o texto completo:

- Buxhoeveden, D. P.; Casanova, M. F. The minicolumn hypothesis in neuroscience. *Brain*, 125(5),
  935–951, 2002. <https://doi.org/10.1093/brain/awf110>
- Benavides-Piccione, R. et al. Age-based comparison of human dendritic spine structure using
  complete three-dimensional reconstructions. *Cerebral Cortex*, 23, 1798–1810, 2013.
- Busch, S. E.; Hansel, C. Non-allometric expansion and enhanced compartmentalization of Purkinje cell
  dendrites in the human cerebellum. *eLife*, 14, RP105013, 2025. <https://elifesciences.org/articles/105013>
- Masoli, S. et al. Human Purkinje cells outperform mouse Purkinje cells in dendritic complexity and
  computational capacity. *Communications Biology*, 2024. <https://pmc.ncbi.nlm.nih.gov/articles/PMC10761885/>
- Rivara, C. B.; Sherwood, C. C.; Bouras, C.; Hof, P. R. Stereologic characterization and spatial
  distribution patterns of Betz cells in the human primary motor cortex. *The Anatomical Record*,
  270A(2), 137–151, 2003. <https://doi.org/10.1002/ar.a.10015>
- Tamanho das células de Betz (60–110 µm, de Braak e Braak 1976), citado em: Perisomatic innervation
  and neurochemical features of giant pyramidal neurons in both hemispheres of the human primary motor
  cortex. *Brain Structure and Function*, 2021. <https://pmc.ncbi.nlm.nih.gov/articles/PMC7817582/>
- Garma, L. D. et al. Interneuron diversity in the human dorsal striatum. *Nature Communications*, 15,
  6164, 2024; a proporção de interneurônios (10,67 %) é da versão preliminar de 2023.
  <https://pmc.ncbi.nlm.nih.gov/articles/PMC11263574/> e <https://pmc.ncbi.nlm.nih.gov/articles/PMC10246286/>
- Alonso-Nanclares, L.; Gonzalez-Soriano, J.; Rodriguez, J. R.; DeFelipe, J. Gender differences in
  human cortical synaptic density. *PNAS*, 105(38), 14615–14619, 2008 (valor citado por Cano-Astorga et al.).
- Pakkenberg, B.; Pelvig, D.; Marner, L. et al. Aging and the human neocortex. *Experimental
  Gerontology*, 38, 95–99, 2003. <https://pubmed.ncbi.nlm.nih.gov/12543266/>
- Tang, Y.; Nyengaard, J. R.; De Groot, D. M.; Gundersen, H. J. Total regional and global number of
  synapses in the human brain neocortex. *Synapse*, 41(3), 258–273, 2001.
  <https://pubmed.ncbi.nlm.nih.gov/11418939/>
- Kole, M. H. P.; Ilschner, S. U.; Kampa, B. M. et al. Action potential generation requires a high sodium
  channel density in the axon initial segment. *Nature Neuroscience*, 11, 178–186, 2008.
  <https://doi.org/10.1038/nn2040>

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
  neurons in adult human cerebral cortex. *Cerebral Cortex*, 33(6), 2857–2878, 2023 (resumo, métodos e legenda da figura 1; os valores dos resultados em resumo).
  <https://doi.org/10.1093/cercor/bhac246>

Vistos só em resumos de busca, sem ler o texto completo:

- Sabatini, B. L.; Regehr, W. G. Timing of neurotransmission at fast synapses in the mammalian brain.
  *Nature*, 384, 170–172, 1996. <https://doi.org/10.1038/384170a0>
- Harris, K. M.; Stevens, J. K. Dendritic spines of CA1 pyramidal cells in the rat hippocampus: serial
  electron microscopy with reference to their biophysical characteristics. *Journal of Neuroscience*,
  9(8), 2982–2997, 1989. <https://doi.org/10.1523/JNEUROSCI.09-08-02982.1989>
- Shepherd, G. M. G.; Harris, K. M. Three-dimensional structure and composition of CA3→CA1 axons in
  rat hippocampal slices: implications for presynaptic connectivity and compartmentalization.
  *Journal of Neuroscience*, 18(20), 8300–8310, 1998.
- Lehre, K. P.; Danbolt, N. C. The number of glutamate transporter subtype molecules at glutamatergic
  synapses: chemical and stereological quantification in young adult rat brain. *Journal of
  Neuroscience*, 18(21), 8751–8757, 1998.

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
- Douglas, R. J.; Martin, K. A. C. Neuronal circuits of the neocortex. *Annual Review of Neuroscience*, 27,
  419–451, 2004.
- Mountcastle, V. B. The columnar organization of the neocortex. *Brain*, 120(4), 701–722, 1997.
- Harris, K. M.; Kater, S. B. Dendritic spines: cellular specializations imparting both stability
  and flexibility to synaptic function. *Annual Review of Neuroscience*, 17, 341–371, 1994.
- Südhof, T. C. Neurotransmitter release: the last millisecond in the life of a synaptic vesicle.
  *Neuron*, 80(3), 675–690, 2013.
- Eggermann, E.; Bucurenciu, I.; Goswami, S. P.; Jonas, P. Nanodomain coupling between Ca²⁺ channels
  and sensors of exocytosis at fast mammalian synapses. *Nature Reviews Neuroscience*, 13, 7–21, 2012.

- Aboitiz, F.; Scheibel, A. B.; Fisher, R. S.; Zaidel, E. Fiber composition of the human corpus
  callosum. *Brain Research*, 598, 143–153, 1992.

- DeFelipe, J.; Alonso-Nanclares, L.; Arellano, J. I. Microstructure of the neocortex: comparative
  aspects. *Journal of Neurocytology*, 31, 299–316, 2002.
- Napper, R. M.; Harvey, R. J. Number of parallel fiber synapses on an individual Purkinje cell in the
  cerebellum of the rat. *Journal of Comparative Neurology*, 274(2), 168–177, 1988.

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
