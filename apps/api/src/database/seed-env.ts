import { z } from 'zod';

const demoPassword = (name: string) => z.string().min(12, `${name} must be at least 12 characters`);

/** Environment the demo seed (`pnpm db:seed`) needs. Validated before anything is written. */
export const SeedEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Required and never defaulted in code: a demo account with a password written in the
  // repository would be an open door on any deployed database seeded with it.
  SEED_ADMIN_PASSWORD: demoPassword('SEED_ADMIN_PASSWORD'),
  SEED_SHOPPER_PASSWORD: demoPassword('SEED_SHOPPER_PASSWORD'),
});

export type SeedEnv = z.infer<typeof SeedEnvSchema>;
