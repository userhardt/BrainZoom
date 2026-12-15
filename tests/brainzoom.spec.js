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
