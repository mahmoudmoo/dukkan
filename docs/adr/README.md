# Architecture Decision Records

One file per decision that is expensive to reverse: `NNNN-short-title.md`, numbered in order,
never renumbered. A superseded ADR stays in place with its status changed to
`Superseded by NNNN`.

Template:

```md
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN
- Date: YYYY-MM-DD

## Context

## Decision

## Consequences
```

| ADR                                                | Decision                                           |
| -------------------------------------------------- | -------------------------------------------------- |
| [0001](0001-monorepo-and-stack.md)                 | Monorepo and stack reused from Mawid               |
| [0002](0002-bundle-api-function-for-vercel.md)     | Bundle the API's Vercel function with esbuild      |
| [0003](0003-cookie-sessions-and-google-sign-in.md) | Cookie sessions, Google sign-in and admin by email |
| [0004](0004-payment.md)                            | Payment: a fake test card behind a provider        |
