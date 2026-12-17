/**
 * Conventional Commits, enforced by the Husky commit-msg hook.
 * Scopes are the areas from Engineering Standards §4: `repo` covers root tooling and shared config,
 * `db` the Prisma schema and migrations, `ai` the model/embedding providers, `search` semantic search,
 * `assistant` the shopping assistant, `deploy` the Vercel/Neon deployment, `ops` running the store
 * (the daily cron, demo reset, security hardening). Dependabot's `deps` scope
 * is allowed too.
 * @type {import('@commitlint/types').UserConfig}
 */
const config = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        'api',
        'web',
        'db',
        'ai',
        'search',
        'assistant',
        'auth',
        'cart',
        'orders',
        'admin',
        'ci',
        'deploy',
        'docs',
        'repo',
        'deps',
        'ops',
      ],
    ],
  },
};

export default config;
