import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { testDatabaseUrl } from './db';

/**
 * Environment for the full-app integration tests (test/app.int-spec.ts and every later feature
 * suite). `ConfigModule.forRoot()` validates `process.env` as soon as AppModule is imported, so
 * these must be set by a module imported before it (not in beforeAll). DATABASE_URL points at the
 * throwaway database started by global-setup.ts, so `/health/ready` exercises a real Postgres.
 */
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000, https://dukkan-web-*-mahmoud-ashraf2.vercel.app';
process.env.APP_VERSION = 'int-test-sha';
process.env.DATABASE_URL = testDatabaseUrl();
// Test-only signing key (never a deployed value) and the one account promoted to ADMIN.
process.env.JWT_ACCESS_SECRET = 'integration-tests-only-jwt-secret-0123456789';
process.env.ADMIN_EMAILS = 'owner@dukkan.test';
// Test-only bearer token for the daily cron (never a deployed value).
process.env.CRON_SECRET = 'integration-tests-only-cron-secret-0123456789';
// Uploaded images go to the fake local store (NODE_ENV=test), in a throwaway dir per Jest worker.
process.env.BLOB_LOCAL_DIR = join(tmpdir(), `dukkan-int-uploads-${process.pid}`);

export {};
