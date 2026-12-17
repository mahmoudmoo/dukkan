import { DailyCronRepository } from './daily-cron.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const pendingAssistantAction = { updateMany: jest.fn().mockResolvedValue({ count: 2 }) };
  const cart = { deleteMany: jest.fn().mockResolvedValue({ count: 3 }) };
  const assistantConversation = { deleteMany: jest.fn().mockResolvedValue({ count: 4 }) };
  const searchLog = { deleteMany: jest.fn().mockResolvedValue({ count: 5 }) };
  const prisma = { pendingAssistantAction, cart, assistantConversation, searchLog };
  return {
    repository: new DailyCronRepository(prisma as unknown as PrismaService),
    pendingAssistantAction,
    cart,
    assistantConversation,
    searchLog,
  };
}

const now = new Date('2026-12-17T03:00:00.000Z');
const cutoff = new Date('2026-11-17T03:00:00.000Z');

describe('DailyCronRepository (unit)', () => {
  it('expires only PENDING proposals whose time ran out', async () => {
    const { repository, pendingAssistantAction } = setup();

    await expect(repository.expirePendingActions(now)).resolves.toBe(2);
    expect(pendingAssistantAction.updateMany).toHaveBeenCalledWith({
      where: { status: 'PENDING', expiresAt: { lt: now } },
      data: { status: 'EXPIRED', resolvedAt: now },
    });
  });

  it('deletes guest carts only, strictly older than the cutoff', async () => {
    const { repository, cart } = setup();

    await expect(repository.deleteIdleGuestCarts(cutoff)).resolves.toBe(3);
    expect(cart.deleteMany).toHaveBeenCalledWith({
      where: { userId: null, updatedAt: { lt: cutoff } },
    });
  });

  it('deletes conversations idle since before the cutoff', async () => {
    const { repository, assistantConversation } = setup();

    await expect(repository.deleteIdleConversations(cutoff)).resolves.toBe(4);
    expect(assistantConversation.deleteMany).toHaveBeenCalledWith({
      where: { updatedAt: { lt: cutoff } },
    });
  });

  it('deletes search log rows created before the cutoff', async () => {
    const { repository, searchLog } = setup();

    await expect(repository.deleteSearchLogsBefore(cutoff)).resolves.toBe(5);
    expect(searchLog.deleteMany).toHaveBeenCalledWith({ where: { createdAt: { lt: cutoff } } });
  });
});
