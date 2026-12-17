import { orderRecord, summaryRecord } from '../../test/fixtures/order-records';
import {
  toAdminOrderSummary,
  toCheckoutResult,
  toOrderDetail,
  toOrderSummary,
} from './order-mappers';

describe('order mappers (unit)', () => {
  it('answers a checkout with the id, number, status and total only', () => {
    expect(toCheckoutResult(orderRecord())).toEqual({
      orderId: 'order1aaaaaaaaaaaaaaaaaaaa',
      number: 'DK-1001',
      status: 'NEW',
      totalEgp: 1000,
    });
  });

  it('counts units across lines in a summary', () => {
    expect(toOrderSummary(summaryRecord())).toEqual({
      id: 'order1aaaaaaaaaaaaaaaaaaaa',
      number: 'DK-1001',
      status: 'NEW',
      paymentStatus: 'PAID',
      totalEgp: 1000,
      itemCount: 3,
      createdAt: '2026-12-17T10:00:00.000Z',
    });
  });

  it('shows admins who it ships to, without the phone or address', () => {
    const summary = toAdminOrderSummary(summaryRecord());
    expect(summary).toMatchObject({ fullName: 'Mahmoud Ahmed', city: 'Cairo', itemCount: 3 });
    expect(summary).not.toHaveProperty('phone');
    expect(summary).not.toHaveProperty('address');
  });

  it('gives the shopper the snapshots, delivery details and card brand and last 4', () => {
    expect(toOrderDetail(orderRecord())).toEqual({
      id: 'order1aaaaaaaaaaaaaaaaaaaa',
      number: 'DK-1001',
      status: 'NEW',
      paymentStatus: 'PAID',
      totalEgp: 1000,
      itemCount: 3,
      createdAt: '2026-12-17T10:00:00.000Z',
      subtotalEgp: 950,
      shippingEgp: 50,
      shipping: {
        fullName: 'Mahmoud Ahmed',
        phone: '01001234567',
        city: 'Cairo',
        addressLine: '12 Tahrir Street',
      },
      payment: { status: 'PAID', cardBrand: 'visa', cardLast4: '4242' },
      items: [
        {
          productId: 'p1',
          nameAr: 'مات يوجا',
          nameEn: 'Yoga mat',
          imageUrl: '/seed/p1.jpg',
          unitPriceEgp: 450,
          quantity: 2,
          lineTotalEgp: 900,
        },
        {
          productId: 'p2',
          nameAr: 'زجاجة',
          nameEn: 'Bottle',
          imageUrl: '/seed/p2.jpg',
          unitPriceEgp: 50,
          quantity: 1,
          lineTotalEgp: 50,
        },
      ],
    });
  });
});
