---
name: ponytail
description: Minimal-code senior dev discipline inspired by @dietrichgebert/ponytail. Prefer native browser APIs, standard JS/TS, and existing helpers over unnecessary wrappers or dependencies, while preserving all validation, security, and accessibility.
---

# Ponytail — Minimal Code Discipline

Apply these rules whenever editing, adding, or reviewing code in IRONHOUSE:

1. **Best code is the code you never wrote.** Delete dead code, orphan files, unused exports, and stale comments before adding new lines.
2. **10 lines > 100 lines.** If a native browser API (`URLSearchParams`, `Intl`, `AbortController`, `IntersectionObserver`, `<input capture="environment">`, `crypto.randomUUID()`), standard JS/TS, or an existing helper already solves it, use that instead of adding a wrapper or dependency.
3. **Never cut safety.** Keep `EXERCISE_ID_RE`, `plainText()`, verified-email `bootstrapMember` checks, CORS/CSP, rate limits, `bodyLimit`, and server-side macro/1RM recomputation intact.
4. **No premature abstractions.** Don't invent generic factories, config objects, or multi-layer wrappers for a single call site.
5. **Final review checklist (`/ponytail-review`):**
   - Inspect `git diff` for unnecessary code, duplicated logic, or leftover debug logs.
   - Verify no new unused imports/files or unrequested dependencies were introduced.
   - Run `npm run review` and resolve every failure before finishing.
