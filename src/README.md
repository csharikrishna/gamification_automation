# `src/` — Backward-Compatibility Re-Export Shims

Thin compatibility shims delegating to canonical modules in `core/`, `games/`, and `orchestrator/` so older scripts, configs, and browser studio callers continue working without code duplication.

**Do not add new business logic here.** Add new shared systems to [core/](../core/README.md) and new games to [games/](../games/README.md).
