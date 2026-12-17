import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkCommand, extractQuickStart } from './quick-start.mjs';

const README = `# Shop

## Quick start

Some words.

\`\`\`sh
pnpm install
cp .env.example .env
pnpm db:up          # comment after a command

# a full-line comment
pnpm --filter @dukkan/api embed:backfill
\`\`\`

\`\`\`sh
pnpm not-this-block
\`\`\`

## Scripts

\`\`\`sh
pnpm not-this-section
\`\`\`
`;

const repo = {
  rootScripts: new Set(['db:up', 'dev']),
  workspaces: new Map([['@dukkan/api', new Set(['embed:backfill'])]]),
  exists: (file) => file === '.env.example',
};

test('reads only the first sh block of the Quick start section, without comments', () => {
  assert.deepEqual(extractQuickStart(README), [
    'pnpm install',
    'cp .env.example .env',
    'pnpm db:up',
    'pnpm --filter @dukkan/api embed:backfill',
  ]);
});

test('refuses a README without the section or its block', () => {
  assert.throws(() => extractQuickStart('# Shop\n\n## Setup\n'), /no "## Quick start" section/);
  assert.throws(
    () => extractQuickStart('# Shop\n\n## Quick start\n\nNothing.\n'),
    /no ```sh block/,
  );
});

test('accepts commands that name what exists', () => {
  for (const command of extractQuickStart(README)) {
    assert.equal(checkCommand(command, repo), null, command);
  }
  assert.equal(checkCommand('corepack enable', repo), null);
});

test('names what is missing', () => {
  assert.match(checkCommand('pnpm db:gone', repo), /no "db:gone" script/);
  assert.match(
    checkCommand('pnpm --filter @dukkan/web dev', repo),
    /no workspace called @dukkan\/web/,
  );
  assert.match(checkCommand('pnpm --filter @dukkan/api gone', repo), /has no "gone" script/);
  assert.match(checkCommand('cp .env.sample .env', repo), /\.env\.sample does not exist/);
  assert.match(checkCommand('cp .env.example', repo), /source and a target/);
  assert.match(checkCommand('docker compose up', repo), /not a command the quick start knows/);
});

test("the repo's own README passes the dry run", () => {
  const script = fileURLToPath(new URL('./quick-start.mjs', import.meta.url));
  const output = execFileSync(process.execPath, [script, '--dry-run'], { encoding: 'utf8' });
  assert.match(output, /all runnable/);
});
