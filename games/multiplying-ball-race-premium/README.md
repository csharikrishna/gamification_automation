# Multiplying Ball Race: Premium

**Status: in development (v0.1.0).** Sample videos are under review; not yet used for batches.

The same race as the locked [Multiplying Ball Race v1.0.0](../multiplying-ball-race/README.md):
two teams, 8 gates each, marbles multiply or add at every gate, first through all 8 wins. This edition
looks, moves and sounds like a real object.

| | v1 (locked) | Premium |
|---|---|---|
| Physics | Point balls, random kicks on bounces, 2 substeps | Spinning spheres that roll by friction; materials (glass, steel, acrylic, wood); no random kicks; 6 substeps |
| Gates | Flat shelf, balls pushed to the centre | Spring-loaded kicker plates on a real funnel curve |
| Graphics | 2D canvas | WebGL (three.js): perspective camera, glossy marbles, chrome pins, acrylic plates, soft shadows, reflections, motion blur |
| Sound | Simple tones | Modelled impacts per material, stereo by position, musical gate chimes, music bed, room reverb |
| Render time | ~3 min / video | Longer (quality first) |

## How it's built

It **extends v1** and doesn't fork it. v1 is locked, so it can't change underneath this edition.

- **Taken unchanged from v1:** race rules (gates, HP, multiplication, finish, slow motion, lead changes), the broadcast HUD (header, team names, intro/end cards) and idea planning (concepts, themes, winner rotation).
- **New:** physics, renderer and audio.

| File | Does |
|---|---|
| `engine/premium-physics.js` | `PremiumSimulation extends` v1's `SimulationEngine`; overrides only the motion |
| `rendering/premium-renderer.js` | three.js scene, camera framing, motion blur; draws v1's HUD on top |
| `game-adapter.js` | v1's adapter with the premium simulation and renderer |
| `production/balancer.js`, `producer.js` | Copies of v1's, driving the premium physics (differences marked `premium`) |
| `vendor/three/` | three.js r147 (MIT), the last release with plain-script add-ons |
| `../../core/audio/premium-mixer.js` | Premium audio (selected by `audio: 'premium'` in the manifest) |

Determinism is the same contract as v1. Only `+ − × ÷ √` touch simulation state, so the race planned in
Node replays identically in Chrome.

## Making videos

```bash
# samples, kept apart from the main channel's history
DATA_DIR=data/premium-samples node scripts/production-worker.js --game multi_race_premium --no-upload --count 3 --out output/premium-samples

# a month (once approved)
node scripts/production-worker.js --game multi_race_premium --batch 2027-01 --no-upload
```

Render quality is set in `manifest.js` → `render` (JPEG frames 0.96, x264 CRF 18 `slow`). Motion
blur samples: `config.render.motionBlurSamples` (default 4).
