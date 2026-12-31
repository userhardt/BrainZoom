// Testes de navegador do Brain Zoom. Sobem um servidor estático na pasta do projeto e abrem o
// aplicativo num Chromium sem janela, com WebGL por software (SwiftShader), como no GitHub Actions.
// Rodar: cd tests && npm install && npx playwright install chromium && npx playwright test
import { defineConfig } from '@playwright/test';

const PORT = 8099;

export default defineConfig({
  testDir: '.',
  timeout: 240_000,
  workers: 1,                          // um navegador por vez: cada teste carrega 8 MB de malhas
  fullyParallel: true,                 // deixa o --shard do GitHub Actions dividir os testes deste único arquivo
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    browserName: 'chromium',
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: `node servidor.mjs ${PORT}`,               // servidor em Node (tests/servidor.mjs): não precisa de Python
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
