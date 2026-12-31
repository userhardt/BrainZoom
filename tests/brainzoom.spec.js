// Testes do aplicativo num navegador de verdade.
//
// A viagem guiada e os voos de nível usam o modo de simulação do próprio aplicativo
// (?debug&sim=…, em src/main.js): ele roda a lógica real de cada quadro a 60 passos por segundo,
// sem desenhar. O caminho inteiro (corte, bloco de tecido, mergulho no espinho, sinapse) é
// percorrido em segundos e não depende da velocidade da placa de vídeo, que no CI é emulada.
import { test as base, expect } from '@playwright/test';

// O Cloudflare Web Analytics do index.html recusa (por CORS) os envios vindos do servidor local dos testes, e isso
// apareceria como erro no console. Nos testes, o script dele é trocado por um vazio.
const test = base.extend({
  context: async ({ context }, use) => {
    await context.route('https://static.cloudflareinsights.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
    await use(context);
  },
});

// erros de script e mensagens de erro no console reprovam o teste
function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return errors;
}

async function runSim(page, query) {
  await page.goto('/?debug&' + query);
  await page.waitForFunction(() => window.__simDone || window.loadErrorShown, null, { timeout: 200_000 });
  return page.evaluate(() => {
    const z = window.__brainZoom;
    return {
      loadError: window.loadErrorShown ? document.getElementById('loadText').textContent : null,
      L: z.view.L,
      tissue: z.micro.profileKey,
      dive: z.micro.diveIndex,
      tourButton: document.getElementById('tourBtn').textContent,
      log: (document.getElementById('simlog')?.textContent ?? '').split('\n').filter((l) => !l.startsWith('  [')).join('\n'),
    };
  });
}

test('carrega o cérebro com todas as malhas', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => window.appReady || window.loadErrorShown, null, { timeout: 120_000 });
  const r = await page.evaluate(() => {
    const ms = window.__brainZoom?.brain.meshes ?? [];
    let vertices = 0, triangles = 0;
    for (const m of ms) { vertices += m.geometry.attributes.position.count; triangles += m.geometry.index.count / 3; }
    return { loadError: window.loadErrorShown ? document.getElementById('loadText').textContent : null, meshes: ms.length, vertices, triangles };
  });
  expect(r.loadError).toBeNull();
  // números do README: 125 malhas, ~535 mil vértices, ~949 mil triângulos (100 malhas do cérebro e 25 núcleos dos atlas)
  expect(r).toEqual({ loadError: null, meshes: 125, vertices: 535253, triangles: 948632 });
  expect(errors).toEqual([]);
});

test('sem o arquivo dos núcleos do tronco encefálico, o resto abre e funciona', async ({ page }) => {
  await page.route('**/data/nuclei.mesh.gz', (r) => r.fulfill({ status: 404, body: '' }));
  const r = await runSim(page, 'sim=level&to=3&secs=20&from=sub.Brain-Stem');
  expect(r.loadError).toBeNull();
  expect(await page.evaluate(() => window.__brainZoom.brain.meshes.length)).toBe(100);
  expect(r.tissue, r.log).toBe('brainstem');
});

test('viagem guiada vai do cérebro inteiro até a sinapse', async ({ page }) => {
  const errors = watchErrors(page);
  const r = await runSim(page, 'sim=tour&secs=60');
  expect(r.loadError).toBeNull();
  expect(r.tissue, r.log).toBe('motor');                  // o tecido do giro pré-central (córtex motor)
  expect(r.dive, r.log).toBeGreaterThanOrEqual(0);        // mergulhou num espinho dendrítico
  expect(r.L, r.log).toBeLessThan(-5.45);                 // nível "Sinapse"
  expect(r.tourButton, r.log).toBe('▶ Viagem guiada');    // a viagem terminou e o botão voltou
  expect(errors).toEqual([]);
});

test('botão de nível "Sinapse" chega à sinapse', async ({ page }) => {
  const errors = watchErrors(page);
  const r = await runSim(page, 'sim=level&to=6&secs=30');
  expect(r.loadError).toBeNull();
  expect(r.tissue, r.log).toBe('motor');
  expect(r.dive, r.log).toBeGreaterThanOrEqual(0);
  expect(r.L, r.log).toBeLessThan(-5.45);
  expect(errors).toEqual([]);
});

test('busca acha a estrutura sem acentos nem hífen', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  await page.fill('#search', 'pos central');
  await page.press('#search', 'Enter');
  // giro pós-central (de um dos hemisférios), selecionado e no painel
  await page.waitForFunction(() => /postcentral$/.test(window.__brainZoom.brain.selected?.name ?? ''), null, { timeout: 30_000 });
  await expect(page.locator('#panelBody h2')).toContainText('pós-central', { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('busca prefere o nome que começa com o texto e mostra os outros achados', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  // [texto, malha, outros achados no painel]
  for (const [q, name, also] of [['ventriculo lateral', /^sub\.\w+-Lateral-Ventricle$/, 0], ['cingulo anterior', /anteriorcingulate$/, 1], ['giro frontal medio', /middlefrontal$/, 1]]) {
    await page.fill('#search', q);
    await page.press('#search', 'Enter');
    await expect.poll(() => page.evaluate(() => window.__brainZoom.brain.selected?.name ?? ''), { timeout: 30_000 }).toMatch(name);
    if (also) await expect(page.locator('#panelBody .also .btn').first()).toBeVisible({ timeout: 30_000 });
  }
  expect(errors).toEqual([]);
});

test('corte: espessura real do córtex, sem faixas fora do cérebro e sem contornos abertos', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 480, height: 360 });       // o que se confere é a fatia, não o desenho
  await page.goto('/?debug');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  const r = await page.evaluate(async () => {
    const { section, brain } = window.__brainZoom, axis = document.getElementById('clipAxis'), pos = document.getElementById('clipPos'), out = [];
    pos.disabled = false;
    let last = null;
    for (const [ax, t] of [['axi', -0.3], ['axi', 0.2], ['cor', -0.3], ['cor', 0.05], ['cor', 0.4], ['sag', 0.12], ['sag', 0.4]]) {
      axis.value = ax; pos.value = t;
      axis.dispatchEvent(new Event('change')); pos.dispatchEvent(new Event('input'));
      for (let k = 0; k < 1500 && (section.busy || !section.js || section.js === last); k++) await new Promise((res) => setTimeout(res, 20));
      const J = section.js, S = J.segs, by = new Map();
      last = J;
      for (let i = 0; i < S.length; i += 5) {                    // contornos de cada malha subcortical
        const m = S[i + 4];
        if (section.kindOf(m) === 1) (by.get(m) ?? by.set(m, []).get(m)).push(S[i], S[i + 1], S[i + 2], S[i + 3]);
      }
      let wrong = 0;                                             // células pintadas como de uma malha, mas fora do contorno dela
      for (let k = 0; k < J.N * J.N; k++) {
        const c = J.cellStart[k * 4 + 3];
        if (c < 0) continue;
        const x = -J.R + (k % J.N + 0.5) * J.cs, y = -J.R + (Math.floor(k / J.N) + 0.5) * J.cs, L = by.get(c % 1000) ?? [];
        let inside = false;
        for (let i = 0; i < L.length; i += 4) if ((L[i + 1] > y) !== (L[i + 3] > y) && x < L[i] + (y - L[i + 1]) / (L[i + 3] - L[i + 1]) * (L[i + 2] - L[i])) inside = !inside;
        if (!inside) wrong++;
      }
      // pontas soltas dos contornos do córtex: só na parede medial, que as malhas não têm. Em qualquer
      // outro lugar seriam rachaduras das malhas, que deixam a cor vazar. (mm: x direita, y frente, z cima)
      const A = section.applied, cracks = [];
      J.ends.forEach((e, s) => {
        for (const end of [1, 2]) if (e & end) {
          const o = s * 5 + (end === 1 ? 0 : 2), p = A.point.clone().addScaledVector(A.e1, S[o]).addScaledVector(A.e2, S[o + 1]);
          const [x, y, z] = brain.ras.worldToLocal(p).toArray();
          if (Math.abs(x) > 30 || y < -45 || y > 20 || z < -42 || z > 18) cracks.push([x, y, z].map(Math.round).join(' '));
        }
      });
      out.push({ cut: ax + t, white: J.white, wrong, cracks });
    }
    return out;
  });
  expect(r.length).toBe(7);
  expect(r.filter((c) => !c.white || c.wrong || c.cracks.length)).toEqual([]);
  // a espessura no alto de cada giro, perto da medida em 3D entre as duas superfícies (mm)
  const real = { 'lh.superiorparietal': 3.3, 'lh.isthmuscingulate': 3.6, 'lh.pericalcarine': 1.4, 'lh.precentral': 3.8, 'lh.postcentral': 2.4, 'rh.parahippocampal': 4.1 };
  const mm = await page.evaluate(async (names) => {
    const { section, brain } = window.__brainZoom, out = {};
    for (const name of names) {
      const mesh = brain.meshes.find((m) => m.name === 'ctx.' + name), e = brain.entryOf(mesh), n = e.n.clone().normalize();
      const m = n.clone().set(0, 1, 0).cross(n).normalize(), last = section.js;        // corte em ângulo reto com a superfície
      section.update({ point: e.point.clone().addScaledVector(n, -1.2), m, e2: n, R: 15, visible: brain.meshes.map(() => true) });
      for (let k = 0; k < 1500 && (section.busy || section.js === last); k++) await new Promise((res) => setTimeout(res, 20));
      out[name] = section.classify(e.point.clone().addScaledVector(n, -0.5), brain.meshes.indexOf(mesh)).thickness()?.real ?? 0;
    }
    return out;
  }, Object.keys(real));
  for (const k in real) expect(Math.abs(mm[k] - real[k]), `${k}: ${mm[k]} mm`).toBeLessThan(0.6);
  expect(errors).toEqual([]);
});

test('tipo de córtex: área 4 só na parede do sulco central, 3b só no pós-central, entorrinal e V1 inteiros', async ({ page }) => {
  await page.goto('/?debug');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  const r = await page.evaluate(async () => {
    const { CORTEX_KEYS } = await import('/src/tissue.js'), out = {};
    for (const m of window.__brainZoom.brain.meshes) {
      const t = m.userData.tissue;
      if (!t) continue;
      const n = {};
      for (const k of t) n[CORTEX_KEYS[k]] = (n[CORTEX_KEYS[k]] ?? 0) + 1 / t.length;
      out[m.name] = n;
    }
    return out;
  });
  expect(Object.keys(r).length).toBe(68);
  for (const h of ['ctx.lh.', 'ctx.rh.']) {
    const kinds = (k) => Object.keys(r[h + k]).sort();
    expect(kinds('precentral')).toEqual(['motor', 'premotor']);
    expect(r[h + 'precentral'].motor).toBeGreaterThan(0.2);
    expect(r[h + 'precentral'].motor).toBeLessThan(0.7);
    expect(kinds('postcentral')).toEqual(['association', 'sensory']);
    expect(kinds('paracentral')).toEqual(['motor', 'sensory']);
    expect(kinds('entorhinal')).toEqual(['entorhinal']);
    expect(kinds('pericalcarine')).toEqual(['v1']);
    expect(kinds('insula')).toEqual(['association', 'limbic']);
  }
  // células de Betz (o tecido "motor") só no pré-central e no lóbulo paracentral
  expect(Object.keys(r).filter((k) => r[k].motor).map((k) => k.slice(7)).sort()).toEqual(['paracentral', 'paracentral', 'precentral', 'precentral']);
});

test('link antigo, sem versão nem espessura, chega ao tecido do mesmo lugar', async ({ page }) => {
  const errors = watchErrors(page);
  await runSim(page, 'sim=level&to=4&secs=30');
  const hash = await page.evaluate(() => new URL(window.__brainZoom.viewLink()).hash);
  expect(hash).toMatch(/[#&]v=\d/);
  const old = '#' + hash.slice(1).split('&').filter((p) => !/^(v|e)=/.test(p)).join('&');
  const r = await runSim(page, 'sim=idle&secs=20' + old);
  expect(r.loadError).toBeNull();
  expect(r.tissue, r.log).toBe('motor');
  expect(r.L, r.log).toBeLessThan(-2.79);
  expect(errors).toEqual([]);
});

test('link da vista reabre a mesma sinapse', async ({ page }) => {
  const errors = watchErrors(page);
  await runSim(page, 'sim=level&to=6&secs=30');
  const before = await page.evaluate(() => {
    const z = window.__brainZoom;
    return { hash: new URL(z.viewLink()).hash, L: z.view.L, T: z.view.T.toArray(), tissue: z.micro.profileKey, dive: z.micro.diveIndex };
  });
  expect(before.dive).toBeGreaterThanOrEqual(0);
  // página nova só com o link (o tempo passa no modo de simulação, sem gestos)
  await page.goto('/?debug&sim=idle&secs=20' + before.hash);
  await page.waitForFunction(() => window.__simDone, null, { timeout: 200_000 });
  const after = await page.evaluate(() => {
    const z = window.__brainZoom;
    return { L: z.view.L, T: z.view.T.toArray(), tissue: z.micro.profileKey, dive: z.micro.diveIndex };
  });
  expect(after.tissue).toBe(before.tissue);
  expect(after.dive).toBe(before.dive);                  // o mesmo espinho dendrítico
  expect(Math.abs(after.L - before.L)).toBeLessThan(0.01);
  const dT = Math.hypot(...after.T.map((v, i) => v - before.T[i]));
  expect(dT).toBeLessThan(1e-4);                         // mm: o link guarda 4 casas (0,1 µm)
  expect(errors).toEqual([]);
});

test('no celular nada se sobrepõe e os menus abrem', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  const overlaps = () => page.evaluate(() => {
    const vis = (el) => el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
    const boxes = {
      topo: [...document.querySelectorAll('#top > *:not(#more)')].filter(vis),
      niveis: [document.getElementById('levels')], controles: [document.getElementById('brainCtl')],
      painel: [document.getElementById('panel')], regua: [document.getElementById('hud')],
    };
    const r = {};
    for (const [k, els] of Object.entries(boxes)) {
      const rs = els.filter(vis).map((e) => e.getBoundingClientRect());
      if (rs.length) r[k] = { l: Math.min(...rs.map((x) => x.left)), t: Math.min(...rs.map((x) => x.top)), r: Math.max(...rs.map((x) => x.right)), b: Math.max(...rs.map((x) => x.bottom)) };
    }
    const out = [], ks = Object.keys(r);
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
      const a = r[ks[i]], b = r[ks[j]];
      if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) out.push(ks[i] + ' × ' + ks[j]);
    }
    for (const k of ks) if (r[k].r > innerWidth + 1 || r[k].b > innerHeight + 1 || r[k].l < -1) out.push(k + ' fora da tela');
    return out;
  });
  expect(await overlaps()).toEqual([]);
  await expect(page.locator('.lvl:visible')).toHaveCount(1);    // só o nível atual
  await page.locator('.lvl.on').click();
  await expect(page.locator('.lvl:visible')).toHaveCount(7);    // a lista abriu
  await page.keyboard.press('Escape');
  await expect(page.locator('.lvl:visible')).toHaveCount(1);
  await page.click('#moreBtn');
  await expect(page.locator('#linkBtn')).toBeVisible();
  await page.click('#panelToggle');                              // painel aberto por inteiro
  expect(await overlaps()).toEqual([]);
  expect(errors).toEqual([]);
});

test('seleção rápida acha o mesmo que a do three.js', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  const r = await page.evaluate(async () => {
    const { brain } = window.__brainZoom, T = await import('three'), rc = new T.Raycaster();
    let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = (fn) => {
      const ms = brain.pickables(), saved = ms.map((m) => m.raycast);
      if (fn) ms.forEach((m) => { m.raycast = fn; });
      const h = brain.pick(rc);
      ms.forEach((m, i) => { m.raycast = saved[i]; });
      return h;
    };
    let rays = 0, hits = 0, different = 0;
    for (let k = 0; k < 120; k++) {
      rc.setFromCamera(new T.Vector2(rnd() * 0.8 - 0.4, rnd() * 0.8 - 0.4), brain.camera);
      const a = pick(null), b = pick(T.Mesh.prototype.raycast);
      rays++;
      if (b) hits++;
      if (!!a !== !!b || (a && (a.object !== b.object || a.point.distanceTo(b.point) > 1e-6))) different++;
    }
    return { rays, hits, different };
  });
  expect(r.hits).toBeGreaterThan(30);
  expect(r.different).toBe(0);
});

test('dois dedos aproximam e arrastam a vista', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  const r = await page.evaluate(async () => {
    const z = window.__brainZoom, c = document.getElementById('view');
    c.setPointerCapture = () => {};   // ponteiros sintéticos não podem ser capturados
    const ev = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, button: 0, bubbles: true }));
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const cx = innerWidth / 2 - 150, cy = innerHeight / 2;
    const L0 = z.view.L;
    ev('pointerdown', 1, cx - 40, cy); ev('pointerdown', 2, cx + 40, cy);
    for (let k = 1; k <= 20; k++) { ev('pointermove', 1, cx - 40 - k * 4, cy); ev('pointermove', 2, cx + 40 + k * 4, cy); await wait(16); }
    ev('pointerup', 1, cx - 120, cy); ev('pointerup', 2, cx + 120, cy);
    // o zoom desliza até parar; com poucos quadros por segundo (WebGL por software) isso leva mais
    // tempo: espera três quadros seguidos sem mudança, em vez de um tempo fixo
    for (let still = 0, last = z.view.L, t0 = performance.now(); still < 3 && performance.now() - t0 < 30_000;) {
      await new Promise((res) => requestAnimationFrame(res));
      still = Math.abs(z.view.L - last) < 1e-5 ? still + 1 : 0; last = z.view.L;
    }
    const L1 = z.view.L, T0 = z.view.T.clone(), yaw0 = z.view.yaw;
    ev('pointerdown', 3, cx - 40, cy); ev('pointerdown', 4, cx + 40, cy);
    for (let k = 1; k <= 15; k++) { ev('pointermove', 3, cx - 40 + k * 6, cy); ev('pointermove', 4, cx + 40 + k * 6, cy); await wait(16); }
    ev('pointerup', 3, cx + 50, cy); ev('pointerup', 4, cx + 130, cy);
    await wait(300);
    const mmPerPx = Math.pow(10, z.view.L) * 1000 / innerHeight;
    return { zoomIn: L0 - L1, moved: z.view.T.distanceTo(T0), expected: 90 * mmPerPx, rotated: z.view.yaw !== yaw0 };
  });
  expect(r.zoomIn).toBeGreaterThan(0.3);                         // afastar os dedos aproxima
  expect(Math.abs(r.moved - r.expected) / r.expected).toBeLessThan(0.05);   // o conteúdo segue os dedos
  expect(r.rotated).toBe(false);
});

// "Mergulhar nesta região" tem de chegar ao tecido da estrutura pedida, em todas as que têm tecido
for (const part of [0, 1, 2, 3]) {
  test(`mergulhar numa estrutura chega ao tecido dela (parte ${part + 1} de 4)`, async ({ page }) => {
    const errors = watchErrors(page);
    const r = await runSim(page, `sim=dives&part=${part}/4`);
    expect(r.loadError).toBeNull();
    const dives = await page.evaluate(() => window.__dives);
    expect(dives.length).toBe(part === 3 ? 29 : 30);              // 125 malhas menos os 6 ventrículos
    expect(dives.filter((d) => d.reached !== d.asked || !d.tissue || d.L > -2.79)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('ventrículo não tem tecido nem botão de mergulho', async ({ page }) => {
  await page.goto('/?debug');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  const pick = (title) => page.evaluate((t) => {
    const e = document.getElementById('search');
    e.value = [...document.querySelectorAll('datalist option')].map((o) => o.value).find((v) => v.startsWith(t));
    e.dispatchEvent(new Event('change'));
  }, title);
  await pick('Ventrículo lateral');
  await expect(page.locator('#panelBody')).toContainText('líquido cefalorraquidiano');
  await expect(page.locator('#diveBtn')).toHaveCount(0);
  await expect(page.locator('#panelBody')).not.toContainText('mielinizados');
  await pick('Hipocampo');
  await expect(page.locator('#diveBtn')).toHaveCount(1);
  // "ventral" não é "ventrículo": o diencéfalo ventral e a área tegmental ventral são tecido
  const vent = await page.evaluate(() => window.__brainZoom.brain.meshes.filter((m) => m.userData.info.isVentricle).map((m) => m.name.replace(/^sub\./, '')).sort());
  expect(vent).toEqual(['3rd-Ventricle', '4th-Ventricle', 'Left-Inf-Lat-Vent', 'Left-Lateral-Ventricle', 'Right-Inf-Lat-Vent', 'Right-Lateral-Ventricle']);
});

test('núcleos do tronco encefálico: aparecem ao escolher, dizem de onde vêm e são cortados pelo que são', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?debug');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  const nuclei = () => page.evaluate(() => window.__brainZoom.brain.meshes.filter((m) => m.userData.info.nested).map((m) => m.visible));
  expect((await nuclei()).filter(Boolean)).toEqual([]);           // com o cérebro inteiro à vista, ficam escondidos
  await page.fill('#search', 'tronco encefalico');
  await page.press('#search', 'Enter');
  await expect(page.locator('#panelBody .also .btn', { hasText: 'Núcleo rubro' })).toHaveCount(1);
  await page.locator('#panelBody .also .btn', { hasText: 'Locus cerúleo' }).click();
  await expect(page.locator('#panelBody h2')).toHaveText('Locus cerúleo');
  await expect(page.locator('#panelBody')).toContainText('Edlow et al. 2023');
  await expect(page.locator('#panelBody')).toContainText('A posição é aproximada');
  expect(await nuclei()).toEqual(Array(25).fill(true));
  // cada núcleo fica dentro do tronco ou do diencéfalo ventral, e o corte pelo meio dele acha o próprio núcleo
  const r = await page.evaluate(async () => {
    const { brain, section } = window.__brainZoom, T = await import('three'), out = [];
    const all = brain.meshes.map(() => true);
    const host = brain.meshes.filter((m) => /Brain-Stem|VentralDC/.test(m.name)).map((m) => new T.Box3().setFromObject(m).expandByScalar(3));
    for (const m of brain.meshes.filter((x) => x.userData.info.nested)) {
      const box = new T.Box3().setFromObject(m);
      const e = brain.entryOf(m), n = e.n.clone().normalize();
      const side = new T.Vector3().crossVectors(n, Math.abs(n.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)).normalize();
      const p = e.point.clone().addScaledVector(n, -0.25), old = section.js;
      section.update({ point: p, m: side, e2: n, R: 4, visible: all });
      for (let k = 0; k < 4000 && (section.js === old || section.busy); k++) await new Promise((ok) => setTimeout(ok, 5));
      out.push({ name: m.name, inside: host.some((h) => h.containsBox(box)), cut: brain.meshes[section.classify(p)?.sub]?.name ?? null });
    }
    return out;
  });
  expect(r.filter((x) => !x.inside)).toEqual([]);
  expect(r.filter((x) => x.cut !== x.name)).toEqual([]);
  expect(errors).toEqual([]);
});

// no tálamo, no globo pálido e na substância negra, a cena da sinapse não é a do espinho do córtex
for (const [from, kind, tissue, words] of [
  ['sub.Left-Pallidum', 'gaba', 'pallidum', ['GABA', 'Cl⁻', 'gefirina']],
  ['sub.Right-Thalamus-Proper', 'sensory', 'thalamus', ['AMPA', 'tríade', 'EAAT']],
  ['sub.Left-Substantia-nigra-reticulata', 'gaba', 'nigrar', ['GABA', 'Cl⁻', 'gefirina']],
]) {
  test(`cena própria de sinapse: ${from.replace(/^sub\.\w+-/, '')}`, async ({ page }) => {
    const errors = watchErrors(page);
    const r = await runSim(page, `sim=level&to=6&secs=30&from=${from}`);
    expect(r.loadError).toBeNull();
    expect(r.tissue, r.log).toBe(tissue);
    expect(r.L, r.log).toBeLessThan(-5.75);
    const s = await page.evaluate(() => {
      const { syn, synScenes, micro } = window.__brainZoom, count = {}, seen = new Set();
      for (const x of syn.receptors) count[x.kind] = (count[x.kind] ?? 0) + 1;
      // um ciclo inteiro: todos os passos passam e os receptores abrem
      syn.auto = false; syn.tau = -1;
      let open = 0;
      do { syn.fire(); } while (!syn.nFuse);                    // sem vesícula liberada (acontece), o ciclo para antes
      for (let k = 0; k < 6000 && syn.tau >= 0; k++) { syn.update(1 / 30, k / 30); if (syn.tau >= 0) seen.add(syn.steps.filter((q) => q.t <= syn.tau).length); open = Math.max(open, syn.receptors.filter((x) => x.open > 0.5).length); }
      return { kind: Object.keys(synScenes).find((k) => synScenes[k] === syn), count, seen: seen.size, steps: syn.steps.length, text: syn.steps.map((q) => q.title + ' ' + q.text).join(' '), open, shaft: !!micro.diveSp, panel: document.getElementById('panelBody').textContent };
    });
    expect(s.kind).toBe(kind);
    expect(s.seen).toBeGreaterThanOrEqual(s.steps);
    expect(s.open).toBeGreaterThan(5);
    expect(s.shaft).toBe(true);                                 // o contato é no tronco do dendrito, não num espinho
    for (const w of words) expect(s.text).toContain(w);
    if (kind === 'gaba') expect(s.count.GABA).toBeGreaterThan(100); else expect(s.count.AMPA).toBeGreaterThan(s.count.NMDA);
    expect(s.text).not.toMatch(/espinho/);
    expect(s.panel).toContain('Não há aqui a curva do potencial no soma');
    // o link desta vista reabre a mesma cena
    const hash = await page.evaluate(() => new URL(window.__brainZoom.viewLink()).hash);
    const again = await runSim(page, 'sim=idle&secs=20' + hash);
    expect(again.tissue, again.log).toBe(tissue);
    expect(again.dive).toBe(r.dive);
    expect(await page.evaluate(() => { const { syn, synScenes } = window.__brainZoom; return Object.keys(synScenes).find((k) => synScenes[k] === syn); })).toBe(kind);
    expect(errors).toEqual([]);
  });
}

test('blocos de tecido: espinho do mergulho na escala da sinapse e camadas do hipocampo', async ({ page }) => {
  await page.goto('/?debug');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  const r = await page.evaluate(async () => {
    const { micro } = window.__brainZoom, { PROFILES } = await import('/src/micro.js'), { SHAFT_SYN, SYNAPSE_OF } = await import('/src/spines.js');
    const spines = [];
    for (const key of Object.keys(PROFILES).filter((k) => PROFILES[k].focal)) {
      micro.build(key);
      const f = micro.focal;
      if (!f?.spines.length) continue;
      const up = PROFILES[key].flip ? -1 : 1, goal = f.somaPos.clone();
      goal.y += up * (f.type === 'purkinje' ? 120 : 90);
      const s = f.spines[micro.nearestSpine(goal)], b = f.dend[s.bi];
      const radius = b.radii[s.si] + (b.radii[s.si + 1] - b.radii[s.si]) * s.t;
      // raio do dendrito da cena da sinapse: 0,505 µm; nas cenas sem espinho, o de cada uma (e o tamanho do espinho não conta)
      const own = SHAFT_SYN[SYNAPSE_OF[key]];
      spines.push({ key, ratio: radius / (own ? own.R / 1000 : 0.505 * s.scale), scale: own ? 1 : s.scale });
    }
    // as moléculas não mudam de tamanho: o espinho em que a vista mergulha fica com a escala 1
    micro.build('association');
    const i = micro.nearestSpine(micro.focal.somaPos);
    micro.setDiveSpine(i);
    // no cerebelo, a sinapse não tem receptores NMDA
    const { syn } = window.__brainZoom, steps = {};
    for (const t of ['cerebellum', 'cortex']) { syn.setTissue(t); steps[t] = syn.steps.map((s) => s.title).join('; '); }
    return { spines, dive: micro.focal.spines[i].scale, steps, betz: PROFILES.motor.layers.filter((l) => l.cells.some(([c]) => c === 'betz')).map((l) => l.id), hippocampus: PROFILES.hippocampus.layers.map((l) => [l.id, l.t]) };
  });
  expect(r.dive).toBe(1);
  expect(r.steps.cortex).toContain('NMDA');
  expect(r.steps.cerebellum).not.toContain('NMDA');
  expect(r.steps.cerebellum).toContain('mGluR1');
  expect(r.betz).toEqual(['Vb']);
  expect(r.spines.length).toBeGreaterThanOrEqual(15);
  expect(r.spines.filter((s) => Math.abs(s.ratio - 1) > 0.15 || Math.abs(s.scale - 1) > 0.15)).toEqual([]);
  // CA1 humano, da superfície do ventrículo para dentro (Montero-Crespo et al. 2020)
  expect(r.hippocampus).toEqual([['ALV', 340], ['SO', 60], ['SP', 1130], ['SR', 550], ['SLM', 620]]);
});

// no corte do estriado, entre os neurônios médios (~15 µm), aparecem os interneurônios colinérgicos gigantes (~30 µm)
test('corte do estriado: interneurônios colinérgicos gigantes entre os neurônios médios', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 640, height: 480 });       // ~5,9 µm por pixel
  const r = await runSim(page, 'sim=idle&secs=8#T=-31.9237,-7.7108,-13.5711&L=-2.55&o=-1.4577,0.1146&v=3&n=-0.71704,0.56864,-0.40312&sel=sub.Left-Putamen&op=0.12');
  expect(r.loadError).toBeNull();
  expect(await page.evaluate(() => { const { section, view } = window.__brainZoom; return section.classify(view.T)?.subKey; })).toBe('striatum');
  await page.addStyleTag({ content: 'body > *:not(canvas) { opacity: 0 !important; }' });
  // manchas escuras com um quadrado de 3 × 3 pixels dentro: só os corpos grandes. Sem eles, eram 4
  const large = async () => page.evaluate(async (png) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const W = img.width, H = img.height, g = new OffscreenCanvas(W, H).getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H).data, side = new Uint16Array(W * H), found = [];
    for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
      const k = y * W + x;
      if (d[k * 4] >= 135 || d[k * 4 + 1] >= 90) continue;
      side[k] = 1 + Math.min(side[k - 1], side[k - W], side[k - W - 1]);
      if (side[k] === 3 && !found.some(([a, b]) => Math.abs(a - x) < 6 && Math.abs(b - y) < 6)) found.push([x, y]);
    }
    return found.length;
  }, (await page.screenshot({ timeout: 60_000 })).toString('base64'));
  await expect.poll(large, { timeout: 120_000 }).toBeGreaterThan(40);
  expect(errors).toEqual([]);
});

test('com "reduzir movimento" a sinapse não dispara sozinha', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  expect(await page.evaluate(() => window.__brainZoom.syn.auto)).toBe(false);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // o evento change do matchMedia chega depois: espera por ele. No CI (WebGL por software) os
  // quadros logo depois de abrir são lentos: confere por tempo, não por quadro, e com folga
  await page.waitForFunction(() => window.__brainZoom.syn.auto === true, null, { timeout: 30_000, polling: 200 });
});

test('janela "Dados e fontes" prende o foco e o devolve', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.appReady, null, { timeout: 120_000 });
  await page.click('#srcBtn');
  await expect(page.locator('#sources .sclose')).toBeFocused();
  await page.keyboard.press('Shift+Tab');                        // do primeiro, volta ao último
  expect(await page.evaluate(() => document.querySelector('#sources .sbox').contains(document.activeElement))).toBe(true);
  for (let k = 0; k < 30; k++) await page.keyboard.press('Tab');   // e nunca sai da janela
  expect(await page.evaluate(() => document.querySelector('#sources .sbox').contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#sources')).toBeHidden();
  await expect(page.locator('#srcBtn')).toBeFocused();
});

// ------------------------------------------------------------------ em inglês (?lang=en)
// palavras que só existem em português; nomes próprios e latim passam
const PT = /[ãõç]|\b(não|uma?|dos|das?|para|pelos?|pelas?|com|células?|neurônios?|são|está|por|em|que|os|de)\b/i;
async function portugueseOnScreen(page) {
  const [texts, keys] = await page.evaluate(async () => {
    const { EN } = await import('/src/en.js');
    const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (n) => (n.parentElement.closest('script, style, #langBtn') ? 2 : 1));
    while (w.nextNode()) if (w.currentNode.nodeValue.trim()) out.push(w.currentNode.nodeValue.trim());
    for (const a of ['title', 'aria-label', 'placeholder']) for (const e of document.querySelectorAll(`body [${a}]:not(#langBtn)`)) out.push(e.getAttribute(a));
    for (const o of document.querySelectorAll('datalist option')) out.push(o.value);
    return [out, Object.keys(EN).filter((k) => EN[k] !== k)];
  });
  return texts.filter((t) => keys.includes(t) || PT.test(t.replace(/https?:\S+|iniciar\.\w+|Daniel Hardt Lima|De Groot|De Zeeuw|Da Costa|de Reus|de Flores|Testa-Silva/g, '')));   // names are not Portuguese
}

for (const [where, queries] of [
  ['em nenhum nível', ['sim=idle&secs=1', ...[2, 3, 4, 5, 6].map((i) => `sim=level&to=${i}&secs=30`)]],
  ['nas cenas próprias de sinapse', ['sub.Left-Pallidum', 'sub.Left-Thalamus-Proper'].map((m) => `sim=level&to=6&secs=30&from=${m}`)],
]) test(`em inglês não sobra texto em português, ${where}`, async ({ page }) => {
  const errors = watchErrors(page);
  for (const q of queries) {
    const r = await runSim(page, 'lang=en&' + q);
    expect(r.loadError, q).toBeNull();
    expect(await portugueseOnScreen(page), q).toEqual([]);
    expect(await page.evaluate(() => [...window.__untranslated]), q).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test('em inglês: todos os dados, a janela de fontes, a busca nos dois idiomas; trocar de idioma mantém a vista', async ({ page }) => {
  const errors = watchErrors(page);
  await runSim(page, 'lang=en&sim=idle&secs=1');
  // every text of the tables of data (regions, tissues, cell types, synapse steps)
  const left = await page.evaluate(async () => {
    const [r, m, s, sh] = await Promise.all(['regions', 'micro', 'synapse', 'synapse-shaft'].map((x) => import(`/src/${x}.js`)));
    const texts = [];
    for (const v of [...Object.values(r.CORTEX), ...Object.values(r.SUBCORTICAL)]) texts.push(v.pt, v.desc);
    for (const v of Object.values(r.LOBES)) texts.push(v.name);
    for (const v of Object.values(m.CELL_TYPES)) texts.push(v.pt, v.desc);
    for (const P of Object.values(m.PROFILES)) { texts.push(P.name, P.note); for (const l of P.layers) texts.push(l.name, l.desc); }
    for (const st of [...s.STEPS, ...s.STEPS_CEREBELLUM, ...sh.GABA_SHAFT.steps, ...sh.SENSORY_SHAFT.steps]) texts.push(st.title, st.text);
    return texts.filter((t) => /[ãõçê]|ção\b/.test(t));
  });
  expect(left).toEqual([]);
  expect(await page.evaluate(() => [...window.__untranslated])).toEqual([]);
  await page.locator('#srcBtn').click();
  await expect(page.locator('#sources h3').first()).toHaveText('Data sources');
  await page.keyboard.press('Escape');
  for (const [q, title] of [['hippocampus', 'Hippocampus'], ['giro pre central', 'Precentral gyrus (primary motor cortex, M1)']]) {
    await page.fill('#search', q);
    await page.press('#search', 'Enter');
    await expect(page.locator('#panelBody h2')).toHaveText(title, { timeout: 30_000 });
  }
  // the language button reloads the page on the same view (without the simulation in the address)
  const L0 = await page.evaluate(() => { history.replaceState(null, '', '/?debug&lang=en'); return window.__brainZoom.view.L; });
  await page.locator('#langBtn').click();
  await page.waitForURL(/lang=pt/);
  await page.waitForFunction((L) => window.appReady && Math.abs(window.__brainZoom.view.L - L) < 0.05, L0, { timeout: 120_000 });
  expect(await page.evaluate(() => document.documentElement.lang + ' ' + document.querySelector('#langBtn').textContent)).toBe('pt-BR English');
  expect(errors).toEqual([]);
});
