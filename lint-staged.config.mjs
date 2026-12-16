/**
 * Runs on staged files before every commit. ESLint runs from each workspace
 * root so it picks up that workspace's flat config.
 * @type {import('lint-staged').Configuration}
 */
const workspaces = ['apps/api', 'apps/web', 'packages/shared'];

const quote = (files) => files.map((f) => `"${f}"`).join(' ');

const config = {
  '*': (files) => `prettier --write --ignore-unknown ${quote(files)}`,
};

for (const ws of workspaces) {
  config[`${ws}/**/*.{ts,tsx}`] = (files) =>
    `pnpm --dir ${ws} exec eslint --max-warnings=0 --fix ${quote(files)}`;
}

export default config;
