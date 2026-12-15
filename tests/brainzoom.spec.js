// Testes do aplicativo num navegador de verdade.
//
// A viagem guiada e os voos de nível usam o modo de simulação do próprio aplicativo
// (?debug&sim=…, em src/main.js): ele roda a lógica real de cada quadro a 60 passos por segundo,
// sem desenhar. O caminho inteiro (corte, bloco de tecido, mergulho no espinho, sinapse) é
// percorrido em segundos e não depende da velocidade da placa de vídeo, que no CI é emulada.
import { test, expect } from '@playwright/test';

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
