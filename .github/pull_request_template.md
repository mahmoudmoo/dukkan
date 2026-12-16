## Summary

What this PR does and why, in 2–4 sentences. Closes DUK-XX.

## Changes

- Backend: …
- Web (store / admin): …
- Database / migrations: …
- Infra / CI: …

## Screenshots (required for any UI change)

| Prototype | Implementation (EN) | Implementation (AR / RTL) |
| --------- | ------------------- | ------------------------- |

## How to test

1. `pnpm i && pnpm db:up && pnpm dev`
2. Steps a reviewer can follow, with expected results.

## Tests added

- Unit: …
- Integration: …
- E2E (Playwright): …
- Coverage: api \_\_% · web \_\_%

## Security considerations

Auth/roles, ownership scoping, input validation, assistant safety, secrets, rate limits touched by this PR — or "None".

## Checklist

- [ ] Every item in the issue's Definition of Done is met
- [ ] CI is green (lint, typecheck, unit, integration, e2e, build, security)
- [ ] No `console.log`, commented-out code, `any` without reason, or TODO without a Linear issue
- [ ] Both languages (ar/en) and RTL checked for UI changes, desktop + 375 px
- [ ] Docs / README / .env.example updated if behaviour or config changed
