# Building the next games on the same engine

The flagship is built so that a new game only has to supply **what is drawn and simulated** and
**how one video is planned**. Everything else is shared.

## What a new game gets for free

| Shared part | File | What it does |
|---|---|---|
| Plug-in registry | `core/engine/registry.js`, `games/*/manifest.js` | Discovery, the studio tabs, browser script loading (`npm run games:sync`) |
| Game contract | `core/contracts/game-adapter.js` | `step / render / getEvents / getResult / isFinished` |
| Video pipeline | `core/production/render-manager.js` | Headless Chrome → 1080×1920 at 60 fps frames → NVENC/x264, bundled font, audio mastering to -14 LUFS |
| Sound | `core/audio/audio-mixer.js` | Event-driven procedural SFX: bounce, gate, multiplication, intro, lead, tension (heartbeat), finish (fanfare), with ducking |
| Ideas | `core/ai-director/gemini-client.js` | Structured-JSON Gemini calls, model discovery, retries |
| Memory | `core/ai-director/idea-history.js` | Permanent `history.jsonl`, idea queue, pair records, novelty checks |
| Safety | `core/ai-director/content-policy.js` + `config/content-policy.json` | Blocked topics and terms, real-people switch, disclaimers |
| Variety | `core/ai-director/variation.js` + `config/palettes.json` | Rotating winners per rivalry, theme, palette and intro choices that avoid repeats |
| Factory loop | `scripts/production-worker.js` | Plan → verify → render → quality check → sidecar → Drive → history, plus heartbeat and Docker |

A new game adds:
1. `games/<game>/game-adapter.js`: simulation and canvas rendering behind the contract
2. `games/<game>/production/producer.js`: `plan({ seed })` returning `{ config, meta, record, expected, notes }`, and `verify(plan)`
3. `games/<game>/manifest.js`: `adapter`, `production`, `browserScripts`

Then `node scripts/production-worker.js --game <id>` runs it unattended, with the same history, policy, variety, upload and Docker setup.

**Pieces worth lifting out of the flagship when game #2 starts:**
- the marble sprite shading (`rendering/layers/balls.js`)
- shards and sparks (`layers/particles.js`)
- the theme variants (`rendering/themes.js`)
- the slow-motion video clock (`engine/simulation.js` `updateTimeScale`)
- the opening card (`layers/story.js`)

Move them to `core/render-kit/` at that point, shaped by what the second game actually needs, rather than guessing now.

## Game ideas that fit this engine and this audience

Each one keeps the formula that works (**a rivalry the viewer picks a side in, real physics as the referee, a clear finish**) but looks and plays completely differently.

### 1. Ring Escape (chosen as game #2 — full design: [docs/games/RING_ESCAPE.md](../games/RING_ESCAPE.md))
Marbles of two (or four) teams start inside nested rotating rings, each ring with a gap. A marble that escapes a ring splits in two, and the first team to get a marble out of the outermost ring wins.
- **Why:** rotating-ring escapes are among the most-watched satisfying physics formats on Shorts. Adding teams turns them into a rivalry, and the rings give a built-in progress bar.
- **Reuse:** marble physics and shading, team naming, winner rotation (balanced through ring speeds and gap sizes), the slow-motion finish.

### 2. Knockout Bracket
Eight teams (IPL franchises, cities, foods, superheroes…) play a fast bracket of short marble duels: quarter-finals, semis, final, in about 45 s.
- **Why:** a bracket is a story with built-in retention ("my team made the semis…") and gets eight fan bases interested in one video. Comments fill with "rigged" and "rematch".
- **Reuse:** the existing race lanes as the duel unit, the history (bracket results feed future rematches), the variety system.

### 3. Territory Paint (later)
Teams' marbles bounce around an arena and paint the cells they touch, and a live percentage decides the winner when time runs out.
- **Why:** very visual, readable at a glance, and easy to theme ("which colour takes over Mumbai?").

The existing prototypes (`mega-plinko`, `sumo-battle-royale`, `mob-multiplier-rush`) can be mined for parts, but none is a production-quality base yet.
