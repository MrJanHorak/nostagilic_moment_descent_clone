import { defineConfig } from '@playwright/test';

// Long real flights, apart from the quick checks so each job finishes well within its limit.
const CAMPAIGN = /experience\.spec\.js$/, COMBAT = /(game|deepworks|reactor|force-fields|anarchy)\.spec\.js$/;
const OWN_JOB = /development: (JSON mine loop|relay unlocks|Deep Relay lower loop|mobile fighter drill|Crossfire Relay|campaign (Signal Breach|Vector Foundry|Nightfall Reactor) route)/;

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  retries: 0,
  timeout: process.env.CI ? 120000 : 60000,
  expect: { timeout: 15000 },
  // Print the error when its test ends, even if a later test/job is cancelled.
  reporter: [['list', { printFailuresInline: true }], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/browser-results.json' }]],
  // CI runs these groups in separate jobs; local runs still cover every case.
  projects: [
    // Catch everything outside the longer flight/encounter groups, including future tests.
    { name: 'production', testIgnore: [CAMPAIGN, COMBAT], grepInvert: OWN_JOB },
    { name: 'campaign', testMatch: CAMPAIGN, grepInvert: OWN_JOB },
    { name: 'route-breach', grep: /development: campaign Signal Breach route/ },
    { name: 'route-foundry', grep: /development: campaign Vector Foundry route/ },
    { name: 'route-nightfall', grep: /development: campaign Nightfall Reactor route/ },
    { name: 'combat', testMatch: COMBAT, grepInvert: OWN_JOB },
    { name: 'prototypes', grep: /development: (JSON mine loop|relay unlocks)/ },
    { name: 'deep-relay', grep: /development: Deep Relay lower loop/ },
    { name: 'encounters', grep: /development: (mobile fighter drill|Crossfire Relay)/ },
  ],
  use: {
    // Functional software-rendered checks. Hardware profiling keeps its own
    // explicit 1280x720 reference resolution.
    browserName: 'chromium', viewport: { width: 960, height: 540 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
    // WebGL screencasting adds GPU readbacks during every polling operation.
    // Keep DOM/action traces and explicit checkpoint/failure screenshots.
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: true, sources: true }, screenshot: 'only-on-failure',
  },
  // The production fixture is built by scripts/browser-build.mjs (npm run test:browser).
  // Pages talk to a throwaway in-memory game server on this machine, never the official
  // one a local .env names, so featured missions, scores and accounts answer without
  // cross-origin or refused-connection errors in the console.
  webServer: [
    { command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5184 --strictPort',
      url: 'http://127.0.0.1:5184', reuseExistingServer: false },
    { command: 'node scripts/smoke-server.mjs', url: 'http://127.0.0.1:5183', reuseExistingServer: false, env: { VITE_GAME_SERVER: '' } },
    { command: 'node server/index.mjs', url: 'http://127.0.0.1:8787/featured', reuseExistingServer: false,
      env: { HOST: '127.0.0.1', PORT: '8787', DATA_DIR: '', VERIFY_RUNS: '0' } },
  ],
});
