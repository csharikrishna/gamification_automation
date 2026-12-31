# Changelog

All notable repository-wide changes to **Burstpoint** are documented here.
The locked flagship game keeps its own changelog at [games/multiplying-ball-race/CHANGELOG.md](games/multiplying-ball-race/CHANGELOG.md).

## [2.5.0] — Current `main` baseline (`b95cd54`)
### Added
- Mixed-duration vertical batch production (`npm run batch:mixed`) with deterministic scheduling, replay-grounded scripts/SRT, opening covers, and local posting kits.
- Permanent video identity & register (`core/production/video-identity.js`, `video-register.js`, `video-stamp.js`) plus Omnipost handoff (`scripts/omnipost.js`).
- Genre analytics, performance-weighted rotation, and continuous production (`scripts/analytics-report.js`, `scripts/produce-continuous.js`).
- Immersive procedural scoring, true-peak guard (`core/audio/immersive-master.js`), and classic master peak guards.
- Marble Lab V4 reactive machines, Story-First presentation, and V5 `factory_run` course experience (8 modes / 9 playable experiences).
- Repository hygiene checks (`npm run check:repo`), component inventory (`scripts/audit-components.js`), and 3-job GitHub Actions CI.

### Removed
- Legacy standalone `generate`, `batch`, and `daily` pipelines without permanent video IDs.
- Orphaned nested Git links (preserved historically in [docs/architecture/UPSTREAM_REFERENCES.md](docs/architecture/UPSTREAM_REFERENCES.md)).
