import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { E2E } from '../env';

const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));

/**
 * Brings the disposable test database to the committed schema and the demo store, using the
 * same `migrate deploy`, idempotent seed and embedding backfill every environment uses
 * (apps/api), the backfill with the deterministic fake embeddings so search can match by
 * meaning. All three are safe to repeat, so local reruns need no teardown.
 */
export default function globalSetup(): void {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: E2E.databaseUrl,
    SEED_ADMIN_PASSWORD: E2E.adminPassword,
    SEED_SHOPPER_PASSWORD: E2E.shopperPassword,
    NODE_ENV: 'test',
    EMBEDDING_PROVIDER: 'fake',
  };
  delete env.DIRECT_URL;

  for (const script of ['db:migrate', 'db:seed', 'embed:backfill']) {
    try {
      execFileSync('pnpm', ['--filter', '@dukkan/api', script], {
        cwd: repoRoot,
        env,
        stdio: 'pipe',
        shell: process.platform === 'win32',
      });
    } catch (error) {
      const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? '';
      throw new Error(
        `E2E database setup failed at "${script}". Is Postgres up? Run \`pnpm db:test:up\` ` +
          `(or set E2E_DATABASE_URL).\n${stderr}`,
        { cause: error },
      );
    }
  }
}
