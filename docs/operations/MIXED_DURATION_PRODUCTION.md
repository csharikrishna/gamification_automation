# Mixed vertical Shorts production

## Operator workflow

All outputs are 9:16, 1080×1920 at 60 FPS. The **local-only** command is independent of the older single-game factory and existing Marble Lab batch. A normal run creates and qualifies slots, renders with one shared Chrome (recycles every six successful rounds or after a failure), checks media, produces opening covers and posting kits, and updates an index. It never uploads or schedules a live post.

    npm ci
    npm run batch:mixed -- --count 90 --out output/december-batch

Use count 60–90 (default 75; allowed 1–90 for smoke tests), a new folder for each batch, and optionally --seed 1337 to replicate the plan. Without a seed, the manifest stores a cryptographically chosen uint32 seed. Use --profile QUICK/STANDARD/EXTENDED/MIXED, --game <registered ID or Marble experience>, --candidates 1..20 (default 12), or --plan-only. Repeat the identical options (seed may be omitted on resume) to recover. The clean source commit/tree is pinned; do not resume a different revision in the same directory. Generated media, intermediate rounds and evidence remain local and ignored by Git.

## Duration policy

| Profile | Actual output | Intended default share (approx.) |
|---|---|---:|
| QUICK | 10–22 seconds | 40% |
| STANDARD | 22–40 seconds | 40% |
| EXTENDED | 42–60 seconds | 20% |

## Selection and migration

Eight formats rotate across the three duration bands. Four Marble Lab matchups alternate with four other games. A seed sets the starting position. Explicit `--game marble_lab` still cycles through all nine Lab experiences.

| Series | Default format | What to look for |
|---|---|---|
| Marble Lab | `giant_vs_swarm`, `gravity_vs_chaos`, `multiplication_vs_speed`, `comeback_machine` | Two sides, one scoring rule and a genuine winner or draw |
| Multiplying Ball Race | `multi_race` | First through the gates, locked v1.0.0 simulation |
| Brick Breaker | `brick_breaker` | Broken bricks out of the total, with the previous score carried into a rematch |
| Fruit Merge | `suika_game` | Matching fruit can reach either the points goal or the target fruit |
| Plinko | `mega_plinko` | Count gold-edge hits against the starting ball budget |

Mob Rush (`--game mob_multiplier_rush`) remains a manual option. For a specialist run use `--game` with `factory_run`, `last_marble_standing`, `impossible_gate`, `split_vs_shield` or `one_life_challenge`. Plugin status is separate from selection. Brick Breaker and Plinko retain their prototype designation.

**Breaking change for older configs.** This revision removes `canvas_tetris` and `sumo_arena` after the earlier low-motion holds, the unfinished `multi_race_premium` and the overlapping or off-format `marble_run` and `knife_hit`. Their folders, manifests, Studio entries, related direct commands and fixtures were retired. Existing output folders and saved video files stay intact. To finish a batch pinned to an earlier revision, use that revision in a separate clean checkout. Start new work in a fresh output folder. Legacy imports of the unused candidate schema, runtime stepper and replay wrapper have also been retired.

## Episode review

The episode typography layer uses the repository's pinned Inter variable font in both the replay canvas and the separate poster page. Distinct size and weight roles emphasize real numbers; captions wrap across up to two measured lines, reject unreadable layouts instead of horizontally compressing words, and keep solo-game copy inside its existing 260px header. Race posters preserve the verified team's hue, even when a seed swaps colors. Native Chrome qualification checks caption boundaries, cue timing and five poster compositions. The cover remains a crop of an actual replay rather than a fabricated scene. This is a visual refinement, not a claim of improved measured retention. Older batch manifests remain pinned to their original source revision.

- The planner compares up to three eligible Brick, Fruit or Plinko options per window and prefers a change in ball budget on rematches. For races it takes the first qualifying replay. Each cut has a short result hold. Intermediate rounds cue the next challenge with a musical transition. Only the last round gets the closing resolution.
- Read `001/post-kit.json` for the copy, cover-frame time, media data and separate results. `001/cover.jpg` is a designed poster cropped from the opening of the first verified round. It is separate from the video. When an app only offers frame selection, use the recorded source time as a starting point. Inspect the in-video opening too.
- Check `001/script.srt` against `001/episode.mp4` on a phone, especially the first two seconds, the round change and the last score. Inspect covers at grid size. Listen for tiring repeated notes, weak impacts and speech covering the payoff. Measured loudness cannot establish listening quality.
- The scheduler and mixed batch only use retained games. The older factory and Marble-only commands keep their own defaults.

Single-match candidates must actually reach the requested duration and pass the existing Marble Lab preflight or generic result, event-continuity and replay checks. Simulation deadlines and presentation clip lengths are separate; generic output retains at most a short 1.2-second result hold rather than rendering a frozen match for its entire requested duration. With no native-duration candidate in the initial bounded window, standard/extended slots try combinations of separate qualified rounds, each with its own genuine result. No post-result idle padding, speed manipulation to manufacture duration, duplicated seed, or invented tournament winner. A maximum of five rounds/nine disjoint seed windows per slot; unresolved slots stay rejected. Episode clips are joined via H.264 stream copy and AAC processing; exact cumulative decoded frame count, A/V codecs, dimensions, loudness, peak, and no black frames are required. Distinct rounds have their own original audio arcs and truthful result screens. Final cover represents the first verified round.

## Audio production

The mixed batch immersive score builds seeded mode-specific bass, melodic motif, chord pads, percussion, rhythmic development, real-event accent dips and a short authoritative resolution. Stereo arrangement and harmonic transitions vary deterministically across seeds. Existing SFX remain synchronized with event time; generic immersive mixing maps actual emitted events to the premium modal-impact/chime mixer, with an audio-only resolution cue at an authoritative solo-game result if no finish event was emitted. Marble Lab retains its existing material-specific directives, density controls, master and editorial timeline. Existing classic/auto styles and SFX-only options retain their prior behavior. New immersive styles are original procedural music, using no downloaded/commercial track or API. No claim about subjective listening quality or real audience retention is made.

The generic mixer adds linked stereo pre-master headroom for immersive tracks. The final media contract requires measured -19..-10 LUFS and <= -1 dBTP; outputs outside the gate are held, not indexed. Human listening/creative release review remains required and is recorded NOT_LISTENED by default.

### Mastering and the true-peak guard

`core/audio/immersive-master.js` has two masters and one guard. Every rendered encode goes through `encodeMastered()`: immersive round renders, the multi-round concat, the voice mix, and the classic-style renders (`batch:marble-lab`'s per-mode styles and the Multiplying Ball Race worker).

| Master | Used for | Chain |
|---|---|---|
| `linear` | Marble Lab with immersive music (the mixed batch) | one measured gain to -14 LUFS, then a limiter at 192 kHz (ceiling 0.71) |
| `levelled` | the generic games with immersive music | bus compressor, dynamic loudnorm (-14 LUFS), limiter at 48 kHz (ceiling 0.54), unchanged from before |
| classic chains | `batch:marble-lab`'s per-mode styles, the worker | unchanged, defined in `render-marble-lab.js` and `render-manager.js`; only the guard is new |

- **Why Marble Lab changed.** Its mixes are dense, and the levelling chain flattened the score. On a Giant vs Swarm round the pre-master mix has a +3 LU build and a +5.5 LU finish over the gameplay; after levelling they were +1.4 and +2.3, and on a factory run +0.4 and +0.8. The linear master keeps them (+3.2 and +5.7 on the same round).
- **Why the generic games did not.** Their mixes are sparse. With one gain, Suika's gameplay came out about 8 LU quieter than with levelling, so they keep the levelling chain. Their only audible change is the score's drop, which moved 0.12s earlier.
- **The guard.** After each encode the decoded true peak is measured. Above -1.5 dBTP the limiter ceiling is lowered by the excess and the encode repeated, up to three times, then it fails closed. Same mix, same result.
- **The Giant vs Swarm peak failure.** It reproduces on `main` at `e17a129` (`--seed 2727810907 --game marble_lab --profile QUICK`, slot 3). The captured pre-master mix of that round measures +0.9 dBTP through the old chain. Before encoding that chain held -3.9 dBTP; the AAC encoder added 4.8 dB. Through the linear master the same mix measures -2.2 dBTP, with 0.7 dB added by AAC.
- **Measured failures are now named.** The validator says either "true peak could not be measured" (with the reason) or "true peak X dBTP is above -1 dBTP". The old message covered both.

## Recovery and operation

A confirmed gameplay or Marble creative motion hold can use up to two new plans within the same seed range. The batch excludes held seeds and preserves previous attempts. An exhausted slot is rejected. Proof, checksum or other media failures never authorize a replacement seed.

- mixed_batch.json is the source/settings/slot and round-plan manifest, written atomically. progress.json summarizes completed, rejected, failed and pending jobs at the end of a run. The CSV/JSON publishing index lists only verified final episodes, including actual duration, profile, round count, original music style and private result(s).
- Each round has source, plan, replay and media proof plus checksums. Completed rounds and episodes are verified before reuse; corrupt completed evidence fails closed. A transient render failure gets one bounded retry in a fresh attempt directory; completed parts are not repeated. Browser/FFmpeg failure preserves artifacts; an interrupted run can resume. SIGINT/SIGTERM requests stop after the current round; an abrupt process termination may leave a stale lock. Confirm no owner remains before removing .mixed-batch.lock. Use separate folders for different batches. Failed jobs are retried on resume; rejected duration slots require a new seed/batch rather than relaxing thresholds. A run with unresolved slots exits nonzero; count is requested deliverables, not guaranteed acceptance regardless of inputs.
- No GPU or RAM concurrency explosion; one renderer. Keep enough free storage for component clips and final episodes (multi-round stream copy duplicates the contained video data). No automatic deletion of local-only evidence, no credentials required.
- Real audience metrics remain null/unmeasured. Evaluate actual AVD, percentage viewed, stayed-to-watch and performance by duration cohort after publishing; never treat a simulation score as a retention forecast.
- The longer-profile preflight exposed a Suika cooldown bug: the next fruit was unreachable once the current fruit became null. The existing cooldown now advances before the null guard, enabling continuous actual gameplay. Previously generated Suika outcomes are revision-specific; no locked flagship files were changed.

## Validation

Run npm run test:mixed-batch (plans for 60/90 slots, deterministic per-game duration diversity, successful and exhausted fallback, mock interruption/resume/checksum, real Suika progression, generic deterministic slice, 60-second procedural DSP, and real FFmpeg stream-copy decoded-frame equality); npm run test:all; both native mixed batch smoke runs in CI. For the intended Windows GTX 1650 system, run a real multi-game pilot and a 60 or 90 output batch; log duration cohort completion, rejected reasons, NVENC or CPU encoder used, resource consumption, estimated disk and actual visual/audio listening review. A green small smoke and a 90-slot mocked state test do not prove 90 native renders or production-grade performance on the target GPU. Preserve existing release gates, no automatic uploads, no guarantee of audience metrics or arbitrary simulation inputs.


### Musical shape: count-in, build and win stinger
The immersive score (`core/audio/immersive-score.js`, arrangement `immersive_v3`) follows the round's shape on the video clock and adds no simulation events:
- **Count-in and drop:** a quiet, accelerating snare roll leads to a drop at `min(0.33s, 10% of the finish time)`, with a crash, a sub kick and a tonic stab. 0.33s is where the opening intro cue (`PremiumAudio.whooshHit`, fired at t=0) lands its hit, so both share one downbeat. Measured on a Giant vs Swarm round, before mastering, music on vs off: in the first 100 ms of the downbeat the music's lift went from +0.8 dB (`immersive_v2`, drop 0.12s after the hit) to -0.2 dB, and from 0.1 to 0.3s after it, from 0.0 to +1.7 dB. So the score's own drop is still minor; the hit is mostly the intro cue. The stronger opening comes from the linear master: in 50 ms steps the rise into the hit went from about -15 to -9 dB to about -19 to -5 dB.
- **Build:** over the last `min(1.6s, 15%)` before the real finish, a tightening roll and a rising sweep, then a 0.11s silence just before the finish hit.
- **Win stinger:** a fast five-note C-major arpeggio from C6, plus a crash.
  - It is pitched to `PremiumAudio.finishHit`, whose swell is C-G-C-E-G, and sits above that swell so it is not masked.
  - It resolves within about 1s, because QUICK episodes keep only about 1s after the finish.
- **Levels:** these accents play near effect level rather than at the 0.48 bed gain, because the bed sits about 15 dB under SFX. Gain 0 still silences everything.
- **Evidence:** `test/mixed_batch.test.js` requires real dB jumps at the production gain. PR #23 records the measured before/after band energy in delivered videos. Listening status remains `NOT_LISTENED` until a person reviews it.

### Opening and narration decisions

- **No "Ready… GO" hold.** The balls move from the first frame. A one-second hold before release would add about 1s to every video and push the first real action later, so more seeds would fail the "something happens in the first 3 seconds" check. The opening keeps the HUD animation (done by 0.5s) and the count-in into the drop instead.
- **Narration stays off by default** (`--voice none`). Piper narration is supported with `--voice piper` when a local Piper binary and a licensed voice model are installed. Result lines in 10–22s videos stay captions-only even then, because their windows are about 1s, under the 1.1s a spoken cue needs.

## Script writing and optional minimal commentary

Each qualified round uses replay evidence for a short mode-specific hook, selected real visible events, and the authoritative outcome. Marble Lab event times use the existing editorial video clock; generic events use the simulation/video clock. The result line cannot appear before the finish. Candidate scripts are verified again against the rendered trace. Every episode writes script.json and script.srt (optional upload captions), with exact round offsets and checksums, and uses its opening question in the posting title. The generic scenario subtitle also uses a truthful mode-specific premise. Existing Marble Lab graphic captions and winner banners are unchanged; the SRT is a sidecar, not burnt into the picture.

Default is local deterministic script direction and music/SFX only. For explicit AI direction:

    npm run batch:mixed -- --count 90 --script ai --out output/ai-script-batch

With GEMINI_API_KEY configured, the shared Gemini client chooses approved phrase indices, not free-form factual claims, timestamps or scores. At most six logical requests per invocation, subject to the existing persisted GEMINI_DAILY_REQUESTS budget (including retries); malformed/over-budget responses, missing key and outage fall back to the local script. Accepted choices are pinned in the manifest. No live AI request is required for normal production.

For optional minimal commentary, install a compatible local Piper CLI and a licensed voice ONNX model with its .json configuration yourself; supply absolute MIXED_PIPER_BIN and MIXED_PIPER_MODEL environment paths, then append --voice piper. Piper weights and binaries are never downloaded automatically; their hashes are pinned in batch settings. The default --voice none remains available. Keep narration sparse: individual cues must fit their actual time windows without clipping words or speeding speech. Short/overlong windows remain captions and are explicitly documented: `mixVoice` skips any cue whose window is under 1.1s (`short_window`) or whose speech would not fit with 0.1s to spare (`does_not_fit`). QUICK result windows are usually about 1.0s, so "X wins!" is caption-only there even with Piper; a batch with no usable requested speech fails rather than silently advertising voice. The mix uses a separate speech stem, high/low-pass and sidechain ducking, then the episode's own master (`linear` for Marble Lab, `levelled` otherwise) through the true-peak guard; video is stream-copied. Human listening and real Piper/Kokoro quality review remain required; synthetic tones exercise only the integration, not natural voice quality.

The PR20 first native CI run exposed a Plinko true-peak failure. Real seed 1236 audio reproduced +1.9 dBTP with the old generic mastering chain after AAC. The immersive-only chain uses -14 LUFS / -3 dBTP normalization, linked post-resample limiter with AAC headroom, and event-density management preserving original timestamps. A fresh identical-seed audio-only test measured -13.8 LUFS and -3.5 dBTP. The actual full video CI must still pass; no legacy filter, physics rule, media threshold or locked file was changed. Failure messages now state the exact error in logs, and multi-round audio is mastered again before final AAC validation. All completed outputs require combined_av validation.

## Historical Windows GTX 1650 verification on PR #20 only

Verified on Windows (Intel Core i5-10300H, NVIDIA GeForce GTX 1650 4 GB VRAM, 16 GB RAM, Node v22.23.2, FFmpeg 9.1, Chrome/Puppeteer):

- **Suites:** `check:repo`, `audit:dependencies` (0 vulnerabilities), `test:mixed-batch` (15/15), `test:core`, `test:games`, `test:marble-lab`, `test:subsystems`, and `qualify` (12/12 locked-game gates + 18/18 Node/Chrome parity) all PASS.
- **90-slot `--plan-only` batch (`seed 1337`):** `90/90` qualified (`36 QUICK`, `36 STANDARD`, `18 EXTENDED`; `10.03s–56.20s`, `501` timed cues, `38` unique opening hooks, all 4 immersive audio styles). Early-exit `stopOnFinish` in candidate proof simulation cut `mob_multiplier_rush STANDARD` planning from ~438s to ~76.8s (~5.7x speedup) without changing results.
- **Native Windows renders (`libx264` CPU, 1080x1920 60 FPS):**
  - `giant_vs_swarm` (`QUICK`, 1 round, `838` frames / `14.00s`): PASS (`-15.00 LUFS`, `-3.90 dBTP`, 0 black frames).
  - `brick_breaker` (`STANDARD`, 2 concatenated rounds, `2004` frames / `33.42s`): PASS (`-14.10 LUFS`, `-4.20 dBTP`, 0 black frames, `136.7s` total).
  - `suika_game` (`QUICK`, 1 round, `984` frames / `16.40s`): PASS (`-14.90 LUFS`, `-4.00 dBTP`, 0 black frames, `57.0s` total).
  - `sumo_arena` (`STANDARD`) and `canvas_tetris` (`STANDARD`) rendered cleanly (`combined_av` valid) but were held by the strict `Gameplay low-motion hold` creative gate (`assessMotion` `-50dB` scan on sparse/late-game frames). Thresholds were kept strict without weakening.
  - Subjective audio listening and Piper voice naturalness remain `NOT_LISTENED`; full 90-video unattended GPU render and audience AVD remain post-merge operational checks.

### First-time viewer clarity

The normal five-game rotation explains the challenge and shows a live, labelled
counter even with the sound off. Brick numbers are hits remaining; the score is
the actual number of bricks destroyed, not percentage of health removed.
Fruit Merge explains matching, shows points and largest fruit, and declares the
configured goal or miss. Plinko is presented as a gold-pocket target (one fifth
of the configured ball budget, rounded up), not a monetary payout. Ball Race
explains each lane's next operation and displays the simulation's mathematical
ball total and cleared walls; the first finisher wins. At timeout the actual resolver compares
walls cleared, damage on the current wall, then ball total. Marble Lab distinguishes damage points from completed laps,
and identifies the two teams in plain words. These are presentation rules only;
underlying scoring, seeds, and the locked race are untouched. The AI script
writer remains limited to verified choices. No audience retention is claimed.

Dense Brick Breaker cross-runtime replay uses range-reduced deterministic launch
trigonometry (same arithmetic approach as the locked race, with no dependency on
it). The previous native Math.sin/cos could diverge by one ulp between Node
and Chrome, changing collision order and outcome. Seed 1339 reproduced the issue;
the new native parity gate asserts complete event and result equality, including
this seed. Old Brick Breaker outcome snapshots are intentionally not replay
compatible across this source revision; retain the original revision for old
jobs. No change to game rules or the locked game.

### Final screen hierarchy (PR #21)

Mixed episodes use a staged HUD instead of simultaneously displaying the hook,
rule, status, score, and conclusion. Solo games have two top text rows; versus
games show a matchup, the two named sides and the goal, then switch to a live
score. The brief explanation of unfamiliar units appears during the opening
or first live seconds; the remainder emphasizes action. Results replace the
opening with the actual outcome and final score, and identify the current
round in multi-round episodes. Fruit Merge illustrates how fruit combines
and does not repeat its result in the footer. Authored factual event captions
remain eligible in the Marble Lab lower safe zone; the script/SRT and optional
commentary are retained. No fake progress, winner prediction or result changes.
Native tests enforce the maximum top-row budget at opening, early live,
later live and terminal phases across all eight default formats. The locked
standalone race and manual non-episode presentation remain unchanged.

### Windows GTX 1650 PR #21 Verification

Verified on Windows (Intel Core i5-10300H, NVIDIA GeForce GTX 1650 4 GB VRAM, 16 GB RAM, Node v22.23.2, FFmpeg 9.1, Chrome/Puppeteer):

- **All suites & qualification:** `check:repo`, `audit:dependencies` (0 vulnerabilities), `test:mixed-batch` (20/20), `test:games`, `test:marble-lab` (21/21 + 13/13), `test:core` (3/3), `test:subsystems`, and `qualify` (12/12 locked-game gates + 3/3 `test:marble-lab-native` Chrome parity/typography/clarity gates) all PASS.
- **90-slot `--plan-only` batch (`seed 1337`):** `90/90` qualified across all 8 curated formats (`36 QUICK`, `36 STANDARD`, `18 EXTENDED`; `114` rounds, `10.42s–57.55s`, `485` timed cues, `82` unique hooks, all 4 immersive audio styles); interrupted mid-run and resumed cleanly.
- **8-format native mixed-duration batch (`output/pr21-batch-8`, `seed 1337`, `libx264` CPU, 1080×1920 60 FPS):** `8/8` completed (`incomplete: 0`) across `QUICK` (3), `STANDARD` (3), and `EXTENDED` (2), including multi-round concatenated episodes (`multi_race` 2 rounds, `brick_breaker` 3 rounds), surviving 5 process interruptions via `mixed_batch.json` resume without re-rendering completed rounds. All 8 episodes passed `combined_av` (`h264`/`aac`, `0` black frames, `-15.30` to `-13.50` LUFS, `-5.10` to `-3.50` dBTP). Contact sheets and cover posters visually reviewed; subjective audio listening remains `NOT_LISTENED`.
