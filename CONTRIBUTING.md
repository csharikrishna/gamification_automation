# Contributing to Burstpoint

## Prerequisites
- **Node.js** `>= 22.16.0` (Node 22 LTS recommended)
- **FFmpeg & FFprobe** on `PATH` (for media rendering and `combined_av` validation)
- **Chrome / Chromium** (for headless Puppeteer canvas rendering)
- **Python 3** (for portable review archive creation/verification)

## Repository Standards
1. **Never break locked games**: `games/multiplying-ball-race/` is locked at `v1.0.0` via `LOCK.json`. Verify with `npm run lock:verify`.
2. **Sync studio scripts after manifest edits**: Whenever `browserScripts` in any `games/*/manifest.js` changes, run `npm run games:sync` and verify with `npm run games:sync -- --check`.
3. **Preserve determinism**: Never use `Math.random()` or wall-clock time (`Date.now()`) inside simulation paths; use `core/simulation/prng.js`.
4. **Keep core decoupled**: `core/` must not directly import game, CLI, or compatibility-layer files. Registered production policies are resolved through `core/engine/registry.js`.
5. **No tracked build/render artifacts**: Keep generated media, logs, and scratch files inside `output/`, `data/`, or `storage/` (git-ignored).
6. **Zero unnecessary dependencies**: Production runtime relies only on `puppeteer-core` and Node built-ins.

## Verification Checklist Before Opening a PR
```bash
npm ci
npm run check:repo          # structure checks, games sync, lock verification, component inventory
npm run test:core           # core, production, publishing, and HTTP tests
npm run audit:dependencies  # high-severity dependency gate
npm run test:games          # game registry & adapter suites
npm run test:marble-lab     # Marble Lab quality, physics, determinism, render & story suites
npm run test:subsystems     # audio, editorial, visual camera, analytics, narrative, e2e
```
For Marble Lab release changes, also run `npm run verify:marble-lab-release -- output/release-artifacts`.
