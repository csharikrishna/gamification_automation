# Repository maintenance and release discipline

This maintenance branch changes infrastructure, not game physics, creative features, production thresholds or publication behavior. The locked game is immutable. Keep unrelated PR #13 separate until it can be integrated against the qualified maintenance baseline.

## Fresh checkout

Node 22.16+ (latest patched Node 22), Git, FFmpeg/FFprobe and Chrome/Chromium are required. Python 3 is needed for portable review archives. Use the checked-in lockfile with npm ci. Set CHROME_BIN before launching Node if Chrome is installed outside the shared discovery locations. No Gemini or publishing credentials are needed for tests.

Run:

    npm ci
    npm run check:repo
    npm run audit:dependencies
    npm run test:core
    npm run test:games
    npm run test:marble-lab
    npm run test:subsystems
    npm run qualify

The qualification harness writes an immutable per-run directory under output/qualification/ and a replaceable latest summary at output/qualification_report.json. Other output files are not deleted. A summary is usable by the production orchestrator only for the matching clean source commit/tree. The 12 gates measure locked-game engineering behavior, not audience retention, subjective sound or all production failure modes. Real media release review still requires the native Marble Lab release verifier and matched artifacts.

## Required GitHub settings (maintainer)

A workflow and CODEOWNERS file alone do not protect main. In Settings → Rules → Rulesets, add a branch ruleset targeting main; require PRs and successful named checks, prohibit force pushes and deletion. Require the three CI jobs (Repo Integrity, Security & Core Suites; Marble Lab & Subsystem Suites; Native Render Qualification) after their first successful execution; require the branch to be up to date before merge. Review bypass access and approval requirements so a sole maintainer is not locked out. Alternatively use classic branch protection. These are GitHub administrative settings, not changes a source commit can enforce; verify the active ruleset in GitHub.

## Component ownership

- Shared core modules do not directly import game directories, CLI scripts or src compatibility shims. Existing game-specific production policies use the registry's restricted loader. Retain the old HTTP shim for existing callers.
- The static component inventory is advisory. It recognizes legacy CLI, Docker, literal worker and registered policy paths, and documented compatibility roots; arbitrary dynamic calls and external consumers still require review. Never delete modules solely from static classifications.
- The locked game's 1,126-line simulation is excluded from refactoring because its files and golden results are fingerprinted.
- Historical Git links were removed from the current tree, preserving their commit references in UPSTREAM_REFERENCES.md. Do not remove vendored source or change the locked game just to reduce line counts.

## Qualification boundary

GitHub CI exercises unit/integration suites and a fresh CPU-capable reference render with browser/Node parity. It does not certify Windows GPU performance, eight Marble Lab A/B renders, subjective audiovisual quality, or real audience behavior. Run native review before merging creative changes. Keep local outputs, credentials and SQLite data ignored.
