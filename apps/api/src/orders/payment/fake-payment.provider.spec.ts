import { TEST_CARDS, type TestCard } from '@dukkan/shared';

import { Clock } from '../../common/time/clock';
import { cardBrandOf, FakePaymentProvider } from './fake-payment.provider';

const NOW = new Date('2026-12-17T10:00:00Z');
const clock = new Clock();
jest.spyOn(clock, 'now').mockReturnValue(NOW);
const card = (change: Partial<TestCard> = {}): TestCard => ({
  cardNumber: TEST_CARDS.approved,
  expMonth: 12,
  expYear: 2030,
  cvc: '123',
  ...change,
});
const charge = (c: TestCard) =>
  new FakePaymentProvider(clock).charge({ amountEgp: 500, card: c, idempotencyKey: 'k' });

describe('FakePaymentProvider (unit)', () => {
  it('approves the approved test card and keeps only its brand and last 4 digits', async () => {
    const result = await charge(card());
    expect(result).toEqual({
      status: 'succeeded',
      reference: expect.stringMatching(/^fake_ch_[0-9a-f]{24}$/) as unknown,
      cardBrand: 'visa',
      cardLast4: '4242',
    });
    expect(JSON.stringify(result)).not.toContain(TEST_CARDS.approved);
  });

  it('gives every charge its own reference', async () => {
    const [a, b] = await Promise.all([charge(card()), charge(card())]);
    expect(a).not.toEqual(b);
  });

  it('declines the declined test card', async () => {
    await expect(charge(card({ cardNumber: TEST_CARDS.declined }))).resolves.toEqual({
      status: 'declined',
      reason: 'card_declined',
    });
  });

  it('declines any other number, so a real card never goes anywhere', async () => {
    await expect(charge(card({ cardNumber: '5555555555554444' }))).resolves.toEqual({
      status: 'declined',
      reason: 'unknown_test_card',
    });
  });

  it('declines an expired card and accepts one that expires this month', async () => {
    await expect(charge(card({ expMonth: 11, expYear: 2026 }))).resolves.toEqual({
      status: 'declined',
      reason: 'expired_card',
    });
    await expect(charge(card({ expMonth: 12, expYear: 2026 }))).resolves.toMatchObject({
      status: 'succeeded',
    });
  });
});

describe('cardBrandOf', () => {
  it.each([
    ['4242424242424242', 'visa'],
    ['5555555555554444', 'mastercard'],
    ['2223003122003222', 'mastercard'],
    ['378282246310005', 'amex'],
    ['6011111111111117', 'card'],
  ])('%s is %s', (number, brand) => {
    expect(cardBrandOf(number)).toBe(brand);
  });
});
