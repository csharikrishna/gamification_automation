# `games/marble-lab/` — The Marble Lab (V3 & V4)

8-mode deterministic physics Shorts engine supporting both V3 (`--arena-revision 3`) and V4 (`--arena-revision 4`, CLI default: reactive physical machines, mobile-first HUD, and competition telemetry).

## Folder Structure

```
games/marble-lab/
├── manifest.js                    # Plugin manifest (id: marble_lab, 8 modes, UMD load order)
├── game-adapter.js                # GameAdapter implementation bridging simulation & renderer
├── engine/
│   ├── reactive-tiles.js          # V4 finite-mass springs, turbine motors, clone presses, brittle tiles, layout builder
│   ├── collision-solver.js        # Extracted deterministic contact solver, loaded before simulation.js
│   ├── mechanics.js               # Mode definitions, DetMath, SpatialHashGrid, BallPool, arena/hazard/gate builders
│   └── simulation.js              # Fixed-substep deterministic physics, collision solver, win conditions, competitionTrace
├── rendering/
│   ├── materials.js               # Physically-inspired marble shaders, offscreen sprite cache, shield & ability cues
│   ├── machine-renderer.js        # V4 coiled spring mounts, turbine motors, latching presses, cracks, jaws & gear rotators
│   ├── arena-art.js               # Arena backdrop and course art, loaded before renderer.js
│   ├── obstacle-art.js            # Obstacle artwork, loaded before renderer.js
│   └── renderer.js                # Canonical 1080x1920 renderer composing camera, arena, machines, balls & FX
└── production/
    ├── machine-analysis.js        # Audits V4 competitionTrace invariants (energy/charge conservation, late closeness, stalls)
    ├── quality.js                 # Deterministic creative preflight (evaluateQuality)
    ├── candidate-selector.js      # Multi-seed simulation qualifier & ranker
    ├── story-analysis.js          # Score-trajectory story evidence in video time, used by quality.js
    └── render-evidence.js         # Cryptographic source/event/trace/browser-replay/media certification
```

## The 8 Game Modes
1. `multiplication_vs_speed` — Staggered clone presses vs powered turbine boosters (`most_laps`)
2. `giant_vs_swarm` — Destructible 12-block fortress (`barrier_damage`)
3. `gravity_vs_chaos` — Mirrored arenas comparing steady vs shifting gravity (`most_laps`)
4. `last_marble_standing` — Shrinking safe zone with moving paddles & recovery bumpers (`last_standing`)
5. `comeback_machine` — Locked underdog press bank that physically unlatches on a 35% lap deficit (`most_laps`)
6. `split_vs_shield` — Evolution Chamber: splitters vs shielded Aegis (`last_standing`)
7. `impossible_gate` — Precision Machine: 3 sequential narrowing jaws (`first_to_finish`)
8. `one_life_challenge` — Mechanical Gauntlet: 1-HP survival (`last_standing`)

## Key Commands
```bash
npm run test:marble-lab-v4
npm run test:marble-lab-v3
npm run test:marble-lab-quality
npm run qualify:marble-lab -- --mode impossible_gate --seed 7000 --count 15 --profile QUICK --arena-revision 4
node scripts/render-marble-lab.js --mode multiplication_vs_speed --seed 1027 --profile QUICK --fps 60 --arena-revision 4 --strict-quality
```

Detailed docs: [MARBLE_LAB_GUIDE.md](../../docs/evolution/MARBLE_LAB_GUIDE.md) and [MARBLE_LAB_V4_REACTIVE_MACHINES.md](../../docs/evolution/MARBLE_LAB_V4_REACTIVE_MACHINES.md).
