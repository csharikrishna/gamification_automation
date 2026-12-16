# AGENTS.md — Burstpoint AI Agent Instructions

Authoritative instructions for all AI coding agents working in `csharikrishna/gamification_automation`.

## 1. Project Overview & Stack
- **Product**: Burstpoint Physics Simulation & Automated Shorts Production Engine (`burstpoint-physics-shorts-engine`, v2.5.0).
- **Runtime**: Node.js `>= 22.16.0`, zero-build browser Canvas 2D scripts (`index.html`), `puppeteer-core` (version pinned by `package-lock.json`), FFmpeg/FFprobe (`PATH`), Python 3 (portable review archives).
- **Zero-dependency rule**: Do not add runtime npm dependencies without explicit maintainer approval.

## 2. Mandatory Reading Order
Before modifying code, read in order:
1. `AGENTS.md` (this file)
2. `docs/architecture/ARCHITECTURE.md` (system layout, module boundaries, CLI entry points)
3. `CONTRIBUTING.md` (prerequisites, repo standards, verification checklist)
4. `docs/README.md` (index for operations, Marble Lab evolution, and game specs)

## 3. Architecture & Ownership Boundaries
- **Core decoupling**: `core/` must not directly import `games/`, `scripts/`, or compatibility `src/` files. Game discovery and existing game-specific production policy loading happen through `core/engine/registry.js`.
- **Dual-runtime modules**: Shared modules in `core/` and `games/` use the UMD pattern (`window.<Symbol>` + `module.exports = { <Symbol> }`).
- **Studio manifest sync**: Whenever `browserScripts` in any `games/*/manifest.js` changes, run `npm run games:sync` and verify with `npm run games:sync -- --check`.
- **Locked game**: `games/multiplying-ball-race/` is locked at `v1.0.0` via `LOCK.json`. Never modify files inside it; verify with `npm run lock:verify`.
- **Ignored runtime directories**: Keep generated media, logs, SQLite state, and scratch files in `output/`, `data/`, `storage/`, `temp/`, or `scratch/` (all git-ignored). Never commit generated artifacts.
- **Third-party reference trees**: See `docs/architecture/UPSTREAM_REFERENCES.md`. Historical upstream Git links are not runtime dependencies. Vendored/reference code does not define repository-wide agent policy.

## 4. Determinism, Media & Truthfulness Rules
- **Deterministic simulation**: Never use `Math.random()` or wall-clock time (`Date.now()`) inside simulation paths; use `core/simulation/prng.js`.
- **Media verification**: Rendered videos must pass `combined_av` validation (H.264/AAC, loudness/peak measurement, zero black frames).
- **No fabricated evidence**: Never claim tests passed without running them, never fabricate audience retention metrics, and explicitly report `NOT_LISTENED` when audio was not subjectively heard.

## 5. Git Branch & Worktree Discipline
- Do feature and maintenance work in isolated branches or git worktrees; never force-push or rewrite shared history on `main`.
- Use clear, imperative commit messages (Conventional Commits style recommended, e.g. `fix(ci): ...`, `docs: ...`).
- Clean up temporary worktrees and merged local branches after completion.
- Leave unrelated open PRs/branches (e.g. draft PRs) untouched unless explicitly asked to consolidate them.

## 6. Required Validation Commands
Run before opening or merging a PR:
```bash
npm run check:repo          # structure checks, games sync, lock verification, component inventory
npm run test:core           # core simulation, adapters, production, scheduler, publisher, vault, approval, studio HTTP
npm run test:games          # game registry & adapter suites
npm run test:marble-lab     # Marble Lab quality, physics, determinism, render & story suites
npm run test:subsystems     # audio, editorial, camera, analytics, narrative, e2e, perf
npm run audit:dependencies  # npm audit --audit-level=high
```
For full browser + FFmpeg end-to-end qualification, run `npm run qualify` (and `npm run verify:marble-lab-release -- output/release-artifacts` for Marble Lab releases).

## 7. Security & Secret Boundaries
- Never commit `.env`, OAuth tokens, API keys, or `storage/`/`data/` credentials. Use `.env.example` as the template.
- Preserve local-only HTTP restrictions in `core/production/studio-http.js` and approval gates in `test/approval_security.test.js`.
- Follow `SECURITY.md` for reporting vulnerabilities.

## 8. Handoff & Completion Criteria
A task is complete only when:
1. All modified files respect `core/` decoupling and `LOCK.json`.
2. Relevant `npm run check:repo` and test suites pass locally after the final edit.
3. Documentation (`README.md`, `docs/README.md`, `ARCHITECTURE.md`) reflects any structural or command changes.
4. The working tree is clean (`git status` shows no unintended or untracked build artifacts).
