# IRONHOUSE — Agent Instructions (Antigravity & TRAE)

## Minimal Code Discipline (Ponytail)
If a job can be done cleanly in 10 lines using native browser APIs, standard library features, or existing helpers, do NOT write 100 lines of wrappers, abstractions, or extra dependencies.
- Prefer direct, small, single-purpose functions over speculative abstractions.
- Reuse existing helpers in `src/client/core.tsx`, `src/client/floorState.ts`, `src/worker/db.ts`, `src/worker/diet.ts`, and `src/worker/ai.ts`.
- Never cut validation, error handling, security, or accessibility to make code shorter.

## Non-Negotiable Security Rules
Never weaken, remove, or bypass:
- `EXERCISE_ID_RE` validation on workout exercise IDs (`src/worker/app.ts`, `src/client/ai.ts`)
- `plainText()` sanitization on free-text inputs stored in D1
- `bootstrapMember` verified-email / admin checks
- CORS origin allowlist & CSP / `Permissions-Policy` headers
- Per-IP, per-user, and per-member daily (`ai_usage`) rate limits
- `16 * 1024` `bodyLimit` on non-AI `/api/*` routes (and `2.5 MB` cap on `/api/ai/*`)
- Server-side recomputation of PRs / 1RM / diet macros (never trust client totals)
- Zero PII or secrets in `localStorage`, `sessionStorage`, or `.env` (`VITE_*`)

## Graphify Knowledge Graph
Before exploring raw files or refactoring across modules, read `graphify-out/GRAPH_REPORT.md` (if present). After committing or finishing structural refactors, the post-commit hook rebuilds the AST graph automatically (or run `python -m graphify update .`).

## Mandatory Final Self-Review Gate
Before finishing any coding task:
1. Review `git diff` with minimal-code discipline (`/ponytail-review`).
2. Run `npm run review` and fix all reported type, dead-code, test, or security issues.
3. Confirm `npm run build` succeeds when client or worker code changed.
4. Do NOT run `wrangler deploy` unless the user explicitly asks to deploy.

## Optional High-Level AI Repo Audit
For visual architecture, dependency, and security reports after pushing major changes, run [Repolyze](https://github.com/MxCorpIn/Repolyze) against `https://github.com/pratikyeokar8b40/gym_tracker`.
