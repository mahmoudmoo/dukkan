import type { OrderRecord, OrderSummaryRecord } from '../../src/orders/orders.repository';

/** Order rows as the repository returns them, for the orders unit specs. */
export function orderRecord(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: 'order1aaaaaaaaaaaaaaaaaaaa',
    number: 'DK-1001',
    userId: 'u1',
    status: 'NEW',
    paymentStatus: 'PAID',
    subtotalEgp: 950,
    shippingEgp: 50,
    totalEgp: 1000,
    fullName: 'Mahmoud Ahmed',
    phone: '01001234567',
    city: 'Cairo',
    address: '12 Tahrir Street',
    cardBrand: 'visa',
    cardLast4: '4242',
    requestHash: 'hash',
    createdAt: new Date('2026-12-17T10:00:00Z'),
    items: [
      {
        productId: 'p1',
        nameAr: 'مات يوجا',
        nameEn: 'Yoga mat',
        imageUrl: '/seed/p1.jpg',
        priceEgp: 450,
        quantity: 2,
      },
      {
        productId: 'p2',
        nameAr: 'زجاجة',
        nameEn: 'Bottle',
        imageUrl: '/seed/p2.jpg',
        priceEgp: 50,
        quantity: 1,
      },
    ],
    ...overrides,
  };
}

export function summaryRecord(overrides: Partial<OrderSummaryRecord> = {}): OrderSummaryRecord {
  const { id, number, status, paymentStatus, totalEgp, fullName, city, createdAt } = orderRecord();
  return {
    id,
    number,
    status,
    paymentStatus,
    totalEgp,
    fullName,
    city,
    createdAt,
    items: [{ quantity: 2 }, { quantity: 1 }],
    ...overrides,
  };
}
