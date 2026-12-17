# Security Policy

## Supported Versions

Security fixes are applied to the `main` branch (`2.5.x`).

| Version | Supported |
|---|---|
| `main` (`2.5.x`) | Yes |
| Older commits / tags | No |

## Reporting a Vulnerability

If you discover a security vulnerability (for example: credential exposure, path traversal in the Studio HTTP server, command injection in FFmpeg/render wrappers, or bypass of approval/publishing gates):

1. **Do not** open a public GitHub issue with exploit details or secret values.
2. Report it privately to the repository maintainer (`@csharikrishna`) via GitHub Private Vulnerability Reporting (Security Advisories) or direct maintainer contact.
3. Include affected file paths, reproduction steps, and potential impact.

## Security Architecture & Boundaries

- **Credentials & Secrets**: Live API keys (`GEMINI_API_KEY`, `YOUTUBE_*`, `GOOGLE_*`) belong exclusively in local `.env` (git-ignored). Never commit `.env`, `storage/`, or `data/`.
- **Local Studio Server (`core/production/studio-http.js`)**: Enforces `127.0.0.1`/`localhost` host binding, cross-site POST rejection (`sec-fetch-site`), symlink-alias rejection, and an explicit file allowlist derived from `index.html`.
- **Publishing & Approval Gates**: Verified by `npm run test:approval` (`test/approval_security.test.js`). Live publishing requires explicit configuration and never triggers automatically from test or qualification scripts.
- **Dependency Hygiene**: Production runtime depends only on `puppeteer-core` and Node.js built-ins. CI runs `npm audit --audit-level=high`.
