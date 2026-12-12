# Render efficiency and qualification closure

Base: PR #9 merge 0e07a54f11c23c3a52d327a9c7800ae840c63bfa. PR #9 is already closed and merged, so this is one narrowly scoped follow-up. No games, physics, dependencies, creative database, AI, publishing integrations or certified engine files are changed.

## Independent review of PR #9 uploaded qualification ZIP

Reopened all eight MP4s and evidence files. Independent FFmpeg full audio/video decode, decoded frame count, blackdetect (d=0, pix_th=.025, pic_th=.98), freezedetect (-50 dB, .7s), and EBU R128 true peak: 8/8 passed technical decode, 10,933/10,933 frames, zero black intervals, exact archived LUFS and dBTP reproduced for all eight. Sampled five frames per video (opening, early action, middle, late action, winner), 40 total. This is frame inspection, not continuous human playback or headphone listening.

All eight PR #9 evidence files have STANDARD duration profile. PR #8 was QUICK. The prior visual/throughput comparisons therefore do not isolate the implementation. Three PR #9 quality reports explicitly fail creative preflight: multiplication 1027 and Factory Run 1031 (NO_LATE_CONTEST), Impossible Gate 7011 (LONG_INACTIVITY, NO_LATE_CONTEST). Five pass. The videos are technically valid; the statement that all eight passed strict creative quality is not supported by the sidecars.

Viewer-first findings: survival 3006 and split 6002 have immediately understandable dwindling populations and clear single-survivor payoff. Comeback 5024 starts with obvious asymmetry but becomes a 293–172 runaway; 22s is longer than its earlier QUICK cliffhanger. Giant 2003 has clear size contrast, but numeric damage is less intuitive than a visible destruction goal. Gravity 4021 is visually less distinctive without strong motion cues. Factory 1031 has clear opening numbers but much empty lane area and 246–122 finale. Gate 7011 has 6.624s meaningful-event gap and five low-motion intervals, last 19.483333–24.233333s. Do not publish the three creative failures; keep QUICK for controlled qualification and choose genuine novel qualified candidates. No fake winner, score or audience retention claims. Preserve readable PR #9 typography and avoid decorative effects that obscure gameplay.

## Implemented changes

1. Default remains the previously qualified JPEG/auto Canvas path, with original per-frame thumbnail blank detection, JPEG quality .84 and encoder settings. Experimental canonical Marble Lab CLI flags: --capture rgba and --canvas-backend software. RGBA takes one full-resolution readback, screens those exact pixels for the same 2% lit-pixel criterion at full resolution, and sends exactly width*height*4 bytes per ordered frame, removing intermediate JPEG encode/decode. Full-resolution criterion is not numerically identical to the default thumbnail sampling. Final strict media checks remain mandatory. FFmpeg rawvideo RGBA input uses explicit full-range RGB -> limited-range BT.709 and existing H.264 settings. The software Canvas hint may accelerate reads but slow drawing; it is not a forced GPU speedup. Raw payload is 8,294,400 bytes per 1080x1920 frame, roughly 7.3 GB for 886 frames or 497.7 MB/s at real-time 60 FPS. Loopback and pipe bandwidth, CPU, allocation and RAM can outweigh savings. At most one accepted request is active; the browser prepares at most one additional frame. No automatic adoption or fallback to a different capture path. Both input paths have exact accepted frame and byte count proof. Experiments use distinct filenames; batch remains default.
2. Combined strict FFmpeg audiovisual decode for exactly one video stream and zero/one audio stream, with known FFprobe stream layout and requested visual diagnostics. Retains -xerror, rejects error/fatal/panic log levels, terminal progress frame count, black/motion filters and EBU R128 analysis of the actual audio stream. Unknown/multiple stream layouts retain separate verification. No-audio files avoid an unnecessary audio-only invocation. Independent legacy verifyBitstream API remains for publishers. Validation evidence records combined_av or separate.
3. Bounded capture windows (at most 240) with actual simulation/draw/blank/JPEG/readback/backpressure time deltas and bytes, terminal upload wait, backend requested/context attributes. Optional RENDER_PROFILE_RESOURCES=1 retains at most 512 sampled observations and phase events each, including dropped count and time-weighted system CPU. System RAM, Node RSS and GPU device readings are distinct. Timings measure JS submission and asynchronous waits, not GPU-only execution; synchronous work still delays Node timer samples. GPU availability/counters are honest; sampling remains opt-in.
4. Batch publishing motion screen checks verified low-motion intervals before creating posting kits, clips out the intentional final result hold, merges overlaps, holds videos with >=2s consecutive low motion, >=3s cumulative or >=20% gameplay low motion. This is an editorial screening policy, not a technical failure or retention metric. Held video/evidence retained, idea marked rejected, omitted from publishing index; resume does not rerender the rejected seed. Review manually or use a new qualified batch; no automatic forced winner/seed manipulation.
5. Matched benchmark command uses separate clean checkouts, explicit QUICK/1080x1920/60fps/.84/cinematic/subtle/auto music and fixed flagship hooks. Alternating AB/BA order, default three runs per side, cold process per render, native logs and SHA-256 for evidence/media, exact concept/config/timeline/results, event and trace hashes, frame count, codec, encoder, technical and creative qualification. Fails on mismatches; no speedup claim for partial run or visual certification. Wall-clock medians and all raw stage evidence recorded. This benchmark does not replace prior package contract; use it as supplemental PR #9 comparison proof.

## Actual measured evidence in assistant environment

- Direct native FFmpeg commands on all eight archived PR #9 clips reproduced frame counts, black/low-motion observations and LUFS/true peak. Gate 7011 three paired old separate vs combined diagnostic measurements: [6.307,6.119,6.231] s vs [3.553,3.359,3.353] s. Median 6.231 -> 3.359 s, 46.1% reduction / 1.86x speedup for these diagnostic passes only (metadata probe and SHA excluded). Same 1516 frames, all five low-motion intervals, -14.5 LUFS, -4.5 dBTP, zero black. Not a full rendering benchmark or user's hardware speedup.
- Native FFmpeg raw input smoke from three archived decoded frames: 24,883,200 bytes -> 3 H.264 frames, 1080x1920, limited BT.709 metadata. Software libx264 smoke, not GPU or live Canvas proof.
- Four committed regression callbacks passed isolated JS with mocked stream/filesystem dependencies (real motion/parser/comparison logic). Native AV/black/truncated fixture test added but not executed as full repository suite here. Batch resume fixture expanded.
- Local full Git checkout remains blocked by DNS. Standalone Chromium capture microbenchmark did not complete; no raw/Canvas speed result. Full native tests, actual both renderer paths, paired GPU benchmarks, new footage and actual listening remain mandatory. Do not merge without mandatory gates.

## Native execution

From candidate clean checkout (install dependencies on both worktrees once):

    git worktree add --detach ../marble-pr9-base 0e07a54f11c23c3a52d327a9c7800ae840c63bfa
    npm ci
    npm --prefix ../marble-pr9-base ci
    npm run verify:marble-lab-release -- output/pr10-release-artifacts

First use a bounded matched experiment. Separate new output directories for every run. On constrained hardware run sequentially, not multiple Chrome jobs.

    npm run benchmark:marble-render -- --base ../marble-pr9-base --out output/pr10-jpeg-smoke --mode multiplication_vs_speed --runs 1
    npm run benchmark:marble-render -- --base ../marble-pr9-base --out output/pr10-rgba-smoke --mode multiplication_vs_speed --runs 1 --capture rgba --canvas-backend software

If raw smoke fails or increases wall time/memory or changes visible quality, retain JPEG, no need to waste six more videos on raw. Compare software JPEG separately with --canvas-backend software only if measurements justify. For final matched timing use --runs 3 (default), all three fixed flagship modes, chosen path and distinct output directory. The output report records all measured runs; use existing comparison command on retained videos, inspect at 360x640 and full resolution, verify color, sharp text, motion continuity, audio synchronization and peak. SSIM/PSNR can quantify differences from the prior decoded JPEG-derived video, not establish fidelity to ground-truth Canvas or subjective superiority. Use optional resource profile separately on representative runs; benchmark disables sampling to avoid bias. Keep no more than one active encoder. Do not change preset, CRF/CQ, bit rate, FPS, resolution or black-frame criteria to make benchmark numbers look better.

Complete a strict QUICK eight-video batch with the fixed release set and actual sidecars. If a historical seed fails preflight, keep regression case but don't mark it production-qualified; qualify a replacement, record reason, compare only genuinely matched configurations. Native suite, direct comparisons, portable release package, source hashes, real review and targeted post-merge checks required. Record NOT_LISTENED when listening isn't available; no automatic publication. Keep draft until required native gates pass. No new speculative PR.

## External references consulted

- WHATWG Canvas: https://html.spec.whatwg.org/multipage/canvas.html — readback can favor a software Canvas.
- MDN Canvas context attributes: https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/getContext
- MDN Canvas optimization: https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas
- FFmpeg rawvideo and input formats: https://www.ffmpeg.org/ffmpeg-formats.html
- NVIDIA FFmpeg acceleration: https://docs.nvidia.com/video-technologies/video-codec-sdk/13.1/ffmpeg-with-nvidia-gpu/
- WebCodecs: https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Using_the_WebCodecs_API — potentially useful GPU-resident future capture, but codec/mux/timestamps, queue limits, driver support, quality parity and compatibility would need independent qualification. Not introduced here.
