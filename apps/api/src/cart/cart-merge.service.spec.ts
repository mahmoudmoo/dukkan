import { NoopCartMergeService } from './cart-merge.service';

describe('NoopCartMergeService', () => {
  it('resolves without doing anything until carts exist', async () => {
    await expect(new NoopCartMergeService().mergeGuestCart()).resolves.toBeUndefined();
  });
});
