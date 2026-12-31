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

### Visit counter

The last line of `index.html` loads Cloudflare Web Analytics
(`static.cloudflareinsights.com/beacon.min.js`), which counts the visits to the published page. It is the
only file that the application fetches from outside its own folder, and everything works the same without
the internet. Anyone who publishes a copy should delete that line or replace the code (`token`) with their
own.

## Scale levels

There is a single, continuous zoom, with no change of scene. It works like a histological atlas (in
the style of brainmaps.org): as you approach the cortex, the view tilts until it faces a cut that
goes through the real brain at that point. The cut face appears Nissl-stained and, as the zoom goes
on, shows first the cortical ribbon, then the layers, the minicolumns and the cell bodies, and
finally the complete neurons in 3D.

| Level | Scale | Content | Basis |
|---|---|---|---|
| Whole brain / regions | 30 cm to 1 cm | Real pial surface, 68 cortical regions (Desikan-Killiany atlas) and 32 meshes of subcortical structures (thalamus, basal ganglia, hippocampus, amygdala, cerebellum, brainstem, ventricles, corpus callosum), plus 25 meshes of nuclei of the brainstem and of the subthalamus, brought from two atlases. On the cerebellum, folia and the main fissures drawn by a shader over the mesh | MRI of a real brain (FreeSurfer); cerebellar folia procedural |
| Histological section | 2 cm to 1 mm | A cutting plane that follows the real outline of the gyri and sulci, with the thickness of this brain's cortex at each point. The Nissl stain is computed on the GPU: cortex with the layers of the local tissue type, pale white matter, hippocampus and cerebellum with their layers (in the cerebellum, also the folia), subcortical nuclei and ventricles | Real meshes + procedural shader |
| Layers and columns | 3 mm to 0.4 mm | Cell bodies in minicolumns (~40 µm), with visible nucleus and nucleolus, glia and vessels. On top, as in a Golgi stain, a sample of complete neurons gradually appears, one cell at a time | Procedural model based on histology |
| Neuron | 300 µm to 30 µm | Neuron in focus in 3D: soma, tapering dendrites, axon with its initial segment and myelin sheath | Procedural |
| Dendrite and spines | 30 µm to 2 µm | Dendritic spines (~1/µm) of varied shapes, drawn from a continuum measured in human spines (short and long necks, small and large heads, some stubby, branched and filopodia), each with the *en passant* bouton of a thin axon; uneven dendrite surface near the spine in focus | Procedural |
| Synapse | 2 µm to 50 nm | Unmyelinated axon with *en passant* boutons, a mushroom spine with a thin neck and a dendrite with other spines (thin, mushroom, stubby, filopodium) and mitochondria, all with a continuous organic outline. Lipid bilayer membranes, vesicles with glutamate, mitochondria with cristae, microtubules, actin, spine apparatus; active zone with Ca²⁺ channels, SNAREs, synaptotagmin; AMPA/NMDA receptors (with the Mg²⁺ block) and mGluR, PSD-95/Homer/Shank, CaMKII, neurexin–neuroligin, astrocyte with EAAT transporters. A cycle animated in 7 steps: action potential, Ca²⁺ entry, Ω fusion, diffusion, receptor opening and EPSP, reuptake, clathrin endocytosis. The thalamus, the globus pallidus and the substantia nigra have scenes of their own, on the shaft of the dendrite | Procedural |

The tissue shown depends on where you dive:

- **Precentral gyrus** → primary motor cortex (area 4), agranular and with Betz cells, on the wall of the
  central sulcus and, near the midline, also on part of the crown of the gyrus; the rest of the gyrus is
  premotor cortex (area 6), without Betz cells
- **Caudal middle frontal and the back of the superior frontal gyrus** → premotor cortex
- **Paracentral lobule** → primary motor cortex in front, sensory behind
- **Postcentral** → sensory koniocortex (area 3b, thick layer IV) on the wall of the central sulcus;
  six-layered isocortex on the crown and behind it (areas 1 and 2)
- **Heschl's** → sensory koniocortex
- **Pericalcarine** → V1 with the stria of Gennari
- **Anterior and middle cingulate, isthmus of the cingulate, front part of the insula, back part of the
  orbitofrontal cortex, temporal pole and parahippocampal gyrus** → limbic cortex, with no layer IV or only a
  hint of it
- **Entorhinal** → islands of cells in layer II and the lamina dissecans in place of layer IV
- **Other cortical areas** → six-layered association isocortex
- **Cerebellum** → a folium (molecular layer, Purkinje layer, granular layer, parallel fibres)
- **Hippocampus** → human CA1, from the surface of the ventricle inward: alveus, strata oriens, pyramidale, radiatum and lacunosum-moleculare. In the section, also the subiculum, CA2, CA3 and the dentate gyrus, at schematic positions
- **Caudate, putamen, accumbens** → striatum with medium spiny neurons
- **Thalamus** → relay neurons
- **Amygdala** → basolateral complex, with spiny neurons similar to pyramidal cells
- **Globus pallidus** → large neurons, almost without spines, between bundles of myelin
- **Nuclei of the midbrain, the pons and the subthalamus** → a tissue of their own: substantia nigra compacta (dopamine, with neuromelanin) and reticulata (GABA), ventral tegmental area, red nucleus, subthalamic nucleus, periaqueductal grey, raphe nuclei (serotonin), locus coeruleus (noradrenaline), pedunculopontine and laterodorsal nuclei (acetylcholine), parabrachial complex and reticular formation
- **Rest of the brainstem and of the ventral diencephalon** → multipolar neurons, an average tissue that stands for no particular nucleus
- **Corpus callosum, cerebellar white matter** → only myelinated axons and glia. There are no synapses there, so the zoom stops at that level.
- **Ventricles** → cerebrospinal fluid, no nervous tissue: there is no dive down to the cells.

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
- **Dive into every structure:** "Dive into this region" reaches the tissue of the structure itself in
  the 119 that have tissue; the ventricles do not have the button, and the ventral diencephalon does not count as a
  ventricle.
- **Nuclei of the brainstem:** they stay hidden until the brainstem, the ventral diencephalon or one of them is
  chosen; the panel says from which atlas they come; and the section, in the middle of each, finds that nucleus.
- **Synapse scenes of their own:** in the globus pallidus, the thalamus and the substantia nigra reticulata, the zoom
  reaches the scene of the tissue, all the steps go by, the receptors open and the view link opens the same scene
  again.
- **Tissue blocks:** the spine of the dive sits on a dendrite as thick as the one in the synapse scene, in
  every tissue, the molecules keep their real size (scale 1), the synapse of the cerebellum has no NMDA, the
  Betz cells are only in layer Vb, and the layers of the hippocampus have the order and the thicknesses of human CA1.
- **Reduce motion** (system setting): the synapse fires only when asked, the neuron impulses stay still, the flights are shorter and the loading logo does not pulse.

## Tests

The `tests/` folder has tests that open the application in a headless Chromium (Playwright), with
software WebGL. They check:

- **Loading:** the 125 meshes arrive complete, with 535,253 vertices and 948,632 triangles; without the
  file of the nuclei of the brainstem, the rest opens and works.
- **Guided tour:** goes from the whole brain to the synapse, builds the tissue block of the motor
  cortex, dives into a dendritic spine and, at the end, the button goes back to "▶ Guided tour".
- **"Synapse" level button:** reaches the synapse along the same route.
- **Search:** the Portuguese name "pos central" (for "pós-central"), typed without accent or hyphen,
  finds and selects the postcentral gyrus. The name that begins with the text typed comes first
  ("ventrículo lateral" does not open the inferior horn), and the other matches appear in the panel.
- **Section:** in seven cuts along the three axes, no cell of the grid is painted as belonging to a structure
  that it is not in, the outlines of the cortex only have loose ends at the medial wall, and the white matter
  surface is there.
- **Type of cortex:** area 4 only in the precentral gyrus and the paracentral lobule, always with premotor
  cortex in the rest of the precentral gyrus; postcentral with 3b and isocortex; entorhinal and V1 whole.
- **Striatum section:** the giant cholinergic interneurons appear among the medium neurons, counted in a photo of
  the screen.
- **View link:** a link copied at the synapse, opened in a new page, returns to the same tissue
  block and the same dendritic spine, with the same zoom and point in focus. An old link, without version or
  thickness, reaches the tissue of the same place.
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

GitHub Actions runs the tests on every push and pull request (`.github/workflows/testes.yml`),
split into three simultaneous parts, and also checks that the "Data and sources" window is up to date with both READMEs, Portuguese and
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

`data/nuclei.mesh.gz` (0.2 MB) holds 25 nuclei that the segmentation of FreeSurfer does not separate, with 29,110
vertices and 58,200 triangles: substantia nigra compacta and reticulata, ventral tegmental area, red nucleus and
subthalamic nucleus, from the CIT168 atlas; periaqueductal grey, dorsal and median raphe nuclei, locus coeruleus,
laterodorsal and pedunculopontine nuclei, parabrachial complex, oral pontine reticular nucleus and midbrain
reticular formation, from the Harvard Ascending Arousal Network atlas. **They were not seen in this brain:** they were
placed in it by the shape of the brainstem (see "Other approximations"). If this file is missing, the application
opens without them.

`data/white.mesh.gz` (1.2 MB) holds the white matter surface of the same brain, which is the inner limit of
the cortex. FreeSurfer makes the pial surface by pushing the vertices of the white one outward, so both have
the same vertices and triangles, in the same order: the file only stores the positions. The distance
between the two is the thickness of the cortex, which the histological section uses point by point. If this
file is missing, the section uses the mean thickness of each type of cortex.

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

Then, with `white_DK_obj.tar.bz2` (from the same address) extracted, run the converter of the white surface,
which adds its entry to `data/brain.json` and also checks every value before writing:

```powershell
powershell -File tools\convert-white.ps1 -WhiteDir <white_DK_obj folder>
```

Last, the nuclei. The converter runs on Node (18 or later) and needs nothing else; its header tells which files of the
CIT168 and Harvard AAN atlases the folder must have. With `--fit` it also redoes the fit between the brains:

```
node tools/convert-nuclei.mjs <folder with the atlas files>
```

## Accuracy

What follows published data, what comes from another species and what is an approximation.

**Real (from the meshes):** the shape and position of the whole cortex and of the subcortical
structures, the division of the cortex into 68 regions, the gyri and sulci that the histological
section follows, the thickness of the cortex at each point of the section, and the dimensions of the brain. The 25
nuclei of the brainstem and of the subthalamus are the exception: their shape comes from atlases, and their position
is approximate.

### Cortex and cells

- **Cortical thickness.** In the section, it is the distance between the pial and white surfaces of this
  brain, obtained from MRI. At each point it is measured as FreeSurfer does (Fischl and Dale 2000): the mean
  of the shortest distances from one surface to the other, both ways, up to 5 mm. Means per region (left and
  right hemisphere): pericalcarine 1.5 and 2.0 mm; postcentral 2.5 and 2.5; precentral 2.9 and 2.9; insula
  3.5; entorhinal 4.5 and 4.1; almost all the others, 2.5 to 3.3 mm. The section measures only within its own
  plane: on the crown of a gyrus, the value can be a little above the real one. Where the plane cuts the cortex at a slant, the ribbon looks wider, as on a real slide; the
  panel gives the corrected thickness. The tissue block takes the thickness at the point of the dive: the
  layers of the profile are all stretched or shortened in the same proportion.
- **Mean thickness of each type.** Unstretched, the profiles add up to 2.5 mm (association), 3.5 mm (motor), 2.0 mm
  (sensory) and 1.8 mm (V1). MRI and histology do not give the same values: the precentral gyrus of this
  brain is 2.9 mm thick, below the histological range. In the atlas of von Economo and Koskinas, the precentral gyrus (area
  FA) is 3.5 to 4.5 mm thick and the calcarine sulcus 1.8 to 2.3 mm. In BigBrain (the brain of a
  65-year-old man, sectioned and digitised at 20 µm), the precentral gyrus exceeds 4.5 mm and the
  calcarine sulcus lies between 1.67 and 2.86 mm (Wagstyl et al. 2020). The model's motor cortex is
  at the thin end of that range.
- **Layer thickness.** In the association profile, layers I to VI take up 9, 7, 30, 9, 18 and 27%
  of the thickness. In the layers drawn by hand to train the BigBrain segmentation, the averages,
  converted to the sum of the six layers, are 10, 8, 29, 8, 21 and 25%. That is an average of
  training examples, not of the whole atlas. In the motor cortex, the model's layer IV is only a vestige;
  García-Cabezas and Barbas (2014) argue that area 4 of adult primates has a layer IV. The same BigBrain work describes layer III as thick in the
  motor cortex and thin in V1, and layer IV as broad and subdivided in V1, as in the profiles. The
  layer thicknesses of the other profiles were not checked layer by layer.
- **Minicolumns.** The cells of the section line up in columns every 40 µm. In humans, minicolumns
  measure 35 to ~60 µm, depending on the area (Buxhoeveden and Casanova 2002, seen in a summary).
- **How many cells.** A cubic millimetre of human temporal cortex reconstructed by electron
  microscopy (H01; Shapson-Coe et al. 2024) holds 57,180 cells: 16,087 neurons and 32,315 glial
  cells (20,139 oligodendrocytes and 5,474 astrocytes), plus the cells of the vessels. Of the
  neurons, 65.5% have spines (nearly all pyramidal) and 29.1% are non-spiny interneurons. The
  association cortex panel uses these numbers. The model does not draw all those cells: the Nissl
  section has an occupancy per layer chosen by eye, with ~1.7 glial cells per neuron, and the Golgi sample has a few dozen neurons per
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
  to 1 million inputs per cell (Busch and Hansel 2025, seen in summaries). The two sources disagree: Masoli et
  al. measured ~2 cm of dendrites and ~2 spines per µm, about three times less. The application uses the
  values of Busch and Hansel, who also describe human cells with more than one climbing fibre (the classical
  rule, from rodents, is a single one). The model uses 2 or 3
  trunks and the human density, but the tree drawn is much smaller and the drawing stops at ~12,000
  spines. The ~175,000 parallel fibre synapses in the rat are from Napper and Harvey (1988).
- **Betz cells.** The cell body is 60 to 110 µm long (Braak and Braak 1976, cited by Szocsics et al.
  2021), and Betz cells are ~1/10 of the pyramidal cells of layer Vb (Rivara et al. 2003, seen in a
  summary). In the motor block, layer V is divided into Va and Vb, and only Vb has Betz cells, 1 in every 10
  pyramidal cells. The model's pyramidal soma is 64 to 89 µm tall and 50 to 70 µm wide.
- **Striatum.** In rodents, ~95% of the neurons are medium spiny neurons. In the human dorsal
  striatum, interneurons were 10.67% of the sequenced neuronal nuclei (Garma et al., 2023 version
  of the work published in 2024; seen in a summary), which gives ~89% medium spiny neurons. The giant
  cholinergic interneurons are 1 to 2% of the cells and are among the largest: 361 per mm³ on average in humans,
  with a triangular, oval, globular or spindle-shaped body (Bernácer et al. 2007). The histological section draws
  them at that density, 30 µm across as in the 3D block, only in the grey matter between the fibre bundles. The real
  density varies from one part of the striatum to another; the app uses the mean in all of them.
- **Other cell types.** VIP interneurons, almost a third of the interneurons of the human cortex (Fang et al.
  2022, seen in a summary), appear in layers II and III. The astrocytes are ~140 µm across, 2.6 times those of
  the mouse (Oberheim et al. 2009, seen in a summary). The dendrites of the globus pallidus have almost no spines
  (Sato et al. 2000, seen in a summary), and the principal neurons of the basolateral amygdala resemble
  pyramidal cells (Rasia-Filho et al. 2021, seen in a summary). The islands of layer II and the lamina
  dissecans of the entorhinal cortex follow the classical description. The proportions of cells in these
  blocks are approximate.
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
  patches, against ~1 µF/cm² in rodents (Eyal et al. 2016). Beaulieu-Laroche et al. (2018) did not find this
  difference: in layer V, they measured ~0.9 µF/cm² in humans too. The panel cites both results. The dendrites fire Ca²⁺ action potentials
  (dCaAPs) of 43.8 ± 13.8 mV and 4.4 ± 1.4 ms in width, which TTX does not block and Cd²⁺ abolishes;
  the action potential travelling back along the dendrite decays with a length constant of 290 µm
  (Gidon et al. 2020). In human layer V pyramidal cells, the input resistance of the distal dendrites
  is 35.1 MΩ (median), against 15.7 MΩ in the rat, with recordings up to 1,834 µm from the soma
  (Beaulieu-Laroche et al. 2018). The neuron in focus shows the axon initial segment (~40 µm) and, on
  myelinated axons, internodes of 80 µm separated by ~1 µm nodes; these lengths are approximate. The
  high density of Na⁺ channels in the initial segment is from Kole et al. (2008), seen in a summary. The pulses
  drawn start there and fade as they travel back through the dendrites, with a length constant chosen per cell
  type: short in the Purkinje cell, long in layer V pyramidal cells. The texts on the other cell types
  (Purkinje, CA1, thalamus, striatum, pallidum, amygdala, entorhinal) are general knowledge, mostly from rodents.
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
| Vesicles that fuse per action potential | 0 to 3, at random (none 20% of the time, one 40%, two 28%, three 12%) | not measured in the sources read; the proportions are a choice of the model, to show that release varies and sometimes fails | — |
| SNARE complex | 10 nm, 3 per docked vesicle | the full complex is 12 nm; the vesicle has ~70 synaptobrevins and ~15 synaptotagmins, of which only some form complexes | Takamori et al. 2006 |
| Timing of release | steps 2 to 5 | at physiological temperature, fusion follows Ca²⁺ entry by ~60 µs and the response starts ~150 µs after the start of the action potential (rat cerebellum) | Sabatini and Regehr 1996 (summary) |
| AMPA / NMDA receptors | 34 / 11 | at rat CA1 synapses, 8 to 9 gold particles per synapse for AMPA and 6 to 10 for NMDA; almost all synapses have NMDA receptors, and ~12% have no AMPA receptors | Racca et al. 2000 |
| Astrocyte glutamate transporters | 30 drawn | 12,000 GLT and 3,200 GLAST per µm³ of tissue (rat CA1) | Lehre and Danbolt 1998 (summary) |

Gold particles label receptors, but they are not a count of molecules: the number of receptors per
synapse was not found in the texts read, and the model's dozens are an estimate. The model sits
between the rodent and the human synapse: the active zone and the bouton are larger than in the
mouse and close to those of human layer 5, the docked vesicles are those of the mouse, and the
number of vesicles in the bouton is far below the human one, to keep the scene light. The spine and
bouton in focus are those of a typical excitatory synapse of the cortex, not of a particular layer. The
molecules always have the same size: the zoom only dives into spines with the measures of the scene.

**Other tissues.** In the cerebellum, the scene changes to the synapse between a parallel fibre and the Purkinje
cell: no functional NMDA receptors in adults, with AMPA and mGluR1 (Hoxha et al. 2016, seen in a summary),
Bergmann glia and long-term depression. In three places the scene is a different one, and the contact is on the
shaft of the dendrite, without a spine:

- *Globus pallidus and substantia nigra: inhibitory synapse (GABA).* A bouton of an axon, usually from the striatum,
  with 195 GABA-A receptors ~11 nm apart on a thin sheet of gephyrin (Liu et al. 2020, in cultured rat neurons),
  vesicles that are partly oval (Tao et al. 2018), GABA-B receptors outside the contact (Kaneda and Kita 2005) and the
  transporters GAT-1 on axons and GAT-3 on glia (Jin et al. 2011). Other terminals cover the dendrite, and one of them
  is excitatory, from the subthalamic nucleus: in monkeys, more than 80% of the terminals are GABAergic and 10 to 15%
  are subthalamic (Shink and Smith 1995). On dopamine neurons, the GABAergic part is 50% (Henny et al. 2012) or 70% or
  more (cited by Brazhnik et al. 2008), in rodents.
- *Thalamus: terminal of a sensory axon.* A large terminal with nine active zones ~0.6 µm apart, without glia between
  them, and the terminal of an interneuron that forms the triad. In the visual thalamus of the rat, a simple contact has
  27 synapses on average, and the release probability of each was 0.37 with 1 mM Ca²⁺ and 0.70 with 2 mM
  (Budisantoso et al. 2012). In the animals studied, these terminals are the minority of the synapses of the relay
  neuron (Wilson 1989; Bickford 2019).

These scenes do not show the curve of the potential at the soma: we found no measurements of it in human neurons of
these nuclei. The number of receptors, vesicles and neighbouring terminals, where no source is given above, is a choice
of the model. In the other nuclei, the scene is still that of the cortex, and the panel tells how the synapse there
differs.

**Receptors and recycling.** The NMDA receptor has two glutamate sites and two co-agonist sites (glycine or
D-serine), the latter already occupied, and only opens with both glutamate sites occupied and the membrane
depolarised, which expels the Mg²⁺ back into the cleft. The animation shows clathrin endocytosis; the ultrafast
one, without clathrin, in 50 to 100 ms (Watanabe et al. 2013, in mice, seen in a summary), is only mentioned in
the text.

The ~20 nm cleft crossed "in less than 1 µs" is a calculation, not a measurement: with the diffusion coefficient of
glutamate estimated in the cleft, ~0.33 µm²/ms (Nielsen et al. 2004, cited by Zheng et al. 2008; ~0.76 µm²/ms
in free solution), the mean time to cross 20 nm is x²/2D ≈ 0.6 µs. The molecular components (channels,
SNAREs, synaptotagmin, receptors, PSD-95/Homer/Shank, CaMKII, neurexin–neuroligin, mGluR, EAAT,
clathrin, microtubules and actin) have approximate sizes and positions, but their shapes are
simplified (groups of spheres and cylinders), not atomic structures.

**Physiology of the connection.** Between layer II and III pyramidal cells of the human middle temporal
gyrus, at 34 °C, 14% of the tested pairs were connected (25 of 185), and the human connections did not
fail (0%, against 25% in the mouse) and were ~3 times stronger (Hunt et al. 2023). The panel and the
real-time chart use the values of the paper: an EPSP of 1.12 mV and a rise of 2.6 ms (10 to 90%), which are
medians; a decay of 31.3 ms and ~4 contacts per connection, which are means (the contacts, of only 5
connections). The paper also gives 0.55, but that is the utilisation parameter (U) of a model of plasticity,
not a measured release probability. The curve of the chart has that same rise and peaks ~5 ms after the start
of the EPSP. The chart links each step of the animation to an approximate real time, with the 60 µs and
150 µs of Sabatini and Regehr (1996) and the EPSP of Hunt et al. (2023); the duration of clathrin recycling
("seconds") was not checked.

### Other approximations

- *Histological section.* The Nissl stain is computed by a shader from the meshes; these are not
  images of real slides. The inside of the cortex and of the white matter is decided by the winding number of
  the two surfaces. They have no medial wall (the region without an atlas area was discarded in the
  conversion): there, the section joins the loose ends of the outlines with straight lines. Where the plane
  runs along the cortex, far from both surfaces, the depth of the layers is estimated from the angle between
  the surface and the cut. The cell columns follow the distance along the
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

  On the surface, the folia change only the light and the colour; the outline and the selection are
  still those of the mesh. In the histological section, the same fissures enter the tissue as thin
  clefts, and the molecular, Purkinje and granular layers follow each folium down to the white matter.
  The depth of the sulci is illustrative, and the white matter in the core of the folia is drawn too,
  since the mesh does not have it.
- *Hippocampus.* The layer thicknesses are the means measured in CA1 of human brains: alveus 340 µm,
  oriens 60, pyramidale 1,130, radiatum 550 and lacunosum-moleculare 620 (Montero-Crespo et al. 2020).
  The mesh is a smooth outline without the subfields, which MRI at 1 mm does not separate. The section
  places the subfields by their position around the long axis of the hippocampus, in a coronal plane: CA1 on
  the side of the ventricle and below, CA2 and CA3 above, the subiculum below and inward, the dentate gyrus and
  the fimbria on the medial side. Each has layers thinner and more or less dense than those of CA1, in
  proportions chosen by eye. It is a scheme of the body of the hippocampus: the head, the tail and the real
  folding of the layers are not shown. The tissue block is always CA1.
- *Spine of the dive.* The synapse on a spine is a single scene, with a dendrite ~1 µm in diameter. The zoom picks, on
  the neuron in focus, a spine on a dendrite of that thickness, so that nothing changes size from one
  level to the next; it may therefore not be the one nearest to the centre of the screen.
- *Tissue type of each region* (list in "Scale levels"): MRI does not show the cytoarchitecture, and the atlas
  regions follow the gyri, not the areas. Within some regions, the type changes by rules of position, in
  `src/tissue.js`: area 4 reaches 4 mm from the postcentral gyrus in the lateral part of the precentral gyrus and
  12 mm near the midline; area 3b, 6 mm from the precentral gyrus; area 6, 26 mm in front of the motor area; the
  insula, the orbitofrontal cortex and the posterior cingulate are divided by planes. The real borders vary by many
  millimetres from one person to another. The distances were chosen for this project. The "limbic" profile
  is a single one for agranular and dysgranular areas that differ a lot from each other. The lingual gyrus and
  the cuneus, which contain part of V1, use the association profile, and in Heschl's gyrus everything is
  koniocortex. For a classification made on histology, see García-Cabezas et al. (2020) and Scholtens et al.
  (2015).
- *Nuclei.* The thalamus lacks the reticular nucleus, the amygdala shows only the basolateral complex, the two
  segments of the globus pallidus are a single mesh, and outside the nuclei that have their own mesh the brainstem is an
  average tissue, without its other nuclei and tracts. Those of the medulla, such as the inferior olive, and the nuclei of
  the base of the pons are in neither of the two atlases.
- *Nuclei of the brainstem and of the subthalamus.* The 1 mm MRI of this brain does not show them. The shapes come from two
  atlases in MNI152 space, brought in by an affine transform: first by the centres of the putamen, caudate, accumbens and
  pallidum; then by the edge of the brainstem and of the fourth ventricle, laid against the T1 image of the atlas (the
  method of Greve and Fischl 2009). In the end, the edge of the brainstem lies 0.75 mm from the edge in the image (median;
  75% of the points within 1.75 mm). That is the error of the surface of the brainstem: that of each nucleus, inside it,
  could not be measured, and should be 1 to 2 mm. The shapes were smoothed (0.8 mm) and clipped to fit in the brainstem
  and in the ventral diencephalon, and keep 69 to 97% of their volume in the atlas. In the locus coeruleus and the
  laterodorsal nucleus, which are thin, the 1 mm grid of the atlases weighs more. The borders between one nucleus and
  another are those of the atlases and, in reality, are gradual.
- *Tissue of these nuclei.* Numbers of neurons from counts in human brains: substantia nigra (Rudow et al. 2008; Alho et al.
  2016), subthalamic nucleus (Bokulić et al. 2021; Zwirner et al. 2017), dorsal raphe nucleus (Baker et al. 1991),
  pedunculopontine and laterodorsal nuclei (Manaye et al. 1999). In the locus coeruleus, the studies go from ~20,000
  (German et al. 1988) to ~50,000 on each side (Sharma et al. 2010). The size of the cell bodies, the mixture of types and
  the myelin are approximate, and the parabrachial complex uses the tissue of the reticular formation.
- *Names and functions of the regions.* The names of the structures were checked in the *Terminologia Neuroanatomica*
  (FIPAT 2017); only "ventral diencephalon" and "banks of the superior temporal sulcus" are not in it, because they are
  FreeSurfer labels. Each function described in the panel was compared with reviews and studies of the region, seen in
  abstracts and listed in the bibliography. The sentences of descriptive anatomy, such as those that say where a ventricle
  runs, are general knowledge. A description of two lines simplifies: almost every region takes part in more functions
  than the ones named.
- *Brodmann areas.* They are the ones usually given to each region, plus the ones that two atlases of Brodmann's map put
  there (Van Essen 2005; Pijnenburg et al. 2021): at least 10% of the region in each and 15% on average, measured on the
  average brain of FreeSurfer by `tools/brodmann-overlap.mjs`. The correspondence is still approximate: both atlases carry
  Brodmann's drawing over to the brain by the sulci, without histology, and they sometimes disagree. In the entorhinal
  cortex, for example, one puts mostly area 20, and the other, area 28. Area 12 is in neither of them. Areas 13 to 16,
  which some atlases put in the insula, come from the numbering of the monkey, not from Brodmann's human map.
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
src/folia.js              folia and fissures of the cerebellum: the same on the surface, in the section and in the tissue block
src/tissue.js             type of cortex at each point of the surface (rules of position within the regions)
src/section.js            histological section: Nissl stain shader and lookup of the tissue under a point
src/section-worker.js     slicing of the real meshes and acceleration grid, in a Web Worker (the zoom does not stall)
src/micro.js              micro scene (µm): tissue profiles, cell types, neuron in focus
src/morph.js              procedural generation of morphologies, neurite/point shaders, tubes
src/synapse.js            nano scene (nm): synapse and animation of the transmission
src/synapse-shaft.js      the other synapse scenes: the inhibitory one of the globus pallidus and the substantia nigra, and the sensory one of the thalamus
src/cellshape.js          organic cell surfaces (distance fields + surface nets)
src/spines.js             spines and boutons of the micro level (shapes drawn from a continuum)
src/regions.js            anatomical metadata (names, functions, Brodmann areas)
src/i18n.js               language of the page; swaps each text for its translation
src/en.js                 the texts in English, keyed by the Portuguese sentence
sources.en.html           "Data and sources" window in English, generated from README.en.md
data/brain.mesh.gz|json   compressed meshes (3.4 MB) and index
data/white.mesh.gz        white matter surface (1.2 MB), the inner limit of the cortex
data/nuclei.mesh.gz       nuclei of the brainstem and of the subthalamus (0.2 MB), from two atlases
data/LICENSE-meshes.txt   licence of the meshes (CC BY-SA 3.0; the nuclei, CC BY-SA 4.0)
tools/convert-meshes.ps1  OBJ → binary → brain.mesh.gz converter
tools/convert-white.ps1   converter of the white surface → white.mesh.gz, with verification
tools/convert-nuclei.mjs  nuclei of the atlases → nuclei.mesh.gz: fit to the brain, clipping and meshes
tools/brodmann-overlap.mjs  checks the Brodmann areas of src/regions.js against two atlases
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
the orbit angles, `n` the surface normal, `b`, `k`, `bm` and `e` the tissue block (`e` is the stretch of its thickness), `v` the version of the link, and the rest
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
| White matter surface (the inner limit of the cortex) | *Brain for Blender*: file `white_DK_obj.tar.bz2`, of the same brain | `tools/convert-white.ps1` stores only the positions of the vertices, losslessly → `data/white.mesh.gz` | Cortical thickness in the section and in the tissue block |
| 3D meshes: pial surface with 68 cortical regions and 32 subcortical structures (~506 thousand vertices, ~890 thousand triangles) | *Brain for Blender*, Anderson M. Winkler (brainder.org): files `pial_DK_obj.tar.bz2` and `subcortical_obj.tar.bz2`. A single real brain, an average of 12 MRI acquisitions processed in FreeSurfer | `tools/convert-meshes.ps1` and `tools/compress-brain.ps1` convert the OBJ files into a compact binary and compress it losslessly, without editing the geometry → `data/brain.mesh.gz` and `data/brain.json` | Whole brain, regions, cuts, histological section |
| Nuclei of the brainstem and of the subthalamus (25 meshes) | CIT168 atlas v1.1.0 (Pauli et al. 2018, CC BY 4.0): substantia nigra, ventral tegmental area, red nucleus, subthalamic nucleus. Harvard Ascending Arousal Network Atlas v2.0 (Edlow et al. 2023, CC0): the others | `tools/convert-nuclei.mjs` takes the atlases from MNI152 space to this brain by the shape of the brainstem, smooths and clips them and makes the meshes → `data/nuclei.mesh.gz`. Approximate position: the nuclei do not show in the MRI of this brain | Inner structures, search, section, tissue block |
| Division of the cortex into 34 regions per hemisphere | Desikan-Killiany atlas, applied by FreeSurfer (already in the meshes) | Mesh names | Regions, colours, search |
| Subcortical structures (thalamus, basal ganglia, hippocampus, amygdala, cerebellum, brainstem, ventricles, corpus callosum) | Automatic FreeSurfer segmentation (`aseg`), already in the meshes | Mesh names | Inner structures, search |
| Names, lobes, Brodmann areas, descriptions and functions | Written for this project. Names checked in the Terminologia Neuroanatomica (FIPAT 2017), functions compared with papers seen in abstracts (listed in the bibliography) and Brodmann areas measured in two atlases (Van Essen 2005; Pijnenburg et al. 2021). The correspondence between the Desikan-Killiany regions and the Brodmann areas is approximate | `src/regions.js` | Information panel, search |
| Type of cortex within each region (areas 4 and 6, 3b, agranular or granular) | Rules of position written for this project from general knowledge of cytoarchitecture; the borders were not measured on this brain | `src/tissue.js` | Section, tissue block |
| Histological section with a Nissl stain | Computed on the GPU by a procedural shader from the meshes. Not images of real slides. The visual style is inspired by brainmaps.org, but no data from there was used | `src/section.js`, `src/section-worker.js` | Histological section level |
| Mean thickness of each type of cortex and proportion of the layers | Atlas of von Economo and Koskinas and BigBrain, as reported in Wagstyl et al. 2020; layer proportions checked in the association profile | `src/micro.js` (profiles), `src/section.js` | Section, layers and columns |
| Thickness of the layers of the hippocampus | CA1 of human brains (Montero-Crespo et al. 2020). The position of the other subfields is a scheme of this project | `src/micro.js` (profile), `src/section.js` | Section, layers |
| Width of the minicolumns | Human range of 35 to 60 µm (Buxhoeveden and Casanova 2002, seen in a summary) | `src/section.js` | Section (cell columns) |
| Number of neurons, glial cells and synapses in the human brain and cortex | Azevedo et al. 2009, H01 (Shapson-Coe et al. 2024) and FIB-SEM counts (Cano-Astorga et al. 2021) | Texts of `src/micro.js` and `src/main.js` | Brain, cortex and synapse panels |
| Human spines, Purkinje cells, Betz cells, neurons of the striatum | Ofer et al. 2022 and Eyal et al. 2018 (with the data of Benavides-Piccione et al. 2013); Shepherd and Harris 1998 (boutons, seen in a summary); Busch and Hansel 2025 and Masoli et al. 2024; Rivara et al. 2003; Garma et al. 2024 (the last four seen in summaries) | Parameters and texts of `src/micro.js`; shapes of the spines and boutons in `src/spines.js` | Tissue block, neuron in focus, dendrite and spines |
| Dimensions and composition of the synapse | Mouse CA1 (Schikorski and Stevens 1997), boutons of layers 4 and 5 of the human cortex (Yakoubi et al. 2019), synaptic vesicles (Takamori et al. 2006), receptors (Racca et al. 2000), timing of release (Sabatini and Regehr 1996), transporters (Lehre and Danbolt 1998), synapse of the cerebellum (Hoxha et al. 2016); table in "Accuracy" | `src/synapse.js` | Synapse level |
| Synapses of the globus pallidus, the substantia nigra and the thalamus | Shink and Smith 1995, Liu et al. 2020, Tao et al. 2018, Kaneda and Kita 2005, Jin et al. 2011, Sims et al. 2008, Henny et al. 2012, Budisantoso et al. 2012, Wilson 1989, Bickford 2019; notes in "Accuracy" | `src/synapse-shaft.js`, `src/spines.js` | Synapse level in these tissues |
| Number of neurons in the nuclei of the brainstem and of the subthalamus | Rudow et al. 2008, Alho et al. 2016, Bokulić et al. 2021, Zwirner et al. 2017, Baker et al. 1991, Manaye et al. 1999, German et al. 1988, Sharma et al. 2010, Stacho et al. 2024, Sos et al. 2017 | `src/micro.js`, `src/regions.js` | Section, tissue block, panels |
| Column circuit, physiology of the neuron and of the synaptic connection | Thomson and Lamy 2007, Eyal et al. 2016, Gidon et al. 2020, Beaulieu-Laroche et al. 2018, Hunt et al. 2023; table and notes in "Accuracy" | Texts of `src/main.js`; initial segment and myelin in `src/micro.js`; real-time chart in `src/main.js` | Layers and columns, neuron, synapse |
| Shapes of the cells, molecules and circuits | **Procedural models**, generated by rules with fixed seeds; simplified shapes, not reconstructions or atomic structures | `src/micro.js`, `src/morph.js`, `src/spines.js`, `src/synapse.js`, `src/cellshape.js` | Micro and nano levels |
| Texts in Portuguese and in English | Written for this project | `src/regions.js`, `src/micro.js`, `src/synapse.js`, `src/main.js`, `src/en.js` | The whole interface |

**Software:** Three.js r160 (MIT), included in `vendor/three/`.

## Bibliography

### Sources of the data

- Winkler, A. M. *Brain for Blender*. brainder.org. <https://brainder.org/research/brain-for-blender/>
  (CC BY-SA 3.0 licence; notice in `data/LICENSE-meshes.txt`).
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
  nuclei. *Scientific Data*, 5, 180063, 2018 (CIT168 atlas; CC BY 4.0 licence; files at <https://osf.io/jkzwp/>).
  <https://doi.org/10.1038/sdata.2018.63>
- Edlow, B. L.; Olchanyi, M.; Freeman, H. J. et al. *Harvard Ascending Arousal Network Atlas — Version 2.0*. Dryad, 2023
  (CC0 licence). <https://doi.org/10.5061/dryad.zw3r228d2>
- Edlow, B. L.; Olchanyi, M.; Freeman, H. J. et al. Multimodal MRI reveals brainstem connections that sustain
  wakefulness in human consciousness. *Science Translational Medicine*, 16(745), eadj4303, 2024.
  <https://doi.org/10.1126/scitranslmed.adj4303>
- Greve, D. N.; Fischl, B. Accurate and robust brain image alignment using boundary-based registration.
  *NeuroImage*, 48(1), 63–72, 2009. <https://doi.org/10.1016/j.neuroimage.2009.06.060>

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
- Montero-Crespo, M.; Dominguez-Alvaro, M.; Rondon-Carrillo, P.; Alonso-Nanclares, L.; DeFelipe, J.;
  Blazquez-Llorca, L. Three-dimensional synaptic organization of the human hippocampal CA1 field.
  *eLife*, 9, e57013, 2020 (layer thicknesses). <https://doi.org/10.7554/eLife.57013>

Seen only in search summaries, without reading the full text:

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
  Structure and Function*, 226(1), 281–296, 2021 (size of Betz cells, 60–110 µm, from Braak and
  Braak 1976). <https://doi.org/10.1007/s00429-020-02182-8>
- Garma, L. D. et al. Interneuron diversity in the human dorsal striatum. *Nature Communications*, 15,
  6164, 2024; the proportion of interneurons (10.67%) is from the 2023 preliminary version.
  <https://doi.org/10.1038/s41467-024-50414-w> and <https://pmc.ncbi.nlm.nih.gov/articles/PMC10246286/>
- Alonso-Nanclares, L.; Gonzalez-Soriano, J.; Rodriguez, J. R.; DeFelipe, J. Gender differences in
  human cortical synaptic density. *PNAS*, 105(38), 14615–14619, 2008 (value cited by Cano-Astorga et al.).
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

Read in part (density, relative size and shape of the cholinergic interneurons):

- Bernácer, J.; Prensa, L.; Giménez-Amaya, J. M. Cholinergic interneurons are differentially distributed in the human
  striatum. *PLoS ONE*, 2(11), e1174, 2007. <https://doi.org/10.1371/journal.pone.0001174>

### On the nuclei of the brainstem and of the subthalamus

Read in part (the passages from which the numbers come):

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

Seen in abstracts:

- German, D. C.; Walker, B. S.; Manaye, K. et al. The human locus coeruleus: computer reconstruction of cellular
  distribution. *Journal of Neuroscience*, 8(5), 1776–1788, 1988. <https://doi.org/10.1523/JNEUROSCI.08-05-01776.1988>
- Baker, K. G.; Halliday, G. M.; Hornung, J. P. et al. Distribution, morphology and number of monoamine-synthesizing and
  substance P-containing neurons in the human dorsal raphe nucleus. *Neuroscience*, 42(3), 757–775, 1991.
  <https://doi.org/10.1016/0306-4522(91)90043-N>
- Manaye, K. F.; Zweig, R.; Wu, D. et al. Quantification of cholinergic and select non-cholinergic mesopontine neuronal
  populations in the human brain. *Neuroscience*, 89(3), 759–770, 1999. <https://doi.org/10.1016/S0306-4522(98)00380-7>
- Sos, K. E.; Mayer, M. I.; Cserép, C. et al. Cellular architecture and transmitter phenotypes of neurons of the mouse
  median raphe region. *Brain Structure and Function*, 222(1), 287–299, 2017. <https://doi.org/10.1007/s00429-016-1217-x>

### On the names, the functions and the Brodmann areas of the regions

Names and areas. The terminology and the files of the two atlases were used directly; the papers were seen in abstracts:

- FIPAT. *Terminologia Neuroanatomica*. Federative International Programme for Anatomical Terminology, 2017.
  <https://libraries.dal.ca/Fipat/tna.html>
- Van Essen, D. C. A Population-Average, Landmark- and Surface-based (PALS) atlas of human cerebral cortex.
  *NeuroImage*, 28(3), 635–662, 2005. <https://doi.org/10.1016/j.neuroimage.2005.06.058>
- Pijnenburg, R.; Scholtens, L. H.; Ardesch, D. J. et al. Myelo- and cytoarchitectonic microstructural and functional
  human cortical atlases reconstructed in common MRI space. *NeuroImage*, 239, 118274, 2021.
  <https://doi.org/10.1016/j.neuroimage.2021.118274>
- Zilles, K.; Amunts, K. Centenary of Brodmann's map — conception and fate. *Nature Reviews Neuroscience*, 11(2),
  139–145, 2010. <https://doi.org/10.1038/nrn2776>

Functions described in the panel, by region. Seen in abstracts:

- **Superior frontal gyrus.** Nachev, P.; Kennard, C.; Husain, M. Functional role of the supplementary and
  pre-supplementary motor areas. *Nature Reviews Neuroscience*, 9(11), 856–869, 2008. <https://doi.org/10.1038/nrn2478>
- du Boisgueheneuc, F.; Levy, R.; Volle, E. et al. Functions of the left superior frontal gyrus in humans: a lesion
  study. *Brain*, 129(12), 3315–3328, 2006. <https://doi.org/10.1093/brain/awl244>
- Goldberg, I. I.; Harel, M.; Malach, R. When the brain loses its self: prefrontal inactivation during sensorimotor
  processing. *Neuron*, 50(2), 329–339, 2006. <https://doi.org/10.1016/j.neuron.2006.03.015>
- **Middle frontal gyrus.** Petrides, M. Lateral prefrontal cortex: architectonic and functional organization.
  *Philosophical Transactions of the Royal Society B*, 360(1456), 781–795, 2005.
  <https://doi.org/10.1098/rstb.2005.1631>
- Miller, E. K.; Cohen, J. D. An integrative theory of prefrontal cortex function. *Annual Review of Neuroscience*, 24,
  167–202, 2001. <https://doi.org/10.1146/annurev.neuro.24.1.167>
- Kim, C.; Johnson, N. F.; Cilles, S. E. et al. Common and distinct mechanisms of cognitive flexibility in prefrontal
  cortex. *Journal of Neuroscience*, 31(13), 4771–4779, 2011. <https://doi.org/10.1523/JNEUROSCI.5923-10.2011>
- Vernet, M.; Quentin, R.; Chanes, L. et al. Frontal eye field, where art thou? Anatomy, function, and non-invasive
  manipulation of frontal regions involved in eye movements and associated cognitive operations. *Frontiers in
  Integrative Neuroscience*, 8, 66, 2014. <https://doi.org/10.3389/fnint.2014.00066>
- **Inferior frontal gyrus.** Amunts, K.; Schleicher, A.; Bürgel, U. et al. Broca's region revisited: cytoarchitecture
  and intersubject variability. *Journal of Comparative Neurology*, 412(2), 319–341, 1999.
  <https://doi.org/10.1002/(SICI)1096-9861(19990920)412:2%3C319::AID-CNE10%3E3.0.CO;2-7>
- Friederici, A. D. The brain basis of language processing: from structure to function. *Physiological Reviews*, 91(4),
  1357–1392, 2011. <https://doi.org/10.1152/physrev.00006.2011>
- Badre, D.; Wagner, A. D. Left ventrolateral prefrontal cortex and the cognitive control of memory. *Neuropsychologia*,
  45(13), 2883–2901, 2007. <https://doi.org/10.1016/j.neuropsychologia.2007.06.015>
- Aron, A. R.; Robbins, T. W.; Poldrack, R. A. Inhibition and the right inferior frontal cortex: one decade on. *Trends
  in Cognitive Sciences*, 18(4), 177–185, 2014. <https://doi.org/10.1016/j.tics.2013.12.003>
- **Orbitofrontal cortex.** Kringelbach, M. L.; Rolls, E. T. The functional neuroanatomy of the human orbitofrontal
  cortex: evidence from neuroimaging and neuropsychology. *Progress in Neurobiology*, 72(5), 341–372, 2004.
  <https://doi.org/10.1016/j.pneurobio.2004.03.006>
- **Frontal pole.** Mansouri, F. A.; Koechlin, E.; Rosa, M. G. P. et al. Managing competing goals - a key role for the
  frontopolar cortex. *Nature Reviews Neuroscience*, 18(11), 645–657, 2017. <https://doi.org/10.1038/nrn.2017.111>
- Fleming, S. M.; Weil, R. S.; Nagy, Z. et al. Relating introspective accuracy to individual differences in brain
  structure. *Science*, 329(5998), 1541–1543, 2010. <https://doi.org/10.1126/science.1191883>
- **Precentral gyrus.** Geyer, S.; Ledberg, A.; Schleicher, A. et al. Two different areas within the primary motor
  cortex of man. *Nature*, 382(6594), 805–807, 1996. <https://doi.org/10.1038/382805a0>
- Gordon, E. M.; Chauvin, R. J.; Van, A. N. et al. A somato-cognitive action network alternates with effector regions in
  motor cortex. *Nature*, 617(7960), 351–359, 2023. <https://doi.org/10.1038/s41586-023-05964-2>
- **Paracentral lobule.** Yani, M. S.; Wondolowski, J. H.; Eckel, S. P. et al. Distributed representation of pelvic
  floor muscles in human motor cortex. *Scientific Reports*, 8(1), 7213, 2018.
  <https://doi.org/10.1038/s41598-018-25705-0>
- Asavasopon, S.; Rana, M.; Kirages, D. J. et al. Cortical activation associated with muscle synergies of the human male
  pelvic floor. *Journal of Neuroscience*, 34(41), 13811–13818, 2014. <https://doi.org/10.1523/JNEUROSCI.2073-14.2014>
- **Postcentral gyrus.** Geyer, S.; Schleicher, A.; Zilles, K. Areas 3a, 3b, and 1 of human primary somatosensory
  cortex. *NeuroImage*, 10(1), 63–83, 1999. <https://doi.org/10.1006/nimg.1999.0440>
- Vierck, C. J.; Whitsel, B. L.; Favorov, O. V. et al. Role of primary somatosensory cortex in the coding of pain.
  *Pain*, 154(3), 334–344, 2013. <https://doi.org/10.1016/j.pain.2012.10.021>
- **Superior parietal lobule.** Culham, J. C.; Valyear, K. F. Human parietal cortex in action. *Current Opinion in
  Neurobiology*, 16(2), 205–212, 2006. <https://doi.org/10.1016/j.conb.2006.03.005>
- Wolpert, D. M.; Goodbody, S. J.; Husain, M. Maintaining internal representations: the role of the human superior
  parietal lobe. *Nature Neuroscience*, 1(6), 529–533, 1998. <https://doi.org/10.1038/2245>
- **Angular gyrus.** Seghier, M. L. The angular gyrus: multiple functions and multiple subdivisions. *The
  Neuroscientist*, 19(1), 43–61, 2013. <https://doi.org/10.1177/1073858412440596>
- **Supramarginal gyrus.** Hartwigsen, G.; Baumgaertner, A.; Price, C. J. et al. Phonological decisions require both the
  left and right supramarginal gyri. *PNAS*, 107(38), 16494–16499, 2010. <https://doi.org/10.1073/pnas.1008121107>
- Silani, G.; Lamm, C.; Ruff, C. C. et al. Right supramarginal gyrus is crucial to overcome emotional egocentricity bias
  in social judgments. *Journal of Neuroscience*, 33(39), 15466–15476, 2013.
  <https://doi.org/10.1523/JNEUROSCI.1488-13.2013>
- Buxbaum, L. J.; Shapiro, A. D.; Coslett, H. B. Critical brain regions for tool-related and imitative actions: a
  componential analysis. *Brain*, 137(7), 1971–1985, 2014. <https://doi.org/10.1093/brain/awu111>
- **Precuneus.** Cavanna, A. E.; Trimble, M. R. The precuneus: a review of its functional anatomy and behavioural
  correlates. *Brain*, 129(3), 564–583, 2006. <https://doi.org/10.1093/brain/awl004>
- **Default mode network.** Buckner, R. L.; Andrews-Hanna, J. R.; Schacter, D. L. The brain's default network: anatomy,
  function, and relevance to disease. *Annals of the New York Academy of Sciences*, 1124, 1–38, 2008.
  <https://doi.org/10.1196/annals.1440.011>
- **Superior temporal gyrus and Heschl's gyrus.** Binder, J. R. The Wernicke area: Modern evidence and a
  reinterpretation. *Neurology*, 85(24), 2170–2175, 2015. <https://doi.org/10.1212/WNL.0000000000002219>
- Morosan, P.; Rademacher, J.; Schleicher, A. et al. Human primary auditory cortex: cytoarchitectonic subdivisions and
  mapping into a spatial reference system. *NeuroImage*, 13(4), 684–701, 2001. <https://doi.org/10.1006/nimg.2000.0715>
- Da Costa, S.; van der Zwaag, W.; Marques, J. P. et al. Human primary auditory cortex follows the shape of Heschl's
  gyrus. *Journal of Neuroscience*, 31(40), 14067–14075, 2011. <https://doi.org/10.1523/JNEUROSCI.2000-11.2011>
- **Superior temporal sulcus.** Deen, B.; Koldewyn, K.; Kanwisher, N. et al. Functional Organization of Social
  Perception and Cognition in the Superior Temporal Sulcus. *Cerebral Cortex*, 25(11), 4596–4609, 2015.
  <https://doi.org/10.1093/cercor/bhv111>
- **Middle temporal gyrus.** Binder, J. R.; Desai, R. H.; Graves, W. W. et al. Where is the semantic system? A critical
  review and meta-analysis of 120 functional neuroimaging studies. *Cerebral Cortex*, 19(12), 2767–2796, 2009.
  <https://doi.org/10.1093/cercor/bhp055>
- Malikovic, A.; Amunts, K.; Schleicher, A. et al. Cytoarchitectonic analysis of the human extrastriate cortex in the
  region of V5/MT+: a probabilistic, stereotaxic map of area hOc5. *Cerebral Cortex*, 17(3), 562–574, 2007.
  <https://doi.org/10.1093/cercor/bhj181>
- **Inferior temporal gyrus.** Conway, B. R. The Organization and Operation of Inferior Temporal Cortex. *Annual Review
  of Vision Science*, 4, 381–402, 2018. <https://doi.org/10.1146/annurev-vision-091517-034202>
- **Fusiform gyrus.** Weiner, K. S.; Zilles, K. The anatomical and functional specialization of the fusiform gyrus.
  *Neuropsychologia*, 83, 48–62, 2016. <https://doi.org/10.1016/j.neuropsychologia.2015.06.033>
- Grill-Spector, K.; Weiner, K. S. The functional architecture of the ventral temporal cortex and its role in
  categorization. *Nature Reviews Neuroscience*, 15(8), 536–548, 2014. <https://doi.org/10.1038/nrn3747>
- Dehaene, S.; Cohen, L. The unique role of the visual word form area in reading. *Trends in Cognitive Sciences*, 15(6),
  254–262, 2011. <https://doi.org/10.1016/j.tics.2011.04.003>
- **Entorhinal cortex.** Jacobs, J.; Weidemann, C. T.; Miller, J. F. et al. Direct recordings of grid-like neuronal
  activity in human spatial navigation. *Nature Neuroscience*, 16(9), 1188–1190, 2013. <https://doi.org/10.1038/nn.3466>
- Braak, H.; Braak, E. Neuropathological stageing of Alzheimer-related changes. *Acta Neuropathologica*, 82(4), 239–259,
  1991. <https://doi.org/10.1007/BF00308809>
- **Parahippocampal gyrus.** Aminoff, E. M.; Kveraga, K.; Bar, M. The role of the parahippocampal cortex in cognition.
  *Trends in Cognitive Sciences*, 17(8), 379–390, 2013. <https://doi.org/10.1016/j.tics.2013.06.009>
- **Temporal pole.** Olson, I. R.; Plotzker, A.; Ezzyat, Y. The Enigmatic temporal pole: a review of findings on social
  and emotional processing. *Brain*, 130(7), 1718–1731, 2007. <https://doi.org/10.1093/brain/awm052>
- **Occipital lobe.** Amunts, K.; Malikovic, A.; Mohlberg, H. et al. Brodmann's areas 17 and 18 brought into stereotaxic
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
- **Cingulate cortex.** Vogt, B. A. Pain and emotion interactions in subregions of the cingulate gyrus. *Nature Reviews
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
- **Insula.** Craig, A. D. How do you feel — now? The anterior insula and human awareness. *Nature Reviews
  Neuroscience*, 10(1), 59–70, 2009. <https://doi.org/10.1038/nrn2555>
- Small, D. M. Taste representation in the human insula. *Brain Structure and Function*, 214(5–6), 551–561, 2010.
  <https://doi.org/10.1007/s00429-010-0266-9>
- Uddin, L. Q.; Nomi, J. S.; Hébert-Seropian, B. et al. Structure and Function of the Human Insula. *Journal of Clinical
  Neurophysiology*, 34(4), 300–306, 2017. <https://doi.org/10.1097/WNP.0000000000000377>
- Holtmann, O.; Bruchmann, M.; Mönig, C. et al. Lateralized Deficits of Disgust Processing After Insula-Basal Ganglia
  Damage. *Frontiers in Psychology*, 11, 1429, 2020. <https://doi.org/10.3389/fpsyg.2020.01429>
- **Thalamus.** Sherman, S. M. Thalamus plays a central role in ongoing cortical functioning. *Nature Neuroscience*,
  19(4), 533–541, 2016. <https://doi.org/10.1038/nn.4269>
- McCormick, D. A.; Bal, T. Sleep and arousal: thalamocortical mechanisms. *Annual Review of Neuroscience*, 20, 185–215,
  1997. <https://doi.org/10.1146/annurev.neuro.20.1.185>
- Halassa, M. M.; Kastner, S. Thalamic functions in distributed cognitive control. *Nature Neuroscience*, 20(12),
  1669–1679, 2017. <https://doi.org/10.1038/s41593-017-0020-1>
- Courtiol, E.; Wilson, D. A. The olfactory thalamus: unanswered questions about the role of the mediodorsal thalamic
  nucleus in olfaction. *Frontiers in Neural Circuits*, 9, 49, 2015. <https://doi.org/10.3389/fncir.2015.00049>
- **Basal ganglia.** Lanciego, J. L.; Luquin, N.; Obeso, J. A. Functional neuroanatomy of the basal ganglia. *Cold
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
- **Hypothalamus.** Saper, C. B.; Lowell, B. B. The hypothalamus. *Current Biology*, 24(23), R1111–R1116, 2014.
  <https://doi.org/10.1016/j.cub.2014.10.023>
  (no abstract; only the record was checked)
- **Hippocampus.** Burgess, N.; Maguire, E. A.; O'Keefe, J. The human hippocampus and spatial and episodic memory.
  *Neuron*, 35(4), 625–641, 2002. <https://doi.org/10.1016/s0896-6273(02)00830-9>
- Ekstrom, A. D.; Kahana, M. J.; Caplan, J. B. et al. Cellular networks underlying human spatial navigation. *Nature*,
  425(6954), 184–188, 2003. <https://doi.org/10.1038/nature01964>
- **Amygdala.** Janak, P. H.; Tye, K. M. From circuits to behaviour in the amygdala. *Nature*, 517(7534), 284–292, 2015.
  <https://doi.org/10.1038/nature14188>
- **Cerebellum.** Manto, M.; Bower, J. M.; Conforto, A. B. et al. Consensus paper: roles of the cerebellum in motor
  control — the diversity of ideas on cerebellar involvement in movement. *Cerebellum*, 11(2), 457–487, 2012.
  <https://doi.org/10.1007/s12311-011-0331-9>
- Schmahmann, J. D. The cerebellum and cognition. *Neuroscience Letters*, 688, 62–75, 2019.
  <https://doi.org/10.1016/j.neulet.2018.07.005>
- **Corpus callosum.** Hofer, S.; Frahm, J. Topography of the human corpus callosum revisited — comprehensive fiber
  tractography using diffusion tensor magnetic resonance imaging. *NeuroImage*, 32(3), 989–994, 2006.
  <https://doi.org/10.1016/j.neuroimage.2006.05.044>
- **Ventricles.** Sakka, L.; Coll, G.; Chazal, J. Anatomy and physiology of cerebrospinal fluid. *European Annals of
  Otorhinolaryngology, Head and Neck Diseases*, 128(6), 309–316, 2011. <https://doi.org/10.1016/j.anorl.2011.03.002>
- **Brainstem.** Fernández-Gil, M. A.; Palacios-Bote, R.; Leo-Barahona, M. et al. Anatomy of the brainstem: a gaze into
  the stem of life. *Seminars in Ultrasound, CT and MRI*, 31(3), 196–219, 2010.
  <https://doi.org/10.1053/j.sult.2010.03.006>
- Brown, R. E.; Basheer, R.; McKenna, J. T. et al. Control of sleep and wakefulness. *Physiological Reviews*, 92(3),
  1087–1187, 2012. <https://doi.org/10.1152/physrev.00032.2011>
- **Ventral tegmental area.** Morales, M.; Margolis, E. B. Ventral tegmental area: cellular heterogeneity, connectivity
  and behaviour. *Nature Reviews Neuroscience*, 18(2), 73–85, 2017. <https://doi.org/10.1038/nrn.2016.165>
- **Red nucleus.** Basile, G. A.; Quartu, M.; Bertino, S. et al. Red nucleus structure and function: from anatomy to
  clinical neurosciences. *Brain Structure and Function*, 226(1), 69–91, 2021.
  <https://doi.org/10.1007/s00429-020-02171-x>
- **Periaqueductal grey.** Behbehani, M. M. Functional characteristics of the midbrain periaqueductal gray. *Progress in
  Neurobiology*, 46(6), 575–605, 1995. <https://doi.org/10.1016/0301-0082(95)00009-K>
- Faull, O. K.; Subramanian, H. H.; Ezra, M. et al. The midbrain periaqueductal gray as an integrative and interoceptive
  neural structure for breathing. *Neuroscience and Biobehavioral Reviews*, 98, 135–144, 2019.
  <https://doi.org/10.1016/j.neubiorev.2018.12.020>
- **Raphe nuclei.** Hornung, J. P. The human raphe nuclei and the serotonergic system. *Journal of Chemical
  Neuroanatomy*, 26(4), 331–343, 2003. <https://doi.org/10.1016/j.jchemneu.2003.10.002>
- Michelsen, K. A.; Prickaerts, J.; Steinbusch, H. W. The dorsal raphe nucleus and serotonin: implications for
  neuroplasticity linked to major depression and Alzheimer's disease. *Progress in Brain Research*, 172, 233–264, 2008.
  <https://doi.org/10.1016/S0079-6123(08)00912-6>
- Monti, J. M. The structure of the dorsal raphe nucleus and its relevance to the regulation of sleep and wakefulness.
  *Sleep Medicine Reviews*, 14(5), 307–317, 2010. <https://doi.org/10.1016/j.smrv.2009.11.004>
- Huang, W.; Ikemoto, S.; Wang, D. V. Median Raphe Nonserotonergic Neurons Modulate Hippocampal Theta Oscillations.
  *Journal of Neuroscience*, 42(10), 1987–1998, 2022. <https://doi.org/10.1523/JNEUROSCI.1536-21.2022>
- **Locus coeruleus.** Sara, S. J. The locus coeruleus and noradrenergic modulation of cognition. *Nature Reviews
  Neuroscience*, 10(3), 211–223, 2009. <https://doi.org/10.1038/nrn2573>
- Weinshenker, D. Long Road to Ruin: Noradrenergic Dysfunction in Neurodegenerative Disease. *Trends in Neurosciences*,
  41(4), 211–223, 2018. <https://doi.org/10.1016/j.tins.2018.01.010>
- **Laterodorsal and pedunculopontine nuclei.** Wang, H. L.; Morales, M. Pedunculopontine and laterodorsal tegmental
  nuclei contain distinct populations of cholinergic, glutamatergic and GABAergic neurons in the rat. *European Journal
  of Neuroscience*, 29(2), 340–358, 2009. <https://doi.org/10.1111/j.1460-9568.2008.06576.x>
- Kaneda, K. Neuroplasticity in cholinergic neurons of the laterodorsal tegmental nucleus contributes to the development
  of cocaine addiction. *European Journal of Neuroscience*, 50(3), 2239–2246, 2019. <https://doi.org/10.1111/ejn.13962>
- Mena-Segovia, J.; Bolam, J. P. Rethinking the Pedunculopontine Nucleus: From Cellular Organization to Function.
  *Neuron*, 94(1), 7–18, 2017. <https://doi.org/10.1016/j.neuron.2017.02.027>
- Thevathasan, W.; Debu, B.; Aziz, T. et al. Pedunculopontine nucleus deep brain stimulation in Parkinson's disease: A
  clinical review. *Movement Disorders*, 33(1), 10–20, 2018. <https://doi.org/10.1002/mds.27098>
- **Parabrachial complex.** Chiang, M. C.; Bowen, A.; Schier, L. A. et al. Parabrachial Complex: A Hub for Pain and
  Aversion. *Journal of Neuroscience*, 39(42), 8225–8230, 2019. <https://doi.org/10.1523/JNEUROSCI.1162-19.2019>
- Kaur, S.; Pedersen, N. P.; Yokota, S. et al. Glutamatergic signaling from the parabrachial nucleus plays a critical
  role in hypercapnic arousal. *Journal of Neuroscience*, 33(18), 7627–7640, 2013.
  <https://doi.org/10.1523/JNEUROSCI.0173-13.2013>
- **Reticular formation.** Torterolo, P.; Sampogna, S.; Chase, M. H. MCHergic projections to the nucleus pontis oralis
  participate in the control of active (REM) sleep. *Brain Research*, 1268, 76–87, 2009.
  <https://doi.org/10.1016/j.brainres.2009.02.055>
- Wang, N.; Perkins, E.; Zhou, L. et al. Reticular Formation Connections Underlying Horizontal Gaze: The Central
  Mesencephalic Reticular Formation (cMRF) as a Conduit for the Collicular Saccade Signal. *Frontiers in Neuroanatomy*,
  11, 36, 2017. <https://doi.org/10.3389/fnana.2017.00036>
- Bohlen, M. O.; Warren, S.; May, P. J. Is the central mesencephalic reticular formation a purely horizontal gaze
  center? *Brain Structure and Function*, 227(7), 2367–2393, 2022. <https://doi.org/10.1007/s00429-022-02532-8>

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
  neurons in adult human cerebral cortex. *Cerebral Cortex*, 33(6), 2857–2878, 2023 (abstract, methods, the legend of Figure 1 and the values quoted from the results).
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

Seen only in search summaries, without reading the full text:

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
  757–771, 2004 (the diffusion coefficient, cited by Zheng et al.). <https://doi.org/10.1016/j.neuron.2004.04.003>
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

### Visual inspiration

- brainmaps.org: an atlas of high-resolution histological slides. Only its style of navigation was
  an inspiration; no data was used.

## Licence

Developed by Daniel Hardt Lima • Co-author: Claude Opus 5.6  
<https://github.com/userhardt>

The code and the original texts of this project are under the **MIT licence** (`LICENSE.txt`). It
does not cover the data described below or Three.js (`vendor/three/LICENSE`, MIT).

### Licence of the data

The *Brain for Blender* meshes are by Anderson M. Winkler, released under the **Creative Commons
Attribution-ShareAlike 3.0** licence (CC BY-SA 3.0). `data/brain.mesh.gz`, `data/white.mesh.gz` and
`data/brain.json` are derived works and follow the same licence: anyone who redistributes these files, modified or not,
must give credit, keep the notice in `data/LICENSE-meshes.txt` and use the same licence. This
licence allows commercial use.

`data/nuclei.mesh.gz` (and the entry `nuclei` of `data/brain.json`) comes from two atlases: **CIT168**, by Pauli, Nili and
Tyszka (2018), under the **Creative Commons Attribution 4.0** licence (CC BY 4.0), and the **Harvard Ascending Arousal
Network Atlas v2.0**, by Edlow and others (2023), in the public domain (**CC0**). The shapes were fitted to this brain,
smoothed, and clipped by its meshes. The file is therefore distributed under the **Creative Commons
Attribution-ShareAlike 4.0** licence (CC BY-SA 4.0), with the credits of the atlases and of the meshes.

The credit also appears in the footer, at the bottom right of the
application, and the origin of each piece of data is in "Data sources", above, and in the "Data and
sources" window of the application.
