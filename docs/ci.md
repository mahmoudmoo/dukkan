# CI and branch protection

Every pull request and every push to `main` runs the pipeline below (Engineering Standards §8). All
jobs are required status checks on `main`, so nothing merges unless every gate is green.

## Workflows

| Workflow                                                  | Job           | What it proves                                                                                                                                                                                          | Run locally                                                                  |
| --------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [`ci.yml`](../.github/workflows/ci.yml)                   | `setup`       | Lockfile installs cleanly; every README Quick start command names a real script or file (dry run); warms the pnpm store cache                                                                           | `pnpm quickstart --dry-run`                                                  |
|                                                           | `links`       | Every relative link and `#anchor` in the Markdown files resolves (lychee, offline, `lychee.toml`)                                                                                                       | —                                                                            |
|                                                           | `lint`        | ESLint (`--max-warnings=0`), Prettier, no-real-AI guard, i18n key parity of the web messages                                                                                                            | `pnpm lint`                                                                  |
|                                                           | `typecheck`   | `tsc --noEmit` in every TS workspace                                                                                                                                                                    | `pnpm typecheck`                                                             |
|                                                           | `unit`        | Jest/Vitest with coverage gates (api ≥ 85 % lines / 80 % branches, web ≥ 80 % lines); coverage summary + artifact                                                                                       | `pnpm test`                                                                  |
|                                                           | `integration` | API integration tests against Postgres 16 + pgvector (Testcontainers, `pgvector/pgvector:pg16`)                                                                                                         | `pnpm test:integration`                                                      |
|                                                           | `e2e`         | Playwright journeys (ar + en, desktop + 375 px) against the real API, web app and a pgvector Postgres service; report and traces uploaded on failure                                                    | `pnpm test:e2e`                                                              |
|                                                           | `build`       | Production builds of shared, api and web                                                                                                                                                                | `pnpm build`                                                                 |
|                                                           | `security`    | `pnpm audit --audit-level=high` and a gitleaks scan of the commits the PR adds                                                                                                                          | `pnpm audit --audit-level=high`                                              |
| [`codeql.yml`](../.github/workflows/codeql.yml)           | `codeql`      | CodeQL `security-extended` queries on JS/TS (also weekly)                                                                                                                                               | —                                                                            |
| [`pr-title.yml`](../.github/workflows/pr-title.yml)       | `pr-title`    | PR title is a Conventional Commit with an allowed scope and ends with `[DUK-n]` (squash merges use it as the commit)                                                                                    | —                                                                            |
| [`docs-media.yml`](../.github/workflows/docs-media.yml)   | `capture`     | README screenshots (ar + en, desktop + 375 px) and the demo GIF (≤ 5 MB) from the production builds; uploaded as an artifact (on demand, and on PRs that change `apps/e2e/media`; not a required check) | `MEDIA=1 pnpm --filter @dukkan/e2e exec playwright test --project 'media-*'` |
| [`secret-scan.yml`](../.github/workflows/secret-scan.yml) | `gitleaks`    | gitleaks over every commit in the history (weekly and on demand; not a PR check)                                                                                                                        | —                                                                            |

Shared setup lives in the composite action [`setup-workspace`](../.github/actions/setup-workspace/action.yml):
pnpm (version from `packageManager`) and Node from `.nvmrc`, the pnpm store cache, a frozen-lockfile
install and a per-job Turborepo cache.

Integration tests need Docker. Locally that is Docker Desktop or any running daemon; CI uses the one on
`ubuntu-latest`.

### Hardening

- **Least privilege:** every workflow defaults to `contents: read`; only `security`
  (`pull-requests: read`, for gitleaks) and `codeql` (`security-events: write`) widen it, per job.
- **Pinned actions:** third-party actions are pinned by full commit SHA with the tag in a comment.
  Dependabot (`github-actions` ecosystem) bumps both.
- **Concurrency:** a new push to a PR cancels its outdated run; runs on `main` are never cancelled.
- **No secrets in PR CI:** fork and Dependabot runs get a read-only token, and tests use
  `AI_PROVIDER=fake`.

### Dependabot

Dependabot PRs run the same `ci.yml` and `codeql.yml` (they are ordinary `pull_request` events).
`pr-title` passes them through: they carry the `dependencies` label and have no Linear issue.

## Branch protection on `main`

Applied with the GitHub REST API (`gh` must be authenticated as a repo admin):

- Required status checks — every CI job, `codeql` and `pr-title` — all reported by the GitHub Actions
  app (`app_id` 15368), so another integration can't satisfy them with a spoofed status.
  `setup` is required too: when it fails, the jobs that need it are _skipped_, and GitHub counts a
  skipped required check as passing.
- Every change goes through a pull request.
- Branch must be up to date with `main` before merging (`strict`).
- Linear history, no force pushes, no deletions, enforced for admins as well.
- Repository settings: squash merge only, delete the branch after merge.

```sh
gh api --method PUT repos/mahmoudmoo/dukkan/branches/main/protection --input - <<'JSON'
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      { "context": "setup", "app_id": 15368 },
      { "context": "links", "app_id": 15368 },
      { "context": "lint", "app_id": 15368 },
      { "context": "typecheck", "app_id": 15368 },
      { "context": "unit", "app_id": 15368 },
      { "context": "integration", "app_id": 15368 },
      { "context": "e2e", "app_id": 15368 },
      { "context": "build", "app_id": 15368 },
      { "context": "security", "app_id": 15368 },
      { "context": "codeql", "app_id": 15368 },
      { "context": "pr-title", "app_id": 15368 }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON

gh api --method PATCH repos/mahmoudmoo/dukkan \
  -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
  -F delete_branch_on_merge=true
```

`required_pull_request_reviews` with zero approvals means every change reaches `main` through a pull
request, without needing a second reviewer that a one-person project doesn't have.

Check what is active:

```sh
gh api repos/mahmoudmoo/dukkan/branches/main/protection \
  --jq '{checks: [.required_status_checks.checks[].context], strict: .required_status_checks.strict,
         admins: .enforce_admins.enabled, linear: .required_linear_history.enabled,
         force_push: .allow_force_pushes.enabled, deletions: .allow_deletions.enabled}'
```

When a job is added, renamed or removed, update this list in the same PR — a required check that no
workflow reports blocks every merge.

## Proving the gates fail

Each gate was shown to turn CI red on the DUK-2 pull request (#2) with a temporary change that was
reverted before merge:

| Gate              | Temporary change                                                          | Red job    | Run                                                                          |
| ----------------- | ------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------- |
| Lint              | an unused variable in `apps/api/gate-proof.mjs` (ESLint `no-unused-vars`) | `lint`     | [49862251128](https://github.com/mahmoudmoo/dukkan/actions/runs/49862251128) |
| Failing unit test | `apps/api/src/gate-proof.spec.ts` expecting `1 + 1` to be `3`             | `unit`     | [49862591770](https://github.com/mahmoudmoo/dukkan/actions/runs/49862591770) |
| PR title          | PR title without `[DUK-n]`                                                | `pr-title` | [49862889077](https://github.com/mahmoudmoo/dukkan/actions/runs/49862889077) |

With the changes removed and the title restored, every job went green again
([CI 49862910352](https://github.com/mahmoudmoo/dukkan/actions/runs/49862910352),
[PR title 49863065224](https://github.com/mahmoudmoo/dukkan/actions/runs/49863065224)).
