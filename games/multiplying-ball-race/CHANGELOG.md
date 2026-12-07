# Multiplying Ball Race — changelog

## 1.0.0 — 2026-11-23 (locked)

First locked release, built for unattended Shorts/Reels production.

- **Story layer:** VS / question opening card, lane names, lead-change narration, LAST GATE call, WINNER label, end card with a follow call-to-action and optional channel handle.
- **Climax:** slow motion with camera push-in and a heartbeat on the last gate; separate simulation and video clocks.
- **Scale:** up to 100 starting marbles per team, every one simulated (staggered rack for big teams); counts capped near 190.
- **Determinism:** arithmetic-and-sqrt-only physics (`DetMath`), so Node planning and Chrome rendering always agree on the winner.
- **Production:** idea cleaning and repair, Gemini prompt and schema, procedural fallback ideas, and a balancer that lands a chosen winner and race shape (photo finish, comeback, back-and-forth) naturally.
- **Look:** generated colour schemes (any hue, dark or light) on top of 6 audited named themes; 16 team colours with spacing rules.
- **Audio:** intro impact, lead cue, final-gate chime and heartbeat events; mastered to about -14 LUFS.
- **Encoding (shared render manager):** x264 CRF 20 with BT.709 colour, about 17 MB per video.
