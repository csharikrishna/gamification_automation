# `orchestrator/` — Multi-Game Production CLI & Proof Pipeline

Provides CLI commands (`npm run games:list`, `game:run`, `production:generate`, `production:proof`, `publishing:dry-run`, `report`) and the staged proof-of-work production pipeline.

## Files & Subfolders

| Path | Responsibility |
|---|---|
| `index.js` | CLI entry point routing `games:list`, `game:run`, `production:*`, `publishing:*`, and `report` |
| `pipeline.js` | Coordinates lifecycle transitions from scenario generation through scoring, rendering, and approval |
| `registry.js` | Thin re-export shim pointing to [core/engine/registry.js](../core/engine/registry.js) |
| `stages/scenario-generator.js` | Synthesizes candidate scenarios via the game registry |
| `stages/simulation-runner.js` | Runs headless `GameAdapter` simulations and collects events/metrics |
| `stages/candidate-scorer.js` | Verifies replay determinism and scores competitive tension/contrast |
| `stages/approval-authorizer.js` | Cryptographic HMAC-SHA256 approval gate before publishing (`PENDING_HUMAN_REVIEW` fail-closed default) |
