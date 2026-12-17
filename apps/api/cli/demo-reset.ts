/**
 * `pnpm --filter @dukkan/api demo:reset`: puts the demo store back as seeded, the same reset as
 * the admin's "Reset demo data" button (see src/ops/demo-reset.ts). Reads DATABASE_URL only.
 * Products whose text changed are left PENDING; `embed:backfill` or the next daily cron run
 * embeds them again.
 */
import { config as loadEnv } from 'dotenv';
import { pino } from 'pino';
import { z } from 'zod';

import { resolveEnvFiles } from '../src/config/env-files';
import { createPrismaClient } from '../src/database/prisma-client';
import { resetDemo } from '../src/ops/demo-reset';

const logger = pino({ name: 'demo-reset' });

const DemoResetCliEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

async function main(): Promise<void> {
  loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
  const env = DemoResetCliEnvSchema.parse(process.env);
  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const { reindexProductIds, ...result } = await resetDemo(prisma, new Date());
    logger.info(
      { ...result, leftPending: reindexProductIds.length },
      'Demo data reset; run embed:backfill to embed changed products now',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : error, 'Demo reset failed');
  process.exitCode = 1;
});
