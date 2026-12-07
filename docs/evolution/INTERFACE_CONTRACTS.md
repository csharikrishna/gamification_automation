# SHARED INTERFACE CONTRACTS (FROZEN FOR WAVE 1–3)

All new modules in `core/` and `games/marble-lab/` MUST adhere to these contracts. Use the repository's UMD export pattern (`window.<Symbol>` + `module.exports = { <Symbol> }`) for any module shared between Node.js and `index.html`.

---

## 1. ConceptSpec (`core/content/concept-schema.js`)
```js
{
  id: string,                    // e.g. "multiplication_vs_speed_01"
  version: "1.0.0",
  series: "impossible_races" | "physics_experiments" | "last_one_standing",
  channelIdentity: "The Marble Lab",
  mode: "multiplication_vs_speed" | "giant_vs_swarm" | "split_vs_shield"
      | "gravity_vs_chaos" | "last_marble_standing" | "comeback_machine"
      | "impossible_gate" | "one_life_challenge",
  premise: string,               // 1-line hook premise
  curiosityQuestion: string,     // e.g. "Can speed beat exponential growth?"
  openingHook: {
    style: "simple_competition" | "unexpected_mechanics" | "direct_prediction",
    headline: string,            // e.g. "1 BALL vs 36 BALLS"
    subline: string,             // e.g. "One ball multiplies. The others never stop."
    firstFrameAction: string     // Immediate action cue for t=0..1s
  },
  competitors: [
    {
      id: string,                // e.g. "left" | "right" | "team_a"
      label: string,             // Short mobile-readable label
      color: string,             // Hex color (WCAG/palette safe)
      initialCount: number,
      radius: number,
      mass: number,
      speedMultiplier: number,
      abilities: string[]        // e.g. ["multiply_on_hit", "shield", "comeback_boost", "one_life"]
    }
  ],
  rules: {
    durationProfile: "QUICK" | "STANDARD" | "EXTENDED",
    targetDurationSeconds: number,
    winCondition: "highest_count" | "first_to_finish" | "last_standing" | "score_threshold",
    maxEntities: number,         // Hard cap for stability (e.g. 240)
    gravityMode: "normal" | "alternating" | "chaos",
    gateMode: "standard" | "narrowing" | "breakable",
    comebackThreshold: number | null
  },
  payoff: {
    revealStyle: string,
    replayPrompt: string,        // Pinned-comment / loop cue
    loopTransition: string
  },
  seed: number
}
```

---

## 2. SimulationEvent (extends `GameAdapter.AUDIO_EVENT_TYPES`)
Existing `GameAdapter.AUDIO_EVENT_TYPES`:
`Set(['bounce', 'gate', 'multiplication', 'tally', 'finish', 'tension', 'intro', 'lead'])`

Every event pushed to `this.events` in `games/marble-lab/` MUST include:
```js
{
  id: string,                    // Unique deterministic id, e.g. "evt_000142"
  type: string,                  // One of AUDIO_EVENT_TYPES or rich semantic type:
                                 // "bounce" | "gate" | "multiplication" | "tally" | "finish"
                                 // | "tension" | "intro" | "lead"
                                 // | "shield_block" | "elimination" | "comeback_trigger"
                                 // | "gravity_shift" | "near_miss" | "barrier_break"
  time: number,                  // Simulation timestamp in seconds (simTime)
  frame: number,                 // Frame index
  teamId: string | null,         // Competitor id ("left", "right", etc.)
  x: number,                     // Canvas X (0..1080)
  y: number,                     // Canvas Y (0..1920)
  intensity: number,             // Normalized 0.0 .. 1.0
  lane: "left" | "right" | "center",
  data: object                   // Optional payload (delta, count, leader, remaining, etc.)
}
```
Note: `getAudioEvents()` in `MarbleLabAdapter` may map rich semantic events (`shield_block`, `elimination`, `comeback_trigger`, `gravity_shift`, `barrier_break`) or `AudioDirector` can consume `getEvents()` directly while keeping `getAudioEvents()` backward-compatible with `AudioSynthesizer`/`PremiumAudio`.

---

## 3. NarrativePlan (`core/narrative/narrative-director.js`)
```js
{
  conceptId: string,
  durationSeconds: number,
  beats: [
    {
      beatType: "stop_scroll" | "establish_challenge" | "first_payoff"
              | "escalation" | "tension" | "payoff_loop",
      startTime: number,
      endTime: number,
      anchorEventId: string | null,
      headline: string | null,
      summary: string,
      intensity: number          // 0.0 .. 1.0
    }
  ],
  deadZones: [
    { startTime: number, endTime: number, reason: "low_activity" | "suspense_pause", recommendedSpeed: number }
  ],
  leadChanges: number,
  winner: string | null,
  replayScore: number,           // 0 .. 100
  verifiedTruth: true            // Derived strictly from actual SimulationEvent[]
}
```

---

## 4. CameraDirective & VisualFXDirective (`core/visual/*`)
```js
// CameraDirective
{
  time: number,
  panX: number,                  // Target offset px
  panY: number,                  // Target offset px
  zoom: number,                  // 1.0 .. 1.25
  shake: number,                 // 0.0 .. 1.0
  focusTeam: string | null,
  reason: string
}

// VisualFXDirective
{
  type: "burst" | "flash" | "shockwave" | "trail" | "shield_pulse" | "floating_text",
  x: number,
  y: number,
  color: string,
  intensity: number,
  text: string | null
}
```

---

## 5. AudioDirective (`core/audio/audio-director.js`)
```js
{
  time: number,
  cue: "click" | "rise_tone" | "barrier_break" | "powerup" | "shield" | "elimination" | "tension_riser" | "payoff" | "intro_hit",
  lane: "left" | "right" | "center",
  intensity: number,
  pitchSemitones: number,
  duckMusicDb: number            // e.g. -6 for major cues
}
```

---

## 6. EditorialTimeline (`core/production/editorial-engine.js`)
```js
{
  conceptId: string,
  seed: number,
  totalSimSeconds: number,
  targetOutputSeconds: number,
  coverFrameSeconds: number,     // Dynamically selected peak-hook frame
  segments: [
    {
      simStart: number,
      simEnd: number,
      playbackRate: number,      // 1.0 normal, >1.0 speed-up dead zone, <1.0 slow-mo climax
      beatType: string
    }
  ],
  cameraMarkers: CameraDirective[],
  audioCues: AudioDirective[],
  captionOverlays: [
    { startTime: number, endTime: number, text: string, position: "top" | "center" | "bottom" }
  ],
  loopTransition: { enabled: boolean, fadeSeconds: number }
}
```

---

## 7. AnalyticsRecord (`core/analytics/analytics-engine.js`)
```js
{
  videoId: string,
  conceptId: string,
  series: string,
  mode: string,
  hookStyle: string,
  seed: number,
  publishedAt: string,
  window: "48h" | "7d" | "lifetime",
  metrics: {
    shownInFeed: number,
    stayedToWatch: number,       // 0.0 .. 1.0
    views: number,
    avgViewDurationSec: number,
    avgPercentageViewed: number, // can exceed 1.0 (100%+)
    subscribersGained: number,
    comments: number,
    shares: number,
    likes: number
  }
}
```
