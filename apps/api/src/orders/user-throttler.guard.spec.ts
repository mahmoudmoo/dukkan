import { UserThrottlerGuard } from './user-throttler.guard';

/** Exposes the protected tracker for the test. */
class TestGuard extends UserThrottlerGuard {
  tracker(req: Record<string, unknown>): Promise<string> {
    return this.getTracker(req);
  }
}

describe('UserThrottlerGuard (unit)', () => {
  const guard = new TestGuard({ throttlers: [] }, { increment: jest.fn() }, {
    getAllAndOverride: jest.fn(),
  } as never);

  it('counts per signed-in user', async () => {
    await expect(
      guard.tracker({ principal: { userId: 'u1', role: 'CUSTOMER' }, ip: '1.2.3.4' }),
    ).resolves.toBe('user:u1');
  });

  it('falls back to the IP without a session', async () => {
    await expect(guard.tracker({ ip: '1.2.3.4' })).resolves.toBe('ip:1.2.3.4');
    await expect(guard.tracker({})).resolves.toBe('ip:unknown');
  });
});
