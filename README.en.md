# Brain Zoom — 3D explorer of the human brain

[Versão em português](README.md)

A 3D viewer with continuous zoom from the whole brain (~15 cm) down to the synapse (~20 nm), about 7
orders of magnitude. The visit starts on the real surface of a human brain, obtained by magnetic
resonance imaging, goes through a histological section with a Nissl stain, enters the layers and
columns of the cortex and reaches the neurons, the dendritic spines and the synapse in molecular
detail.

**Open in the browser:** <https://userhardt.github.io/BrainZoom/?lang=en>

## How to run

There is nothing to install. The start scripts are called `iniciar` ("start" in Portuguese). On
Windows, double-click:

```
iniciar.bat
```

On macOS, double-click:

```
iniciar.command
```

On Linux, in a terminal, inside the project folder:

```
./iniciar.sh
```

Or, in PowerShell (Windows):

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1          # opens http://localhost:8080
```

If port 8080 is busy, the server uses the next free one (8081, 8082...) and shows which it chose.

Use a browser with WebGL2, gzip decompression and module Web Workers (Chrome or Edge 80+, Firefox
114+, Safari 16.4+). Three.js (r160) is in `vendor/` and the brain meshes are in `data/`, so it
works offline. Opening `index.html` straight from the disk (`file://`) does not work, because
browsers block ES modules and `fetch` in that mode.

The page opens in Portuguese; the **English** button in the top bar (or `?lang=en` in the address)
switches it to English, and the browser remembers the choice.

On macOS, the first time, the system may block `iniciar.command` because it came from the internet:
right-click it, choose "Open" and confirm. If the scripts lose their execute permission (for
example, when the folder is copied), run `chmod +x iniciar.sh iniciar.command` or use
`bash iniciar.sh`.

## How the server works

The application is just a set of static files (HTML, JavaScript, CSS and data). It has to be
served over HTTP because browsers block ES modules (`import`) and `fetch` in pages opened straight
from the disk (`file://`). The start scripts run a minimal HTTP server with what already comes with
the system.

### Windows: `serve.ps1`

A server written in PowerShell, with nothing to install:

1. **`iniciar.bat`** enters the project folder and calls `serve.ps1` with `-ExecutionPolicy Bypass`,
   which allows only that script to run, without changing the Windows configuration. If the server
   fails, the window stays open to show the error.
2. **Port:** uses the .NET `HttpListener` class on `http://localhost:8080/`. If the port is busy, it
   tries the next 19 and says which one it chose.
3. **This machine only:** the address is `localhost`, so no other computer on the network can reach
   it.
4. **Browser:** opens the page automatically (`-NoBrowser` turns that off).
5. **Serving:** for each request, maps the URL path to a file inside the project folder (`/` becomes
   `index.html`) and returns its contents with the right type: `.html`, `.js`, `.css`, `.json`,
   `.bin`, `.gz`, `.png`, `.svg`, `.ico` and `.txt`. Other types go as generic binary.
   - Requests that try to leave the folder (`../`) or point to missing files get a 404.
   - The `Cache-Control: no-cache` header makes the browser always fetch the current version of the
     files after an edit, with no need to clear the cache.
   - An error in one request (for example, the browser cancelled the download of
     `data/brain.mesh.gz`) does not bring the server down.
6. **Stop:** `Ctrl+C` or close the PowerShell window.

Options: `serve.ps1 -Port 9000` picks another starting port; `serve.ps1 -NoBrowser` does not open
the browser.

### Linux and macOS: `iniciar.sh`

1. **`iniciar.command`** (macOS) just calls `iniciar.sh`. Finder opens `.command` files in Terminal,
   so a double-click is enough.
2. **Port:** the same rule as on Windows: starts at 8080 and, if it is busy, tries the next 19.
3. **Server:** uses Python 3's `http.server` module, which comes with Linux and macOS, adjusted to
   behave like `serve.ps1`: only `127.0.0.1`, `Cache-Control: no-cache`, the same file types, 404 for
   folders and paths outside the project, and a failed request does not bring the server down.
   - Without Python 3, it tries, in this order, Ruby, PHP and BusyBox (without the `no-cache`).
   - On a macOS without Apple's command line tools, the system `python3` is only a shortcut to the
     installer. The script notices this and moves on to Ruby, which macOS still includes.
4. **Browser:** opens the page with `open` (macOS) or `xdg-open` (Linux).
5. **Stop:** `Ctrl+C` or close the Terminal.

Options: `./iniciar.sh -p 9000` picks another starting port; `./iniciar.sh -n` does not open the
browser; `./iniciar.sh -h` shows the options (in Portuguese).

Any other static server also works, for example `python3 -m http.server` or `npx serve`, as long as
it is started in the project folder.

## Scale levels

There is a single, continuous zoom, with no change of scene. It works like a histological atlas (in
the style of brainmaps.org): as you approach the cortex, the view tilts until it faces a cut that
goes through the real brain at that point. The cut face appears Nissl-stained and, as the zoom goes
on, shows first the cortical ribbon, then the layers, the minicolumns and the cell bodies, and
finally the complete neurons in 3D.

| Level | Scale | Content | Basis |
|---|---|---|---|
| Whole brain / regions | 30 cm to 1 cm | Real pial surface, 68 cortical regions (Desikan-Killiany atlas) and 32 meshes of subcortical structures (thalamus, basal ganglia, hippocampus, amygdala, cerebellum, brainstem, ventricles, corpus callosum). On the cerebellum, folia and the main fissures drawn by a shader over the mesh | MRI of a real brain (FreeSurfer); cerebellar folia procedural |
| Histological section | 2 cm to 1 mm | A cutting plane that follows the real outline of the gyri and sulci. The Nissl stain is computed on the GPU: cortex with the layers of the local tissue type, pale white matter, subcortical nuclei and ventricles | Real meshes + procedural shader |
| Layers and columns | 3 mm to 0.4 mm | Cell bodies in minicolumns (~40 µm), with visible nucleus and nucleolus, glia and vessels. On top, as in a Golgi stain, a sample of complete neurons gradually appears, one cell at a time | Procedural model based on histology |
| Neuron | 300 µm to 30 µm | Neuron in focus in 3D: soma, tapering dendrites, axon with its initial segment and myelin sheath | Procedural |
| Dendrite and spines | 30 µm to 2 µm | Dendritic spines (~1/µm) of varied shapes, drawn from a continuum measured in human spines (short and long necks, small and large heads, some stubby, branched and filopodia), each with the *en passant* bouton of a thin axon; uneven dendrite surface near the spine in focus | Procedural |
| Synapse | 2 µm to 50 nm | Unmyelinated axon with *en passant* boutons, a mushroom spine with a thin neck and a dendrite with other spines (thin, mushroom, stubby, filopodium) and mitochondria, all with a continuous organic outline. Lipid bilayer membranes, vesicles with glutamate, mitochondria with cristae, microtubules, actin, spine apparatus; active zone with Ca²⁺ channels, SNAREs, synaptotagmin; AMPA/NMDA receptors (with the Mg²⁺ block) and mGluR, PSD-95/Homer/Shank, CaMKII, neurexin–neuroligin, astrocyte with EAAT transporters. A cycle animated in 7 steps: action potential, Ca²⁺ entry, Ω fusion, diffusion, receptor opening and EPSP, reuptake, clathrin endocytosis | Procedural |

The tissue shown depends on where you dive:

- **Precentral / paracentral gyrus** → agranular motor cortex with Betz cells
- **Postcentral, Heschl's** → sensory koniocortex (thick layer IV)
- **Pericalcarine** → V1 with the stria of Gennari
- **Other cortical areas** → six-layered association isocortex
- **Cerebellum** → a folium (molecular layer, Purkinje layer, granular layer, parallel fibres)
- **Hippocampus** → CA1
- **Caudate, putamen, accumbens** → striatum with medium spiny neurons
- **Thalamus** → relay neurons
- **Other nuclei** → multipolar neurons
- **Corpus callosum, cerebellar white matter, ventricles** → only myelinated axons and glia. There are no synapses there, so the zoom stops at that level.

## Controls

- **Mouse wheel / pinch**: zoom towards the cursor. Close to the cortex, the view tilts and the cut appears. Zooming further shows the layers, the columns, the neurons, the spines and the synapse.
- **Drag**: rotate. **Right button or Shift + drag**: move. **Two fingers** (touch): spreading or pinching zooms in and out around the point between them; moving both together drags the view, as on a map.
- **Click**: shows information about the structure or the cell type. **Double click**: zooms in.
- **Side bar of levels**: flies to the chosen level.
- **Search**: type the name of a structure, with or without accents. In English, the English and the Portuguese names both work (e.g. "hippocampus", or "giro pre central" for the precentral gyrus), and so does the FreeSurfer name (e.g. `precentral`, `Hippocampus`).
- **Guided tour**: takes the automatic route from the brain to the synapse. During the tour the button becomes **■ Stop tour**; **Esc**, dragging or using the mouse wheel also stop it.
- **Brain level**: colours (natural, FreeSurfer regions, lobes), cortex transparency, show/hide each hemisphere or the subcortical structures, sagittal, coronal and axial cuts.
- **Synapse level**: a button to fire an action potential; **space** does the same.
- **Data and sources** (top bar): origin of each piece of data and bibliography, as in the sections below.
- **English / Português** (top bar): the same page in the other language, on the same view. The browser remembers the choice, and `?lang=en` or `?lang=pt` in the address also sets it.
- **Copy link** (top bar): copies a link that reopens the current view at any level, from the whole brain to the synapse, with the selected structure, the colours, the visible hemispheres, the transparency and the cut. Below the surface, the link goes down to the cut and builds the same tissue block; since the procedural models use fixed seeds, the same neurons come back.
- **Screen readers**: a discreet announcement reads, once the view settles, the zoom level and a summary of the panel (structure, tissue or selected cell), without reading the whole panel at each change. The current level is marked in the level bar.
- **Phones and small screens** (up to 900 px wide or 560 px high): the level bar shows only the current level and opens the list on a tap; the brain controls are behind **⚙ Controls**; **Data and sources**, **Copy link** and **Português** are in the **⋯** menu; the information panel sits at the bottom and can be collapsed to its title (**▾**/**▴**; on phones it starts collapsed). Tapping outside a menu or **Esc** closes it. If the device cannot keep up with the animation, the application draws with fewer pixels: it times the frames and, below ~38 frames per second, lowers the resolution in steps (from 2 down to 1 pixel per screen pixel).
- **Reduce motion** (system setting): the synapse fires only when asked, the neuron impulses stay still, the flights are shorter and the loading logo does not pulse.

## Tests

The `tests/` folder has tests that open the application in a headless Chromium (Playwright), with
software WebGL. They check:

- **Loading:** the 100 meshes arrive complete, with 506,143 vertices and 890,432 triangles.
- **Guided tour:** goes from the whole brain to the synapse, builds the tissue block of the motor
  cortex, dives into a dendritic spine and, at the end, the button goes back to "▶ Guided tour".
- **"Synapse" level button:** reaches the synapse along the same route.
- **Search:** the Portuguese name "pos central" (for "pós-central"), typed without accent or hyphen,
  finds and selects the postcentral gyrus.
- **View link:** a link copied at the synapse, opened in a new page, returns to the same tissue
  block and the same dendritic spine, with the same zoom and point in focus.
- **Phone (390 × 760):** no panel covers another or leaves the screen, with the panel collapsed or
  open, and the level list and the **⋯** menu open and close.
- **Two fingers:** spreading the fingers zooms in, and moving them together drags the view by the
  same amount.
- **Fast picking:** ray picking (an index of triangle chunks) finds the same structure, at the same
  point, as three.js, which tests the triangles one by one.
- **Reduce motion:** with the preference on, the synapse does not fire by itself.
- **"Data and sources" window:** the focus goes into it, Tab does not leave it and Esc returns the
  focus to the button.
- **In English (`?lang=en`):** no Portuguese text is left on screen at any level, and no text is
  missing a translation; the data (regions, tissues, cell types, synapse steps) are all translated;
  the sources window comes from `README.en.md`; the search accepts names in both languages; and the
  language button reloads the page on the same view.

Any script error or console error message fails the test. The tour and the flight use the
application's simulation mode (`?debug&sim=tour`, `?debug&sim=level&to=6`): the real logic of each
frame runs at 60 steps per second without drawing, so the test takes seconds and does not depend on
the graphics card.

GitHub Actions runs the tests on every push and pull request (`.github/workflows/testes.yml`) and
also checks that the "Data and sources" window is up to date with both READMEs, Portuguese and
English (see `tools/build-sources.ps1` below). To run the tests locally, with Node.js installed (the
test server, `tests/servidor.mjs`, is written in Node):

```
cd tests
npm install
npx playwright install chromium
npx playwright test
```

## Data: real brain meshes

`data/brain.mesh.gz` holds the 3D geometry of a real human brain: 100 triangle meshes, with about
506 thousand vertices and 890 thousand triangles (3.4 MB compressed; 8.4 MB once decompressed).

- **68 cortex meshes:** the pial surface divided into the 34 regions of the Desikan-Killiany atlas,
  in each hemisphere.
- **32 subcortical meshes:** thalamus, caudate, putamen, pallidum, accumbens, hippocampus, amygdala
  and ventral diencephalon, on both sides; cerebellar cortex and white matter; lateral, 3rd and 4th
  ventricles and temporal horns; brainstem; corpus callosum, divided into 5 parts.

The whole brain measures about 139 × 170 × 124 mm.

**Format:** vertex positions are integers in hundredths of a millimetre (0.01 mm precision, far
finer than the ~1 mm resolution of the MRI). The triangle indices point to those vertices. Inside
the gzip, for each mesh in turn, come first the positions (all x, then all y, then all z) and then
the indices. Each value is stored as the difference from the previous one, in 16 unsigned bits
(*zigzag* coding: 0, −1, 1, −2… become 0, 1, 2, 3…). First come all the low bytes of the block,
then all the high ones. Neighbouring vertices and indices are close, so the differences are small
and almost all high bytes are 0. That way gzip brings 8.4 MB down to 3.4 MB; with gzip alone, the
binary would only drop to 5.8 MB. The compression is lossless: the browser decompresses the file
(`DecompressionStream`) and rebuilds exactly the same numbers. `data/brain.json` is the index: file
and format, compressed and decompressed sizes, and, for each mesh, the name (`ctx.lh.precentral`,
`sub.Left-Hippocampus`…), the number of vertices and of indices, the bounding box in mm, the scale
and the credit of the source.

**How it is made:** `tools/convert-meshes.ps1` reads the OBJ files of *Brain for Blender*, which are
plain text. The `v x y z` lines become vertices (multiplied by 100 and rounded) and the `f a b c`
lines become triangles. The `*.unknown.obj` meshes (areas without an atlas region) are discarded.
The converter is a piece of C# that PowerShell compiles itself. It writes an intermediate binary
(`data/brain.bin`) and calls `tools/compress-brain.ps1`, which makes `data/brain.mesh.gz`. Before
writing, the compressor decompresses the result and checks each value against the binary. The
intermediate binary is then deleted; the `-KeepBin` option keeps it. The geometry is not edited,
only its format changes.

To regenerate `data/`, download `pial_DK_obj.tar.bz2` and `subcortical_obj.tar.bz2` from
<https://brainder.org/research/brain-for-blender/>, extract both and run:

```powershell
powershell -File tools\convert-meshes.ps1 -CortexDir <pial_DK_obj folder> -SubDir <subcortical_obj folder>
```

## Accuracy

What follows published data, what comes from another species and what is an approximation.

**Real (from the meshes):** the shape and position of the whole cortex and of the subcortical
structures, the division of the cortex into 68 regions, the gyri and sulci that the histological
section follows, and the dimensions of the brain.

### Cortex and cells

- **Cortical thickness.** The profiles add up to 2.5 mm (association), 3.5 mm (motor), 2.0 mm
  (sensory) and 1.8 mm (V1). In the atlas of von Economo and Koskinas, the precentral gyrus (area
  FA) is 3.5 to 4.5 mm thick and the calcarine sulcus 1.8 to 2.3 mm. In BigBrain (the brain of a
  65-year-old man, sectioned and digitised at 20 µm), the precentral gyrus exceeds 4.5 mm and the
  calcarine sulcus lies between 1.67 and 2.86 mm (Wagstyl et al. 2020). The model's motor cortex is
  at the thin end of that range.
- **Layer thickness.** In the association profile, layers I to VI take up 9, 7, 30, 9, 18 and 27%
  of the thickness. In the layers drawn by hand to train the BigBrain segmentation, the averages,
  converted to the sum of the six layers, are 10, 8, 29, 8, 21 and 25%. That is an average of
  training examples, not of the whole atlas. The same work describes layer III as thick in the
  motor cortex and thin in V1, and layer IV as broad and subdivided in V1, as in the profiles. The
  layer thicknesses of the other profiles were not checked layer by layer.
- **Minicolumns.** The cells of the section line up in columns every 40 µm. In humans, minicolumns
  measure 35 to ~60 µm, depending on the area (Buxhoeveden and Casanova 2002, seen in a summary).
- **How many cells.** A cubic millimetre of human temporal cortex reconstructed by electron
  microscopy (H01; Shapson-Coe et al. 2024) holds 57,180 cells: 16,087 neurons and 32,315 glial
  cells (20,139 oligodendrocytes and 5,474 astrocytes), plus the cells of the vessels. Of the
  neurons, 65.5% have spines (nearly all pyramidal) and 29.1% are non-spiny interneurons. The
  association cortex panel uses these numbers. The model does not draw all those cells: the Nissl
  section has an occupancy per layer chosen by eye, and the Golgi sample has a few dozen neurons per
  layer.
- **How many synapses.** In layer III of the middle temporal gyrus, counted in 3D by FIB-SEM, there
  are 0.60 ± 0.11 synapses per µm³ (0.49 in autopsies and 0.66 in biopsies); 93% are asymmetric
  (excitatory), and ~75% of the excitatory ones are on spines (Cano-Astorga et al. 2021). The same
  paper cites 0.89 per µm³ for layers I to VI (Alonso-Nanclares et al. 2008). Hence the "0.6 to 0.9
  billion per mm³" of the panel. The values depend on the method: H01 found ~150 million synapses in
  its volume, with automatic detection that misses part of them.
- **Synapses per neuron.** The 15,000 to 30,000 per pyramidal cell of human layers II and III come
  from DeFelipe et al. (2002), as cited by Eyal et al. (2016, 2018). The ~150 trillion (0.15 × 10¹⁵) of
  the neocortex come from Pakkenberg et al. (2003); the same group found 164 × 10¹² in five young men
  (Tang et al. 2001). Both were seen only in the abstract.
- **Dendritic spines.** The neuron in focus has ~1 spine per µm of dendrite, a textbook value that
  was not checked for humans. In ~8,000 spines of human layer III pyramidal cells reconstructed in 3D,
  every measure has a unimodal distribution: "thin", "mushroom" and "stubby" are points on a
  continuum, not separate types (Ofer et al. 2022, with the data of Benavides-Piccione et al. 2013).
  The medians are: head volume ~0.3 µm³ (0.03 to 1.6 µm³); neck 0.57 to 0.61 µm long in the spines
  whose head and neck can be told apart, 0.73 to 0.88 µm counting the repaired ones. From the same
  data, Eyal et al. (2018) cite a neck of 1.34 ± 0.50 µm × 0.24 ± 0.08 µm and a head with
  2.88 ± 1.37 µm² of membrane (~1 µm in diameter); the difference comes from the way of measuring. In
  the tissue block, each spine uses one of 28 shapes drawn from this continuum:
  - head volume with a median of 0.32 µm³ and neck with a median of 0.75 µm × 0.22 µm;
  - head a little elongated and flattened (mean sphericity ~0.86 in the paper), curved neck and a face
    flattened against the bouton;
  - ~12% stubby, ~5% branched with two heads and ~2% filopodia without a synapse.

  Each spine receives the *en passant* bouton of a thin axon (~0.15 to 0.2 µm), 1 to 1.5 µm long; in
  rat CA1, the varicosities measure 1.1 ± 0.7 µm (Shepherd and Harris 1998, seen in a summary). Near
  the point in focus, the spines are drawn in more detail. The spine that the view dives into has the
  measures of the synapse scene (neck of ~0.94 µm × 0.13 to 0.16 µm and head of 0.68 µm), smaller than
  the human medians.
- **Purkinje cells.** In humans, the tree usually starts from 2 or 3 trunks (Masoli et al. 2024),
  has 6 to 7 cm of dendrites and ~6.9 spines per µm, against 4.9 in the mouse; an estimated 500,000
  to 1 million inputs per cell (Busch and Hansel 2025, seen in summaries). The model uses 2 or 3
  trunks and the human density, but the tree drawn is much smaller and the drawing stops at ~12,000
  spines. The ~175,000 parallel fibre synapses in the rat are from Napper and Harvey (1988).
- **Betz cells.** The cell body is 60 to 110 µm long (Braak and Braak 1976, cited in a 2021 paper),
  and Betz cells are ~1/10 of the pyramidal cells of layer Vb (Rivara et al. 2003, seen in a
  summary). The model's pyramidal soma is 64 to 89 µm tall and 50 to 70 µm wide.
- **Striatum.** In rodents, ~95% of the neurons are medium spiny neurons. In the human dorsal
  striatum, interneurons were 10.67% of the sequenced neuronal nuclei (Garma et al., 2023 version
  of the work published in 2024; seen in a summary), which gives ~89% medium spiny neurons.
- **Whole-brain numbers.** In four brains of men aged 50 to 71, Azevedo et al. (2009) counted
  86.1 ± 8.1 billion neurons: 69.0 ± 6.7 billion in the cerebellum (80%) and 16.3 ± 2.2 billion in
  the cerebral cortex (19%), which holds 82% of the brain's mass. They also counted 84.6 ± 9.8
  billion non-neuronal cells (glia and the cells of the vessels), almost one per neuron: 1.48 per
  neuron in the cortical grey matter and only 0.23 in the cerebellum. The brain panel uses these
  numbers. The ~200 million axons of the corpus callosum (Aboitiz et al. 1992) and the average
  cortical thickness of 2.5 mm (Fischl and Dale 2000) were not checked in the original text.
- **Column circuit.** The panel of the "Layers and columns" level describes the classical pathway:
  thalamus → layer IV → layers II and III → layer V → outputs leaving the cortex, and layer VI →
  thalamus (Douglas and Martin 2004; review by Thomson and Lamy 2007). Thalamic input is a minority: in
  the cat, ~6% of the synapses of layer IV stellate cells (part of the review seen in a summary); most
  excitatory synapses come from neighbouring neurons. The targets of PV and SST interneurons follow the
  same review. The model does not draw these connections: the neurons of the sample are placed by
  layer, with no explicit connections.
- **Neuron physiology.** In human layer II and III pyramidal cells, the specific membrane
  capacitance is 0.47 ± 0.03 µF/cm² in the models and 0.51 ± 0.11 µF/cm² measured in nucleated
  patches, against ~1 µF/cm² in rodents (Eyal et al. 2016). The dendrites fire Ca²⁺ action potentials
  (dCaAPs) of 43.8 ± 13.8 mV and 4.4 ± 1.4 ms in width, which TTX does not block and Cd²⁺ abolishes;
  the action potential travelling back along the dendrite decays with a length constant of 290 µm
  (Gidon et al. 2020). In human layer V pyramidal cells, the input resistance of the distal dendrites
  is 35.1 MΩ (median), against 15.7 MΩ in the rat, with recordings up to 1,834 µm from the soma
  (Beaulieu-Laroche et al. 2018). The neuron in focus shows the axon initial segment (~40 µm) and, on
  myelinated axons, internodes of 80 µm separated by ~1 µm nodes; these lengths are approximate. The
  high density of Na⁺ channels in the initial segment is from Kole et al. (2008), seen in a summary.
- **Morphologies.** The neurons are generated by rules (branching, tapering, preferred direction),
  with lengths and soma sizes typical of each type. They are not reconstructions of real cells. As
  in a Golgi stain, only a small sample appears complete.

### Synapse

| Measure | In the model | Measured | Source |
|---|---|---|---|
| Synaptic cleft | 20 nm | 20.0 ± 2.8 nm (mouse CA1); 14 nm at the edge and 16.5 nm at the centre (human layer 4); 17–19 nm (human layer 5) | Schikorski and Stevens 1997; Yakoubi et al. 2019 |
| Synaptic vesicle (outer diameter) | 40 nm | 41.6 nm (purified rat brain vesicles); 35.2 ± 3.4 nm (mouse CA1) | Takamori et al. 2006; Schikorski and Stevens 1997 |
| Glutamate per vesicle | ~2,000 | ~1,790 molecules, if the lumen (19.9 × 10⁻²¹ L) holds 150 mM | Takamori et al. 2006 (estimate) |
| Docked vesicles at the active zone | 10 | 10.3 ± 5.6 (mouse CA1); 5.5 ± 0.8 (human layer 4, tomography) | Schikorski and Stevens 1997; Yakoubi et al. 2019 |
| Vesicles in the bouton | up to 200 | 270 ± 176 (mouse CA1); ~1,800 (human layer 4, from 368 to 5,053); ~1,500 (human layer 5) | Schikorski and Stevens 1997; Yakoubi et al. 2019 |
| Active zone / postsynaptic density | 0.30 µm disc (0.07 µm²) | 0.039 µm² (mouse CA1); 0.13 µm² (human layer 4); 0.23–0.29 µm² (human layer 5) | Schikorski and Stevens 1997; Yakoubi et al. 2019 |
| Bouton volume | ~0.5 µm³ | 0.086 µm³ (mouse CA1); 0.16 µm³ (human layer 4); 0.63 µm³ (human layer 5) | Schikorski and Stevens 1997; Yakoubi et al. 2019 |
| Synapses wrapped by an astrocyte | yes | ~80% (human layer 4) | Yakoubi et al. 2019 |
| Spines with a spine apparatus | yes | ~40–50% (human layer 4) | Yakoubi et al. 2019 |
| SNARE complex | 10 nm, 3 per docked vesicle | the full complex is 12 nm; the vesicle has ~70 synaptobrevins and ~15 synaptotagmins, of which only some form complexes | Takamori et al. 2006 |
| Timing of release | steps 2 to 5 | at physiological temperature, fusion follows Ca²⁺ entry by ~60 µs and the response starts ~150 µs after the start of the action potential (rat cerebellum) | Sabatini and Regehr 1996 (summary) |
| AMPA / NMDA receptors | 34 / 11 | at rat CA1 synapses, 8 to 9 gold particles per synapse for AMPA and 6 to 10 for NMDA; almost all synapses have NMDA receptors, and ~12% have no AMPA receptors | Racca et al. 2000 |
| Astrocyte glutamate transporters | 30 drawn | 12,000 GLT and 3,200 GLAST per µm³ of tissue (rat CA1) | Lehre and Danbolt 1998 (summary) |

Gold particles label receptors, but they are not a count of molecules: the number of receptors per
synapse was not found in the texts read, and the model's dozens are an estimate. The model sits
between the rodent and the human synapse: the active zone and the bouton are larger than in the
mouse and close to those of human layer 5, the docked vesicles are those of the mouse, and the
number of vesicles in the bouton is far below the human one, to keep the scene light. The spine and
bouton in focus are those of a typical excitatory synapse, not of a particular layer.

The ~20 nm cleft crossed "in less than 1 µs" is a calculation, not a measurement: with the diffusion coefficient of
glutamate estimated in the cleft, ~0.33 µm²/ms (Nielsen et al. 2004, cited by Zheng et al. 2008; ~0.76 µm²/ms
in free solution), the mean time to cross 20 nm is x²/2D ≈ 0.6 µs. The molecular components (channels,
SNAREs, synaptotagmin, receptors, PSD-95/Homer/Shank, CaMKII, neurexin–neuroligin, mGluR, EAAT,
clathrin, microtubules and actin) have approximate sizes and positions, but their shapes are
simplified (groups of spheres and cylinders), not atomic structures.

**Physiology of the connection.** Between layer II and III pyramidal cells of the human middle temporal
gyrus, at 34 °C, 14% of the tested pairs were connected (25 of 185), and the human connections did not
fail (0%, against 25% in the mouse) and were ~3 times stronger (Hunt et al. 2023). The median values
used in the panel and in the real-time chart (an EPSP of 1.12 mV, a rise of 2.6 ms, a decay of 31.3 ms,
~4 contacts per connection, a release probability of 0.55) come from the results section seen only in
a summary. The chart links each step of the animation to an approximate real time, with the 60 µs and
150 µs of Sabatini and Regehr (1996) and the EPSP of Hunt et al. (2023); the duration of recycling
("seconds") was not checked.

### Other approximations

- *Histological section.* The Nissl stain is computed by a shader from the meshes; these are not
  images of real slides. The cortical surface has no medial wall (the region without an atlas area
  is discarded by FreeSurfer), so the inside of the brain is decided by the winding number of the
  surface, which stays correct even with that hole. The cell columns follow the distance along the
  pia, so they stay perpendicular to the surface all around the gyrus.
- *Surface up close.* The meshes have a resolution of ~1 mm. Below a few hundredths of a millimetre
  per pixel, a shader adds to the cortical surface a fine relief and a network of small vessels of
  the pia mater, so it does not look blurred; that detail is illustrative and does not come from
  the data.
- *Cerebellar folia.* MRI at ~1 mm does not resolve the cerebellar folia, which are "a few mm"
  across and tightly packed: the mesh is only the smooth outer hull. The real cerebellar cortex has
  1,590 cm², almost 80% of the area of the neocortex, and unfolded it would be a strip ~1 m long and
  ~10 cm wide; the folia run from side to side (mediolaterally) (Sereno et al. 2020). A shader draws
  the folia over the mesh:
  - in a sagittal section, the folia fan out around the roof of the fourth ventricle; each groove is
    a line of constant angle around a mediolateral axis through that point;
  - on the lateral surface of the hemispheres, the centre of the fan moves forward, and the folia run
    in nearly horizontal arcs;
  - spacing of ~2.4 mm at 35 mm from the axis, a little wavy and with varying depth;
  - deeper grooves mark the primary, superior posterior, horizontal, prepyramidal, secondary and
    posterolateral fissures, at approximate angles, not measured on this brain;
  - no folia where the cerebellum meets the brainstem (peduncles).

  The folia change only the light and the colour; the outline, the selection and the section are
  still those of the mesh.
- *Tissue type of each region* (list in "Scale levels"): chosen by the atlas region, without
  measuring the cytoarchitecture of this brain. Some regions get a simplified profile: the
  entorhinal and parahippocampal cortices, which are not typical isocortex, use the six-layered
  association profile; so do the lingual gyrus and the cuneus, which contain part of V1.
- *Region metadata.* Names, functions and Brodmann areas were written from general knowledge of
  neuroanatomy; the correspondence with Brodmann areas is approximate.
- *Organisation of the circuits.* Parallel fibres perpendicular to the Purkinje trees, chandelier
  cells on the axon initial segment, Martinotti cells projecting to layer I and so on follow the
  classical description, without measurements.

## Structure

```
index.html, style.css     interface and "Data and sources" window
favicon.svg               browser tab icon
og-image.png              link preview image (1200 × 630), made by tools/og-card.html
src/main.js               single view in mm (float64), frames of each scale, automatic tilt and cut, flights, UI; redraws only when something changes
src/brain.js              macro scene (mm): real meshes, sulcal shading, picking, cuts
src/section.js            histological section: Nissl stain shader and lookup of the tissue under a point
src/section-worker.js     slicing of the real meshes and acceleration grid, in a Web Worker (the zoom does not stall)
src/micro.js              micro scene (µm): tissue profiles, cell types, neuron in focus
src/morph.js              procedural generation of morphologies, neurite/point shaders, tubes
src/synapse.js            nano scene (nm): synapse and animation of the transmission
src/cellshape.js          organic cell surfaces (distance fields + surface nets)
src/spines.js             spines and boutons of the micro level (shapes drawn from a continuum)
src/regions.js            anatomical metadata (names, functions, Brodmann areas)
src/i18n.js               language of the page; swaps each text for its translation
src/en.js                 the texts in English, keyed by the Portuguese sentence
sources.en.html           "Data and sources" window in English, generated from README.en.md
data/brain.mesh.gz|json   compressed meshes (3.4 MB) and index
data/LICENSE-meshes.txt   licence of the meshes (CC BY-SA 3.0)
tools/convert-meshes.ps1  OBJ → binary → brain.mesh.gz converter
tools/compress-brain.ps1  lossless compressor of the binary (differences + gzip), with verification
tools/build-sources.ps1   copies "Data sources" and "Bibliography" of both READMEs into the "Data and sources" window
tools/og-card.html        link preview card (photographed in a headless browser)
vendor/three/             Three.js r160 (MIT)
iniciar.bat, serve.ps1    local server (Windows)
iniciar.sh                local server (Linux and macOS)
iniciar.command           double-click shortcut for macOS
tests/                    browser tests (Playwright): loading, tour, synapse, search, link, phone, touch, accessibility, English
.github/workflows/        runs the tests on GitHub Actions on every push
LICENSE.txt               MIT licence of the code
```

View links ("Copy link" button) go after the `#`: `T` is the point in focus (mm), `L` the zoom, `o`
the orbit angles, `n` the surface normal, `b`, `k` and `bm` the tissue block, and the rest
are the brain controls: `sel` the selected structure, `cor` the colours, `ver` the visible parts, `op`
the cortex opacity and `corte` the cut. Pasting a link into the same tab also works. The
language is in the query string (`?lang=en`), not in the link after the `#`.

Debug URLs: `?L=-2.8&at=ctx.lh.precentral&depth=1.7` goes straight to a zoom level (log10 of the
field of view in metres) over a structure, `depth` in mm below the surface. `?level=0..6` flies to a
level, `?tour` starts the guided tour and `?clip=cor&pos=0.1` turns on a cut (`sag`,
`cor` or `axi`: sagittal, coronal or axial).

The "Data sources" and "Bibliography" sections below also appear in the application, in the "Data
and sources" window (`sources.en.html`). Edit them only here and run `tools/build-sources.ps1`,
which rewrites that file; the Portuguese window in `index.html` is made in the same way from
`README.md` (CI fails the push if either is out of date). A source changed here should also be
changed there.

## Data sources

| Data | Origin | How it entered the project | Where it is used |
|---|---|---|---|
| 3D meshes: pial surface with 68 cortical regions and 32 subcortical structures (~506 thousand vertices, ~890 thousand triangles) | *Brain for Blender*, Anderson M. Winkler (brainder.org): files `pial_DK_obj.tar.bz2` and `subcortical_obj.tar.bz2`. A single real brain, an average of 12 MRI acquisitions processed in FreeSurfer | `tools/convert-meshes.ps1` and `tools/compress-brain.ps1` convert the OBJ files into a compact binary and compress it losslessly, without editing the geometry → `data/brain.mesh.gz` and `data/brain.json` | Whole brain, regions, cuts, histological section |
| Division of the cortex into 34 regions per hemisphere | Desikan-Killiany atlas, applied by FreeSurfer (already in the meshes) | Mesh names | Regions, colours, search |
| Subcortical structures (thalamus, basal ganglia, hippocampus, amygdala, cerebellum, brainstem, ventricles, corpus callosum) | Automatic FreeSurfer segmentation (`aseg`), already in the meshes | Mesh names | Inner structures, search |
| Names, lobes, Brodmann areas, descriptions and functions | Written for this project from general knowledge of neuroanatomy. The correspondence between the Desikan-Killiany regions and the Brodmann areas is approximate | `src/regions.js` | Information panel, search |
| Histological section with a Nissl stain | Computed on the GPU by a procedural shader from the meshes. Not images of real slides. The visual style is inspired by brainmaps.org, but no data from there was used | `src/section.js`, `src/section-worker.js` | Histological section level |
| Thickness of the cortex and of the layers | Atlas of von Economo and Koskinas and BigBrain, as reported in Wagstyl et al. 2020; layer proportions checked in the association profile | `src/micro.js` (profiles), `src/section.js` | Section, layers and columns |
| Width of the minicolumns | Human range of 35 to 60 µm (Buxhoeveden and Casanova 2002, seen in a summary) | `src/section.js` | Section (cell columns) |
| Number of neurons, glial cells and synapses in the human brain and cortex | Azevedo et al. 2009, H01 (Shapson-Coe et al. 2024) and FIB-SEM counts (Cano-Astorga et al. 2021) | Texts of `src/micro.js` and `src/main.js` | Brain, cortex and synapse panels |
| Human spines, Purkinje cells, Betz cells, neurons of the striatum | Ofer et al. 2022 and Eyal et al. 2018 (with the data of Benavides-Piccione et al. 2013); Shepherd and Harris 1998 (boutons, seen in a summary); Busch and Hansel 2025 and Masoli et al. 2024; Rivara et al. 2003; Garma et al. 2024 (the last four seen in summaries) | Parameters and texts of `src/micro.js`; shapes of the spines and boutons in `src/spines.js` | Tissue block, neuron in focus, dendrite and spines |
| Dimensions and composition of the synapse | Mouse CA1 (Schikorski and Stevens 1997), boutons of layers 4 and 5 of the human cortex (Yakoubi et al. 2019), synaptic vesicles (Takamori et al. 2006), receptors (Racca et al. 2000), timing of release (Sabatini and Regehr 1996), transporters (Lehre and Danbolt 1998); table in "Accuracy" | `src/synapse.js` | Synapse level |
| Column circuit, physiology of the neuron and of the synaptic connection | Thomson and Lamy 2007, Eyal et al. 2016, Gidon et al. 2020, Beaulieu-Laroche et al. 2018, Hunt et al. 2023; table and notes in "Accuracy" | Texts of `src/main.js`; initial segment and myelin in `src/micro.js`; real-time chart in `src/main.js` | Layers and columns, neuron, synapse |
| Shapes of the cells, molecules and circuits | **Procedural models**, generated by rules with fixed seeds; simplified shapes, not reconstructions or atomic structures | `src/micro.js`, `src/morph.js`, `src/spines.js`, `src/synapse.js`, `src/cellshape.js` | Micro and nano levels |
| Texts in Portuguese and in English | Written for this project | `src/regions.js`, `src/micro.js`, `src/synapse.js`, `src/main.js`, `src/en.js` | The whole interface |

**Software:** Three.js r160 (MIT), included in `vendor/three/`.

## Bibliography

### Sources of the data

- Winkler, A. M. *Brain for Blender*. brainder.org. <https://brainder.org/research/brain-for-blender/>
  (CC BY-SA 3.0 licence; notice in `data/LICENSE-meshes.txt`).
- Fischl, B. FreeSurfer. *NeuroImage*, 62(2), 774–781, 2012.
- Desikan, R. S.; Ségonne, F.; Fischl, B. et al. An automated labeling system for subdividing the
  human cerebral cortex on MRI scans into gyral based regions of interest. *NeuroImage*, 31(3),
  968–980, 2006.
- Fischl, B.; Salat, D. H.; Busa, E. et al. Whole brain segmentation: automated labeling of
  neuroanatomical structures in the human brain. *Neuron*, 33(3), 341–355, 2002.
- Brodmann, K. *Vergleichende Lokalisationslehre der Grosshirnrinde*. Leipzig: J. A. Barth, 1909.

### On the human cortex and its cells

Read (in full or in part) while the project was made:

- Shapson-Coe, A.; Januszewski, M.; Berger, D. R. et al. A petavoxel fragment of human cerebral cortex
  reconstructed at nanoscale resolution. *Science*, 384(6696), eadk4858, 2024 (counts of cells, neurons
  and synapses). <https://doi.org/10.1126/science.adk4858>
- Cano-Astorga, N.; DeFelipe, J.; Alonso-Nanclares, L. Three-dimensional synaptic organization of
  layer III of the human temporal neocortex. *Cerebral Cortex*, 31(10), 4742–4764, 2021 (density, type
  and target of the synapses; table of values from the literature). <https://doi.org/10.1093/cercor/bhab120>
- Wagstyl, K.; Larocque, S.; Cucurull, G. et al. BigBrain 3D atlas of cortical layers: cortical and
  laminar thickness gradients diverge in sensory and motor cortices. *PLoS Biology*, 18(4), e3000678,
  2020 (text; the figures and data tables were not read). <https://doi.org/10.1371/journal.pbio.3000678>
- Eyal, G.; Verhoog, M. B.; Testa-Silva, G. et al. Human cortical pyramidal neurons: from spines to
  spikes via models. *Frontiers in Cellular Neuroscience*, 12, 181, 2018 (first half read; it gives
  the spine measurements of Benavides-Piccione et al. 2013 and the number of synapses per neuron).
  <https://doi.org/10.3389/fncel.2018.00181>
- Azevedo, F. A. C.; Carvalho, L. R. B.; Grinberg, L. T. et al. Equal numbers of neuronal and nonneuronal
  cells make the human brain an isometrically scaled-up primate brain. *Journal of Comparative
  Neurology*, 513(5), 532–541, 2009 (results and Table 1). <https://doi.org/10.1002/cne.21974>
- Eyal, G.; Verhoog, M. B.; Testa-Silva, G. et al. Unique membrane properties and enhanced signal processing
  in human neocortical neurons. *eLife*, 5, e16553, 2016 (methods, results up to Figure 3 and Tables 1 and 2). <https://doi.org/10.7554/eLife.16553>
- Gidon, A.; Zolnik, T. A.; Fidzinski, P. et al. Dendritic action potentials and computation in human layer
  2/3 cortical neurons. *Science*, 367(6473), 83–87, 2020 (authors' manuscript, full text). <https://doi.org/10.1126/science.aax6239>
- Beaulieu-Laroche, L.; Toloza, E. H. S.; van der Goes, M.-S. et al. Enhanced dendritic compartmentalization
  in human cortical neurons. *Cell*, 175(3), 643–651, 2018 (results and figure legends). <https://doi.org/10.1016/j.cell.2018.08.045>
- Thomson, A. M.; Lamy, C. Functional maps of neocortical local circuitry. *Frontiers in Neuroscience*,
  1(1), 19–42, 2007 (first part; the rest in a summary). <https://doi.org/10.3389/neuro.01.1.1.002.2007>
- Ofer, N.; Benavides-Piccione, R.; DeFelipe, J.; Yuste, R. Structural analysis of human and mouse
  dendritic spines reveals a morphological continuum and differences across ages and species.
  *eNeuro*, 9(3), ENEURO.0039-22.2022, 2022 (abstract, methods and results; the values of the tables in
  a summary). <https://doi.org/10.1523/ENEURO.0039-22.2022>
- Sereno, M. I.; Diedrichsen, J.; Tachrount, M.; Testa-Silva, G.; d'Arceuil, H.; De Zeeuw, C. The
  human cerebellum has almost 80% of the surface area of the neocortex. *PNAS*, 117(32),
  19538–19543, 2020 (main text; the appendix was not read). <https://doi.org/10.1073/pnas.2002896117>

Seen only in search summaries, without reading the full text:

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
- Size of Betz cells (60–110 µm, from Braak and Braak 1976), cited in: Perisomatic innervation and
  neurochemical features of giant pyramidal neurons in both hemispheres of the human primary motor
  cortex. *Brain Structure and Function*, 2021. <https://pmc.ncbi.nlm.nih.gov/articles/PMC7817582/>
- Garma, L. D. et al. Interneuron diversity in the human dorsal striatum. *Nature Communications*, 15,
  6164, 2024; the proportion of interneurons (10.67%) is from the 2023 preliminary version.
  <https://pmc.ncbi.nlm.nih.gov/articles/PMC11263574/> and <https://pmc.ncbi.nlm.nih.gov/articles/PMC10246286/>
- Alonso-Nanclares, L.; Gonzalez-Soriano, J.; Rodriguez, J. R.; DeFelipe, J. Gender differences in
  human cortical synaptic density. *PNAS*, 105(38), 14615–14619, 2008 (value cited by Cano-Astorga et al.).
- Pakkenberg, B.; Pelvig, D.; Marner, L. et al. Aging and the human neocortex. *Experimental
  Gerontology*, 38, 95–99, 2003. <https://pubmed.ncbi.nlm.nih.gov/12543266/>
- Tang, Y.; Nyengaard, J. R.; De Groot, D. M.; Gundersen, H. J. Total regional and global number of
  synapses in the human brain neocortex. *Synapse*, 41(3), 258–273, 2001.
  <https://pubmed.ncbi.nlm.nih.gov/11418939/>
- Kole, M. H. P.; Ilschner, S. U.; Kampa, B. M. et al. Action potential generation requires a high sodium
  channel density in the axon initial segment. *Nature Neuroscience*, 11, 178–186, 2008.
  <https://doi.org/10.1038/nn2040>

### On the synapse

Read (in full or in part) while the project was made:

- Schikorski, T.; Stevens, C. F. Quantitative ultrastructural analysis of hippocampal excitatory
  synapses. *Journal of Neuroscience*, 17(15), 5858–5867, 1997 (text up to the middle and Table 1).
  <https://doi.org/10.1523/JNEUROSCI.17-15-05858.1997>
- Yakoubi, R.; Rollenhagen, A.; von Lehe, M. et al. Ultrastructural heterogeneity of layer 4 excitatory
  synaptic boutons in the adult human temporal lobe neocortex. *eLife*, 8, e48373, 2019 (results and
  tables, with the human layer 5 values the paper compares). In the text, some values differ from
  those in the tables (synapses on spines: 76.6%, ~82% or ~85%; astrocytes: ~80% or ~85%); the
  lower ones are used here. The vesicle diameter the paper gives (19.8 nm) is far below that of the
  other sources and was not used. <https://doi.org/10.7554/eLife.48373>
- Takamori, S.; Holt, M.; Stenius, K. et al. Molecular anatomy of a trafficking organelle. *Cell*,
  127(4), 831–846, 2006 (Table 2 and discussion). <https://doi.org/10.1016/j.cell.2006.10.030>
- Racca, C.; Stephenson, F. A.; Streit, P.; Roberts, J. D. B.; Somogyi, P. NMDA receptor content of
  synapses in stratum radiatum of the hippocampal CA1 area. *Journal of Neuroscience*, 20(7),
  2512–2522, 2000. <https://doi.org/10.1523/JNEUROSCI.20-07-02512.2000>
- Zheng, K.; Scimemi, A.; Rusakov, D. A. Receptor actions of synaptically released glutamate: the role of
  transporters on the scale from nanometers to microns. *Biophysical Journal*, 95(10), 4584–4596, 2008
  (abstract, methods and results up to Figure 3; diffusion coefficients of glutamate). <https://doi.org/10.1529/biophysj.108.129874>
- Hunt, S.; Leibner, Y.; Mertens, E. J. et al. Strong and reliable synaptic communication between pyramidal
  neurons in adult human cerebral cortex. *Cerebral Cortex*, 33(6), 2857–2878, 2023 (abstract, methods and the legend of Figure 1; the values of the results in a summary).
  <https://doi.org/10.1093/cercor/bhac246>

Seen only in search summaries, without reading the full text:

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

### To check the procedural models

These works were not consulted value by value while the project was made. They are classic
references where the values of the models can be checked, and the sources of some general numbers
quoted in the panels:

- Kandel, E. R.; Koester, J. D.; Mack, S. H.; Siegelbaum, S. A. (eds.). *Principles of Neural
  Science*. 6th ed. McGraw-Hill, 2021.
- Peters, A.; Palay, S. L.; Webster, H. deF. *The Fine Structure of the Nervous System*. 3rd ed.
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

### Visual inspiration

- brainmaps.org: an atlas of high-resolution histological slides. Only its style of navigation was
  an inspiration; no data was used.

## Licence

Developed by Daniel Hardt Lima • Co-author: Claude Opus 5.5  
<https://github.com/userhardt>

The code and the original texts of this project are under the **MIT licence** (`LICENSE.txt`). It
does not cover the data described below or Three.js (`vendor/three/LICENSE`, MIT).

### Licence of the data

The *Brain for Blender* meshes are by Anderson M. Winkler, released under the **Creative Commons
Attribution-ShareAlike 3.0** licence (CC BY-SA 3.0). `data/brain.mesh.gz` and `data/brain.json` are
derived works and follow the same licence: anyone who redistributes these files, modified or not,
must give credit, keep the notice in `data/LICENSE-meshes.txt` and use the same licence. This
licence allows commercial use. The credit also appears in the footer, at the bottom right of the
application, and the origin of each piece of data is in "Data sources", above, and in the "Data and
sources" window of the application.
