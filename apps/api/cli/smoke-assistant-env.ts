import { config as loadEnv } from 'dotenv';

import { resolveEnvFiles } from '../src/config/env-files';

/**
 * Environment for `smoke-assistant.ts`. ConfigModule validates `process.env` as soon as AppModule
 * is imported, so this must be imported first. It loads apps/api/.env and forces the real model
 * (outside production the default is the offline demo model). Only errors are logged, so the
 * conversations stay readable.
 */
loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
process.env.AI_PROVIDER = 'gemini';
process.env.LOG_LEVEL ??= 'error';

if ((process.env.GEMINI_API_KEY ?? '').trim() === '') {
  process.stderr.write(
    'smoke-assistant: GEMINI_API_KEY is not set (environment or apps/api/.env)\n',
  );
  process.exit(1);
}

export {};
