# Game plug-ins

Every game is a self-contained folder under `games/`. Generic infrastructure looks games up through `core/engine/registry.js`. Existing game-specific production policies may select a registered game by ID and use `GameRegistry.getProductionModule(id, name)` (Node only, restricted to one named file under `production/`). Shared modules do not directly import game directories. The legacy race creative policy and Marble Lab post-kit scoring remain intentionally game-specific; this is not a claim that their domain logic is generic.

## Adding a game

1. Create `games/<folder>/` with:
   - `game-adapter.js`: a class extending `GameAdapter` (`core/contracts/game-adapter.js`). It must implement `step(dt)` and `render(ctx, { theme })`. Every other contract method has a default. In the browser it must also be reachable as `window.<ExportName>`.
   - `manifest.js`: describes the game (copy an existing one).
2. Add a config in `configs/` with `"gameType": "<id>"`.
3. Run `npm run games:sync`. This regenerates the `GAMES` script block in `index.html`, which the studio and the headless renderer both load.
4. Run `npm run test:registry`. It checks discovery, the contract, aliases and the studio sync.

To remove a game, delete its folder and run `npm run games:sync`.

## Manifest fields

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Canonical game type, used as `gameType` in configs |
| `displayName` | yes | Human-readable name |
| `adapter` | yes | `{ file, export }`. Module file in the folder and the exported class name |
| `aliases` | no | Other names that resolve to `id` (old folder names, short names) |
| `category`, `status`, `order` | no | Listing metadata. `order` sorts the CLI list and studio tabs |
| `browserScripts` | no | Files to load in the browser, in order, relative to the folder. Default `['game-adapter.js']` |
| `defaultConfig` | no | Config used by the contract test |
| `studio.tabs` | no | Studio tabs: `{ key, label, order?, preset }` or `{ key, label, presetFactory }` |

## Contract

`init(config, seed)`, `reset()`, `step(dt)`, `observe()`, `getState()`, `getEvents()`, `getAudioEvents()`, `getResult()`, `getReplay()`, `isFinished()`, `render(ctx, { theme })`, `destroy()`.

Determinism rules:
- All simulation randomness comes from the seed.
- `render()` must not advance the simulation's RNG. Use a separate RNG for visual-only randomness such as screen shake. `test/mob_rush_vs.test.js` (Test 5) shows how to check that a rendered run and a headless run match.

## Splitting a large game

`games/mob-multiplier-rush/` shows the pattern. `game-adapter.js` holds the core class: state, lifecycle and render dispatch. Each mode and renderer is a prototype mix-in file that returns an object of methods:

```
game-adapter.js               core class + MobMultiplierRushGame.mixin()
vs-mode.js / classic-mode.js  per-mode init + update
effects.js                    particles, sparks, confetti, callouts
audio-profile.js              audio event emission
renderers/*.js                shared / vs / classic drawing
```

In Node, `game-adapter.js` requires and applies the mix-ins. In the browser they are listed after it in `browserScripts` and apply themselves.
