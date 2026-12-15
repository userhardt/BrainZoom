// Testes de navegador do BrainZoom. Sobem um servidor estático na pasta do projeto e abrem o
// aplicativo num Chromium sem janela, com WebGL por software (SwiftShader), como no GitHub Actions.
// Rodar: cd tests && npm install && npx playwright install chromium && npx playwright test
import { defineConfig } from '@playwright/test';

const PORT = 8099;
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

export default defineConfig({
  testDir: '.',
  timeout: 240_000,
  workers: 1,                          // um navegador por vez: cada teste carrega 8 MB de malhas
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    browserName: 'chromium',
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: `${PYTHON} -m http.server ${PORT} --bind 127.0.0.1 --directory ..`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
