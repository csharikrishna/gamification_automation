# Mixed-duration vertical production and immersive audio (PR #20)

## Operator workflow

All outputs are 9:16, 1080×1920 at 60 FPS. The new **local-only** command is independent of the older single-game factory and existing Marble Lab batch. A normal run creates and qualifies slots, renders with one shared Chrome (recycles every six successful rounds or after a failure), checks media, produces opening covers and posting kits, and updates an index. It never uploads or schedules a live post.

    npm ci
    npm run batch:mixed -- --count 90 --out output/december-batch

Use count 60–90 (default 75; allowed 1–90 for smoke tests), a new folder for each batch, and optionally --seed 1337 to replicate the plan. Without a seed, the manifest stores a cryptographically chosen uint32 seed. Use --profile QUICK/STANDARD/EXTENDED/MIXED, --game <registered ID or Marble experience>, --candidates 1..20 (default 12), or --plan-only. Repeat the identical options (seed may be omitted on resume) to recover. The clean source commit/tree is pinned; do not resume a different revision in the same directory. Generated media, intermediate rounds and evidence remain local and ignored by Git.

## Duration policy

| Profile | Actual output | Intended default share (approx.) |
|---|---|---:|
| QUICK | 10–22 seconds | 40% |
| STANDARD | 22–40 seconds | 40% |
| EXTENDED | 42–60 seconds | 20% |

Profiles rotate across game families and repeated appearances. All 11 registry entries and nine distinct Marble Lab experiences are represented at 60/90 slots. Prototype, adapted, shelved and in-development status is explicitly visible in the manifest; inclusion is **not** production certification. Existing rule/config templates and real seeds are used. Older commands keep their existing defaults; Marble-only batches now accept up to 90 jobs and an optional --profile MIXED or explicit profile plus --music-style immersive.

Single-match candidates must actually reach the requested duration and pass the existing Marble Lab preflight or generic result, event-continuity and replay checks. Simulation deadlines and presentation clip lengths are separate; generic output retains at most a short 1.2-second result hold rather than rendering a frozen match for its entire requested duration. With no native-duration candidate in the initial bounded window, standard/extended slots try combinations of separate qualified rounds, each with its own genuine result. No post-result idle padding, speed manipulation to manufacture duration, duplicated seed, or invented tournament winner. A maximum of five rounds/nine disjoint seed windows per slot; unresolved slots stay rejected. Episode clips are joined via H.264 stream copy and AAC processing; exact cumulative decoded frame count, A/V codecs, dimensions, loudness, peak, and no black frames are required. Distinct rounds have their own original audio arcs and truthful result screens. Final cover represents the first verified round.

## Audio production

The opt-in immersive score builds seeded mode-specific bass, melodic motif, chord pads, percussion, rhythmic development, real-event accent dips and a short authoritative resolution. Stereo arrangement and harmonic transitions vary deterministically across seeds. Existing SFX remain synchronized with event time; generic immersive mixing maps actual emitted events to the premium modal-impact/chime mixer, with an audio-only resolution cue at an authoritative solo-game result if no finish event was emitted. Marble Lab retains its existing material-specific directives, density controls, master and editorial timeline. Existing classic/auto styles and SFX-only options retain their prior behavior. New immersive styles are original procedural music, using no downloaded/commercial track or API. No claim about subjective listening quality or real audience retention is made.

The generic mixer adds linked stereo pre-master headroom for immersive tracks and retains the established FFmpeg AAC mastering. The final media contract requires measured -19..-10 LUFS and <= -1 dBTP; outputs outside the gate are held, not indexed. Human listening/creative release review remains required and is recorded NOT_LISTENED by default.

## Recovery and operation

- mixed_batch.json is the source/settings/slot and round-plan manifest, written atomically. progress.json summarizes completed, rejected, failed and pending jobs at the end of a run. The CSV/JSON publishing index lists only verified final episodes, including actual duration, profile, round count, original music style and private result(s).
- Each round has source, plan, replay and media proof plus checksums. Completed rounds and episodes are verified before reuse; corrupt completed evidence fails closed. A transient render failure gets one bounded retry in a fresh attempt directory; completed parts are not repeated. Browser/FFmpeg failure preserves artifacts; an interrupted run can resume. SIGINT/SIGTERM requests stop after the current round; an abrupt process termination may leave a stale lock. Confirm no owner remains before removing .mixed-batch.lock. Use separate folders for different batches. Failed jobs are retried on resume; rejected duration slots require a new seed/batch rather than relaxing thresholds. A run with unresolved slots exits nonzero; count is requested deliverables, not guaranteed acceptance regardless of inputs.
- No GPU or RAM concurrency explosion; one renderer. Keep enough free storage for component clips and final episodes (multi-round stream copy duplicates the contained video data). No automatic deletion of local-only evidence, no credentials required.
- Real audience metrics remain null/unmeasured. Evaluate actual AVD, percentage viewed, stayed-to-watch and performance by duration cohort after publishing; never treat a simulation score as a retention forecast.
- The longer-profile preflight exposed a Suika cooldown bug: the next fruit was unreachable once the current fruit became null. The existing cooldown now advances before the null guard, enabling continuous actual gameplay. Previously generated Suika outcomes are revision-specific; no locked flagship files were changed.

## Validation

Run npm run test:mixed-batch (plans for 60/90 slots, deterministic per-game duration diversity, successful and exhausted fallback, mock interruption/resume/checksum, real Suika progression, generic deterministic slice, 60-second procedural DSP, and real FFmpeg stream-copy decoded-frame equality); npm run test:all; both native mixed batch smoke runs in CI. For the intended Windows GTX 1650 system, run a real multi-game pilot and a 60 or 90 output batch; log duration cohort completion, rejected reasons, NVENC or CPU encoder used, resource consumption, estimated disk and actual visual/audio listening review. A green small smoke and a 90-slot mocked state test do not prove 90 native renders or production-grade performance on the target GPU. Preserve existing release gates, no automatic uploads, no guarantee of audience metrics or arbitrary simulation inputs.


## Script writing and optional minimal commentary

Every qualified round has a replay-grounded story plan: a short mode-specific hook, selected real visible events, and the authoritative outcome. Marble Lab event times use the existing editorial video clock; generic events use the simulation/video clock. The result line cannot appear before the finish. Candidate scripts are verified again against the rendered trace. Every episode writes script.json and script.srt (optional upload captions), with exact round offsets and checksums, and uses its opening question in the posting title. The generic scenario subtitle also uses a truthful mode-specific premise. Existing Marble Lab graphic captions and winner banners are unchanged; the SRT is a sidecar, not burnt into the picture.

Default is local deterministic script direction and music/SFX only. For explicit AI direction:

    npm run batch:mixed -- --count 90 --script ai --out output/ai-script-batch

With GEMINI_API_KEY configured, the shared Gemini client chooses approved phrase indices, not free-form factual claims, timestamps or scores. At most six logical requests per invocation, subject to the existing persisted GEMINI_DAILY_REQUESTS budget (including retries); malformed/over-budget responses, missing key and outage fall back to the local script. Accepted choices are pinned in the manifest. No live AI request is required for normal production.

For optional minimal commentary, install a compatible local Piper CLI and a licensed voice ONNX model with its .json configuration yourself; supply absolute MIXED_PIPER_BIN and MIXED_PIPER_MODEL environment paths, then append --voice piper. Piper weights and binaries are never downloaded automatically; their hashes are pinned in batch settings. The default --voice none remains available. Keep narration sparse: individual cues must fit their actual time windows without clipping words or speeding speech. Short/overlong windows remain captions and are explicitly documented; a batch with no usable requested speech fails rather than silently advertising voice. The mix uses a separate speech stem, high/low-pass, sidechain ducking and conservative mastering; video is stream-copied. Human listening and real Piper/Kokoro quality review remain required; synthetic tones exercise only the integration, not natural voice quality.

The PR20 first native CI run exposed a Plinko true-peak failure. Real seed 1236 audio reproduced +1.9 dBTP with the old generic mastering chain after AAC. The immersive-only chain uses -14 LUFS / -3 dBTP normalization, linked post-resample limiter with AAC headroom, and event-density management preserving original timestamps. A fresh identical-seed audio-only test measured -13.8 LUFS and -3.5 dBTP. The actual full video CI must still pass; no legacy filter, physics rule, media threshold or locked file was changed. Failure messages now state the exact error in logs, and multi-round audio is mastered again before final AAC validation. All completed outputs require combined_av validation.

## Fresh Windows GTX 1650 Verification (PR #20)

Verified on Windows (Intel Core i5-10300H, NVIDIA GeForce GTX 1650 4 GB VRAM, 16 GB RAM, Node v22.23.2, FFmpeg 9.1, Chrome/Puppeteer):

- **Suites:** `check:repo`, `audit:dependencies` (0 vulnerabilities), `test:mixed-batch` (15/15), `test:core`, `test:games`, `test:marble-lab`, `test:subsystems`, and `qualify` (12/12 locked-game gates + 18/18 Node/Chrome parity) all PASS.
- **90-slot `--plan-only` batch (`seed 1337`):** `90/90` qualified (`36 QUICK`, `36 STANDARD`, `18 EXTENDED`; `10.03s–56.20s`, `501` timed cues, `38` unique opening hooks, all 4 immersive audio styles). Early-exit `stopOnFinish` in candidate proof simulation cut `mob_multiplier_rush STANDARD` planning from ~438s to ~76.8s (~5.7x speedup) without changing results.
- **Native Windows renders (`libx264` CPU, 1080x1920 60 FPS):**
  - `giant_vs_swarm` (`QUICK`, 1 round, `838` frames / `14.00s`): PASS (`-15.00 LUFS`, `-3.90 dBTP`, 0 black frames).
  - `brick_breaker` (`STANDARD`, 2 concatenated rounds, `2004` frames / `33.42s`): PASS (`-14.10 LUFS`, `-4.20 dBTP`, 0 black frames, `136.7s` total).
  - `suika_game` (`QUICK`, 1 round, `984` frames / `16.40s`): PASS (`-14.90 LUFS`, `-4.00 dBTP`, 0 black frames, `57.0s` total).
  - `sumo_arena` (`STANDARD`) and `canvas_tetris` (`STANDARD`) rendered cleanly (`combined_av` valid) but were held by the strict `Gameplay low-motion hold` creative gate (`assessMotion` `-50dB` scan on sparse/late-game frames). Thresholds were kept strict without weakening.
  - Subjective audio listening and Piper voice naturalness remain `NOT_LISTENED`; full 90-video unattended GPU render and audience AVD remain post-merge operational checks.
