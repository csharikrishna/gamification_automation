# `games/` — Self-Contained Game Plugins

Each subfolder in `games/` is a self-contained game plugin discovered automatically by [core/engine/registry.js](../core/engine/registry.js) via its `manifest.js` and [GameAdapter](../core/contracts/game-adapter.js) contract.

After adding, removing, or changing `browserScripts` in any `manifest.js`, run:
```bash
npm run games:sync
```
This updates the generated `<!-- GAMES:BEGIN ... GAMES:END -->` block in `index.html`. Verify with `npm run games:sync -- --check`.

## Registered Games

| Folder | ID | Status | Notes |
|---|---|---|---|
| `multiplying-ball-race/` | `multi_race` | **Locked v1.0.0** | Flagship factory game. Protected by `LOCK.json` (`npm run lock:verify`). Do not modify unless intentionally bumping the lock. |
| `marble-lab/` | `marble_lab` | Beta (V3 + V4) | 8-mode deterministic physics Shorts lab ([README](marble-lab/README.md)) |
| `mob-multiplier-rush/` | `mob_multiplier_rush` | Active | Crowd-multiplier lane game (manual renders; historical references documented in [UPSTREAM_REFERENCES.md](../docs/architecture/UPSTREAM_REFERENCES.md)) |
| `mega-plinko/` | `mega_plinko` | Prototype | Plinko physics adapter |
| `neon-brick-breaker/` | `brick_breaker` | Prototype | Brick destruction swarm |
| `suika-game/` | `suika_game` | Adapted | Fruit merge physics game |
