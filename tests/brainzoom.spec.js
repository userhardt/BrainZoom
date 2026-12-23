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
  // números do README: 100 malhas, ~506 mil vértices, ~890 mil triângulos
  expect(r).toEqual({ loadError: null, meshes: 100, vertices: 506143, triangles: 890432 });
  expect(errors).toEqual([]);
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
  return texts.filter((t) => keys.includes(t) || PT.test(t.replace(/https?:\S+|iniciar\.\w+|Daniel Hardt Lima|De Groot|De Zeeuw|Testa-Silva/g, '')));   // names are not Portuguese
}

test('em inglês não sobra texto em português, em nenhum nível', async ({ page }) => {
  const errors = watchErrors(page);
  for (const q of ['sim=idle&secs=1', ...[2, 3, 4, 5, 6].map((i) => `sim=level&to=${i}&secs=30`)]) {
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
    const [r, m, s] = await Promise.all(['regions', 'micro', 'synapse'].map((x) => import(`/src/${x}.js`)));
    const texts = [];
    for (const v of [...Object.values(r.CORTEX), ...Object.values(r.SUBCORTICAL)]) texts.push(v.pt, v.desc);
    for (const v of Object.values(r.LOBES)) texts.push(v.name);
    for (const v of Object.values(m.CELL_TYPES)) texts.push(v.pt, v.desc);
    for (const P of Object.values(m.PROFILES)) { texts.push(P.name, P.note); for (const l of P.layers) texts.push(l.name, l.desc); }
    for (const st of s.STEPS) texts.push(st.title, st.text);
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
