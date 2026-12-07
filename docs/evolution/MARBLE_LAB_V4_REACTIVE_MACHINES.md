# Marble Lab V4 — reactive mechanical arenas

## Scope and revision contract

V4 is a real gameplay change, not a shader or HUD skin. The production render and qualifier CLI default to arena revision 4. Programmatic ConceptGenerator calls retain revision 3 by default; pass arenaRevision: 4 to opt in. Existing flat presets and locked legacy games retain their existing rules. Explicit `--arena-revision 3` selects the older production path. V4 concept IDs include the revision so generated files do not overwrite V3 outputs.

## Authoritative machines

| Type | Collision body | Actual mechanic | Observable state |
| --- | --- | --- | --- |
| Spring | Finite-mass moving circle | Transfers normal/tangential impulse; anchored damped spring restores position | Real center, displacement, velocity, contact pulse |
| Motor | Finite-mass moving circle | Powered contact adds bounded kinetic energy from finite reservoir; explicit recharge and cooldown | Charge, energy delivered, recharge, activations |
| Clone press | Finite-mass moving circle | Successful collision-free new ball consumes one magazine charge; failed placement consumes nothing | Charge, cooldown, child identity, lock |
| Brittle | Finite-mass moving circle | Sufficient impact energy removes HP; no collision after zero HP | HP, cracks, broken time, normal |
| Fortress | Existing solid rectangular collider | Physical impacts remove actual HP credited to the striking team | Damage, destruction, fracture time |
| Crossing sensor | Non-solid swept trigger plane | Actual successful clone or turbo effect, narrowing gate or lap count | Activation count, last action and timestamp |
| Narrowing jaw | Two physical AABB walls | Sequential downward full-radius clearance, actual shrinking aperture | Gate width, passes, finish eligibility |

The solver exchanges momentum and integrates the mount in fixed substeps. It does not claim full rigid-body realism: mounting stops dissipate energy and the spring is anchored; tile spin is not simulated, and fracture debris is non-colliding presentation. Motors are explicitly powered gameplay devices. No result is chosen by the renderer.

### Mode identities

- **Multiplication vs Speed:** staggered clone presses, spring buffers and powered bumpers. Actual clones and motors compete for laps.
- **Giant vs Swarm:** twelve separately destructible fortress blocks; physically larger swarm marbles, metal titan. Blocks transfer damage, not decorative HP. Reference seed 2002 was rejected; 2003 was competitive.
- **Gravity vs Chaos:** mirrored spring machines and equivalent launch state, with no asymmetric accelerators.
- **Survival Arena:** eight recovery bumpers and existing physical moving paddles; sparse-survivor camera focuses on remaining balls.
- **Comeback Machine:** left press bank starts locked. A genuine 35% lap deficit after the opening releases the bank, boosts existing balls and attempts up to ten collision-free reinforcements. Exact successful count is recorded. Brittle and motor tiles provide further progression.
- **Impossible Gate:** all narrowing gates must be traversed in order, with full-radius clearance before finish. V4 winner score is actual finish count, not internal weighted points. Other survival variants have real bumpers but still need pacing/balance.

## Architecture

`engine/reactive-tiles.js` defines machine specs, layouts, finite-mass contact, power accounting, destruction and gate state. `mechanics.js` constructs geometry, checks initial spawn placement and registers sensors. `simulation.js` owns the clock, score, contacts, successful cloning and samples authoritative competition state every half second. `rendering/machine-renderer.js` reads that state to draw mounts, faces, aperture markers and bounded visual fragments. `rendering/mobile-experience.js` owns the compact HUD, single event caption and safe crop. No renderer modifies physics. Browser manifest dependencies precede their consumers.

`production/machine-analysis.js` audits state boundaries, sample chronology, charge conservation, irreversible destruction, final score and winner. It reports actual machine contacts, activations, energy delivered, late score closeness and stagnation. Qualification rejects missing or inconsistent trace, low machine engagement, poor late contest and premature result. These metrics are heuristic, not measured YouTube performance.

## Outcome truth

The timeline schedules result captions from the actual finish event, never the earlier narrative payoff beat. AudioDirector uses only the authoritative finish for the victory cue. Browser replay samples ticks already reached by the presentation time. V4 HUD displays only one event caption and derives the final title from live result. Legacy duplicate captions are suppressed; loop fade cannot obscure the first 0.7 seconds of the result. Export records independent event and competition trace digests. Packaging checks both digests and machine/fracture rendering diagnostics.

## Executed isolated checks (before the final tightened qualification commit)

Executed actual fetched simulation/editorial JS modules using a V8 CommonJS harness (not Node/Chromium). All 24 runs (three seeds in each of eight modes) completed with identical events and competition traces under fixed-tick editorial replay; all 24 passed trace integrity and remapped result timing checks. Four initial V4 flagship reference seeds passed the then-current gate and Giant 2002 was rejected; the recommended seeds below had actual close late-stage samples. The new late-contest rule is designed to reject more weak races; rerun the real CLI for final qualification.

| Mode | Candidate seed | Planned seconds | Score | Late close fraction |
| --- | ---: | ---: | --- | ---: |
| Multiplication | 1027 | 14.76 | 197–139 | 0.8889 |
| Giant | 2003 | 14.76 | 623.8–605.7 | 0.8889 |
| Gravity | 4029 | 15.46 | 40–29 | 1.0000 |
| Survival | 3006 | 14.08 | 1–0 | 0.5556 |
| Comeback | 5024 | 13.76 | 98–97 | 0.3333 |

Some reference seeds were one-sided or short. Split vs Shield and One Life each failed all three sample seeds on duration. Impossible Gate 7008 passed the earlier gate (4–2 actual finishers, 11.96s), two other seeds failed. Do not publish these modes without separate qualification. No new videos were encoded here.

## Run and verify

```sh
npm ci
npm run games:sync -- --check
npm run test:marble-lab-v4
npm run test:marble-lab-v3
npm run test:marble-lab-quality
node test/audio_director.test.js
node test/editorial_engine.test.js
node test/marble_lab_physics.test.js
node test/integration_e2e.test.js
npm run test:all
npm run qualify:marble-lab -- --mode multiplication_vs_speed --seed 1026 --count 30 --profile QUICK --arena-revision 4
node scripts/render-marble-lab.js --mode multiplication_vs_speed --seed 1027 --profile QUICK --fps 60 --arena-revision 4 --strict-quality
```

Repeat for the other four reference modes. If a reference fails stricter qualification, choose a passing candidate and retain all rejection reasons. Verify physical interactions at full resolution and 360x640. Compare V3/V4 contact sheets and moving playback. Check initial/realtime spawn, collision accuracy and mass transfer; measure performance and sound after encoding.

Use the review packager with five actual evidence paths and `--strict-v3 --artifacts-dir <path>` (the existing strict supplemental contract is retained). It verifies V4 telemetry and presentation proof. Package real raw test logs, benchmarks, code diff, portable per-video contact sheets and audiovisual review. Use ZIP entries with forward slashes. Never label sampled frame inspection as full playback certification. Do not publish automatically.

## Limitations and release gate

Local GitHub cloning is blocked by DNS; the complete repository test suites, Chromium sprite/pixel output, actual audio WAV/FFmpeg rendering and final package are not independently certified here. The finite-mass contact solver and generated arena are new, and need full performance and adversarial tests. Cropped survival framing preserves all live marbles but may exclude distant parts of the ring; inspect visual clarity. A reaction counter is not proof of attractive animation. Keep PR draft until five genuine rendered samples, tests and review evidence are complete.
