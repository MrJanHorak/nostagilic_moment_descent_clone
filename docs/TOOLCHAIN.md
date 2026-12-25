# Runtime, dependencies and verification

Updated October 22, 2026. Versions below come from repository configuration; they are the project's pinned baseline, not a claim about the newest upstream releases.

- Node **24.22.0**: `.nvmrc` and Netlify configuration.
- npm **11.21.1**: `package.json` and Netlify configuration. CI explicitly installs the declared version; `packageManager` alone does not select a local installation.
- Declared compatibility: Node `^22.14.0 || ^24.0.0`, npm `>=11.2.0 <12`. Prefer the pinned baseline for reproducible checks.
- Three.js **0.176.0**, Vite **6.4.4**, Playwright Test **1.64.1**; TypeScript **7.0.2**, `@types/three` **0.176.0**, ESLint **10.12.0**, `@eslint/js` **10.0.1**, `globals` **17.13.0**. Only Three.js is a production dependency. Exact versions and the lockfile are authoritative.

## Local setup

Select the pinned Node version using your normal installer/version manager, then:

```sh
npm install --global npm@11.21.1
npm ci --no-audit
npm run verify
npm run audit:deps
npm run browser:install
npm run test:browser
```

`npm ci` replaces `node_modules` from the lockfile and fails on manifest/lock mismatch. Preserve optional platform dependencies: Rollup/esbuild require matching native binaries. `.npmrc` preserves exact saved versions and enforces engine constraints.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Game and `/editor.html` |
| `npm run smoke` | Development diagnostics on port 5183 |
| `npm run build` then `npm run preview -- --host 127.0.0.1` | Production preview |
| `npm run verify` | Scoped lint, strict JSDoc types, unit/simulation regressions and production build; stops on failure |
| `npm run audit:deps` | Audit locked production/development dependencies, failing at moderate severity or above |
| `npm run test:browser` | Production build plus all configured Playwright projects |
| `npm run profile:arena` | Repeated warmed arena hardware captures |
| `npm run profile:deepworks -- --renderer=hardware` | Deepworks idle, firing and encounter captures |

The October 22 salvage/weapon pass passed 83 runtime modules plus two lint tooling files, strict types, all 507 unit/simulation tests and the production build. `tsconfig.check.json` declares source coverage; lint uses that same JS list. These checks do not cover every source module. The existing large-chunk advisory remains. `npm run test:salvage` runs the focused salvage/weapon cases, also included in `npm test`.

## Browser checks and hardware profiling

`playwright.config.js` declares `production`, `campaign`, `route-breach`, `route-foundry`, `route-nightfall`, `combat`, `prototypes`, `deep-relay` and `encounters` projects; CI runs each in its own job and doubles the time limits (`timeLimit`), because hosted runners draw in software. The encounters group owns Crossfire Relay's two approaches and the mobile-fighter drill; `campaign` owns `experience.spec.js` except its three full mission flights, which have a `route-` project each; `combat` the arena, Deepworks, reactor, force-field and Anarchy files, and `production` everything else. Each case belongs to one project. Test discovery grows with files; old nine-case counts are historical. After building, a focused run can use `npx playwright test tests/browser/fighter-movement.spec.js --project=encounters`.

Playwright owns production preview on 5184 and the diagnostic server on 5183. Keep source/build stable during runs. Functional checks use Chromium/SwiftShader at 960×540; many flight/combat cases use a controlled application clock and ordinary keyboard input. These establish behavior, not hardware FPS. Specs import `test` from `tests/helpers/browser-test.mjs`, not from `@playwright/test`: it lets a page start a frame only after the last one is drawn and the page has rested for as long as that took. Without that, software-drawn frames queue up for seconds and every click, screenshot and page close waits for them. On Windows it is worse: Chromium's drawing process runs above normal priority and resets any core limit, so on GitHub's four cores it starves the page and the test runner. To reproduce that on a faster PC, pin every `chrome-headless-shell` process and the test runner to the same two cores. A test that holds the clock (`openClockedGame`, or `page.clock.install` followed by `drawOnDemand`) fills in the pixels of one frame in thirty and of every `page.screenshot`; all other frames still run their script, shaders and vertices. A test that flies must hold the clock: the game advances at most 0.1 s per frame, so on a slow machine a flight timed in real seconds runs out of time. A page with a held clock also ignores mouse movement while the pointer is captured, because headless Chromium on Linux sometimes reports the cursor jumping to the window's corner. `BROWSER_CPU_SLOWDOWN=4` exercises CPU throttling where the harness supports it.

Hardware profilers own port 5185, use real time at 1280×720 and verify the actual renderer. See [arena profiling](progress/M2_PERFORMANCE.md), [Deepworks combat performance](DEEPWORKS_COMBAT_PERFORMANCE.md) and [the latest fighter capture](FIGHTER_MOVEMENT.md#verification). Focused captures do not close broader M2 acceptance. See [the handoff](progress/NEXT_SESSION.md#verification-available) for dated browser/hardware evidence, including the completed Crossfire checks. In a restricted execution sandbox, local socket access can prevent Playwright from reaching its own servers; that October 22 startup problem was resolved using escalated execution, without changing game or server behavior.

## CI and hosting

`.github/workflows/verify.yml` runs on pushes, pull requests and manual dispatch, on Ubuntu and Windows. Each OS has a contracts/tests/build/audit job. Nine separate browser jobs per OS depend on verification; each clean-installs, builds, installs Chromium/platform dependencies and runs one Playwright project. Browser jobs have a 35-minute limit and a 30-minute suite deadline, retain reports for seven days, and use read-only repository permissions. The workflow does not deploy. Inspect group durations before adding more long scenarios.

The owner reported hosted CI passing October 18, superseding earlier pending-run statements. That confirmation does not establish a hosted pass for every later revision. Historical failure investigations remain in [CI reliability](progress/M2_CI_RELIABILITY.md), [controlled clock](progress/M2_CI_CONTROLLED_CLOCK.md) and [job isolation](progress/M2_CI_JOB_ISOLATION.md).

Netlify pins matching Node/npm versions for its build. Keep `.nvmrc`, package metadata and Netlify configuration consistent when changing the baseline. Hosted game contents must be checked separately from local source; this documentation update does not establish a deployment.

## Dependency evidence and update policy

The October 14 audit found six high-severity dependency packages. The patched October 15 lockfile audit reported zero known vulnerabilities, including development dependencies: [initial patch evidence](progress/toolchain-audit.json), [later contract audit](progress/contracts-dependency-audit.json). These are dated snapshots. The October 22 review did not perform a fresh audit or clean install.

Upgrade one toolchain/rendering dependency family at a time; inspect the lockfile, clean-install, run verify/audit and production browser checks. Three.js changes also require visual and hardware checks. Check current official support/migration guidance before choosing an upgrade; the pinned Vite line is not a claim of current upstream support. Do not use unattended `npm audit fix --force` as an update policy.
