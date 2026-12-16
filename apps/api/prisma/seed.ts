/**
 * `pnpm db:seed` entry point (configured in prisma.config.ts). Seeds the demo store;
 * see seed/seed-demo.ts for what is written. Safe to run more than once.
 */
import { config as loadEnv } from 'dotenv';
import { pino } from 'pino';

import { resolveEnvFiles } from '../src/config/env-files';
import { createPrismaClient } from '../src/database/prisma-client';
import { SeedEnvSchema } from '../src/database/seed-env';
import { seedDemo } from './seed/seed-demo';

async function main(): Promise<void> {
  const logger = pino({ name: 'seed' });
  loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
  const env = SeedEnvSchema.parse(process.env);

  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const created = await seedDemo({
      prisma,
      adminPassword: env.SEED_ADMIN_PASSWORD,
      shopperPassword: env.SEED_SHOPPER_PASSWORD,
    });
    logger.info({ created }, 'Demo data seeded (rows that already existed were left as they are)');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  pino({ name: 'seed' }).error(error instanceof Error ? error.message : error, 'Seed failed');
  process.exitCode = 1;
});
