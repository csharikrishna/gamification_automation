# Marble Lab V3: production integration and review gate

Baseline: main at 727dc7e. The external V2 review found missing material activation, ineffective camera transforms, confounded gravity rules, one-sided fortress gameplay and incomplete archive metadata. This PR fixes those concrete issues and adds a versioned arena design. No new videos were encoded in this environment.

## Changes

- Browser manifest and generated index load materials before renderer. Production refuses missing materials, fallback drawing, missing canonical timeline mapping and mismatched replay. The renderer records material calls, cache use and applied camera frames. Camera framing reserves the full arena, HUD and platform margins; it deliberately limits zoom, and does not claim aggressive cinematic cuts.
- Material rotation uses the actual angular state. Physical giant uses metal, swarm glass. A fortress of twelve thick breakable blocks replaces thin full-width strips. A crusher ability alias now works for generated concepts. All barrier damage remains credited to actual HP removed.
- Generated gravity comparisons have matching counts, mass, radius, initial velocity and translated launch positions, matched peg and rotator geometry and no unilateral power gates. Field arrows display the actual changing gravity vector. Equal conditions are not a promise of equal outcomes.
- Survival Arena uses equal generated teams, reduced gravity and two physical moving paddles. No winner is imposed. Other survival variants remain in need of tuning.
- The opening headline uses the actual generated hook. Lap race cards show population as well as score. Winner information remains authoritative. No blanket claim that all editorial captions or loop transitions are rendered.
- The quick V3 quality floor is 11.5 seconds; mode-dependent margin thresholds are stricter. Comeback must actually activate, fortress must actually break. Draws are rejected in winner-reveal production. Heuristics do not predict retention.
- Export emits an evidence file with exact concept, normalized configuration, source identity, outcome, complete events and matching browser digest, renderer diagnostics, editorial timeline and media verification. Encoded true peak is checked. The source identity must remain consistent during render.
- Review packaging reads these actual artifacts, checks hashes, rejects dirty or mixed source revisions, missing media data and missing material/camera proof, and refuses overwrite. It creates a directory, not a ZIP; human review artifacts must be added before archive delivery.

## Executed isolated checks

The actual fetched JavaScript modules were executed in a V8 CommonJS loader with deterministic seed inputs. All listed records include an independent fixed-tick editorial replay check. This is not a full Node suite, Chromium render, visual review or listening test.

```json
[
  {
    "mode": "multiplication_vs_speed",
    "seed": 1003,
    "duration": 14.56,
    "score": [
      133,
      117
    ],
    "winner": "left",
    "replay": true,
    "issues": []
  },
  {
    "mode": "giant_vs_swarm",
    "seed": 2018,
    "duration": 14.18,
    "score": [
      690.5,
      689.5
    ],
    "winner": "left",
    "replay": true,
    "issues": []
  },
  {
    "mode": "gravity_vs_chaos",
    "seed": 4006,
    "duration": 13.96,
    "score": [
      19,
      14
    ],
    "winner": "left",
    "replay": true,
    "issues": []
  },
  {
    "mode": "last_marble_standing",
    "seed": 3009,
    "duration": 14.33,
    "score": [
      1,
      0
    ],
    "winner": "right",
    "replay": true,
    "issues": []
  },
  {
    "mode": "comeback_machine",
    "seed": 5016,
    "duration": 13.66,
    "score": [
      128,
      70
    ],
    "winner": "left",
    "replay": true,
    "issues": []
  },
  {
    "mode": "split_vs_shield",
    "seed": 6006,
    "duration": 9.53,
    "score": [
      2,
      0
    ],
    "winner": "right",
    "replay": true,
    "issues": [
      "TOO_SHORT"
    ]
  },
  {
    "mode": "impossible_gate",
    "seed": 7007,
    "duration": 15.16,
    "score": [
      545,
      270
    ],
    "winner": "left",
    "replay": true,
    "issues": []
  },
  {
    "mode": "one_life_challenge",
    "seed": 8008,
    "duration": 4.08,
    "score": [
      2,
      0
    ],
    "winner": "right",
    "replay": true,
    "issues": [
      "TOO_SHORT"
    ]
  },
  {
    "mode": "giant_vs_swarm",
    "seed": 2019,
    "duration": 15.36,
    "score": [
      957.5,
      345.8
    ],
    "winner": "right",
    "replay": true,
    "issues": [
      "ONE_SIDED"
    ]
  },
  {
    "mode": "giant_vs_swarm",
    "seed": 2020,
    "duration": 16.06,
    "score": [
      787.7,
      535.5
    ],
    "winner": "right",
    "replay": true,
    "issues": []
  },
  {
    "mode": "giant_vs_swarm",
    "seed": 2021,
    "duration": 10.93,
    "score": [
      836.5,
      543.5
    ],
    "winner": "right",
    "replay": true,
    "issues": [
      "TOO_SHORT"
    ]
  },
  {
    "mode": "giant_vs_swarm",
    "seed": 2022,
    "duration": 13.76,
    "score": [
      852.7,
      456.1
    ],
    "winner": "right",
    "replay": true,
    "issues": []
  },
  {
    "mode": "last_marble_standing",
    "seed": 3010,
    "duration": 11.53,
    "score": [
      2,
      0
    ],
    "winner": "right",
    "replay": true,
    "issues": []
  },
  {
    "mode": "last_marble_standing",
    "seed": 3011,
    "duration": 16.28,
    "score": [
      1,
      1
    ],
    "winner": null,
    "replay": true,
    "issues": [
      "DRAW"
    ]
  },
  {
    "mode": "last_marble_standing",
    "seed": 3012,
    "duration": 14.16,
    "score": [
      1,
      1
    ],
    "winner": null,
    "replay": true,
    "issues": [
      "DRAW"
    ]
  },
  {
    "mode": "last_marble_standing",
    "seed": 3013,
    "duration": 11.68,
    "score": [
      3,
      0
    ],
    "winner": "right",
    "replay": true,
    "issues": []
  }
]
```

## Local merge gates

From a clean checkout of the PR branch:

```sh
npm ci
npm run games:sync
npm run test:marble-lab-v3
npm run test:marble-lab-quality
npm run test:all
node test/marble_lab_physics.test.js
node test/visual_camera.test.js
node test/audio_director.test.js
node test/integration_e2e.test.js
node --expose-gc test/performance_benchmark.test.js
```

If games:sync changes files, review and commit the registration changes before rendering. Qualify and render one passing candidate for each of the five reference modes at 1080x1920/60fps with --strict-quality. Start with the reference seeds listed above. Preserve rejected candidates and do not soften quality thresholds to force a pass.

```sh
npm run qualify:marble-lab -- --mode giant_vs_swarm --seed 2018 --count 20 --profile QUICK
node scripts/render-marble-lab.js --mode giant_vs_swarm --seed 2018 --profile QUICK --strict-quality
npm run package:marble-lab-review -- output/review/v3 path/to/first_evidence.json path/to/second_evidence.json path/to/third_evidence.json path/to/fourth_evidence.json path/to/fifth_evidence.json
```

The final command intentionally takes exactly five actual evidence file paths. Add contact sheets, video playback review, audio listening review, raw test and benchmark logs and the final source diff to the directory before zipping. The manifest deliberately says NOT_CERTIFIED until human review. Do not publish automatically.

## Remaining limitations

Network DNS prevents cloning GitHub into the local shell; no full Node/Chrome execution was performed. The new regression tests need actual local execution. Premium rendering, encoded audio levels and visual readability are not certified by mock Canvas calls. Split vs Shield and One Life are not approved, and the tested fortress/survival seed matrix includes rejected samples. More comprehensive collision tests, runtime spawn overlap, mode-specific environments beyond this scope, precise time-resolved competitive metrics, complete editorial marker/loop consumption and independent moving-video review remain follow-up work. Main must remain unchanged until actual qualification succeeds.
