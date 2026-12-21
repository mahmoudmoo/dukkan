import { type HttpException } from '@nestjs/common';

import { ADMIN_ORDER_PAGE_SIZE, ErrorCode, ORDER_PAGE_SIZE } from '@dukkan/shared';

import { orderRecord, summaryRecord } from '../../test/fixtures/order-records';
import { type CatalogCache } from '../cache/catalog-cache';
import { OrdersService } from './orders.service';

import type { OrdersRepository } from './orders.repository';

function setup() {
  const repository = {
    listForUser: jest.fn().mockResolvedValue({ items: [summaryRecord()], total: 11 }),
    findForUser: jest.fn().mockResolvedValue(orderRecord()),
    findById: jest.fn().mockResolvedValue(orderRecord()),
    listAll: jest.fn().mockResolvedValue({ items: [summaryRecord()], total: 1 }),
    findStatus: jest.fn().mockResolvedValue('NEW'),
    moveStatus: jest.fn().mockResolvedValue(summaryRecord({ status: 'SHIPPED' })),
  };
  const cache = { invalidate: jest.fn().mockResolvedValue(undefined) };
  const service = new OrdersService(
    repository as unknown as OrdersRepository,
    cache as unknown as CatalogCache,
  );
  return { service, repository, cache };
}

async function errorOf(promise: Promise<unknown>) {
  const error = (await promise.then(
    () => undefined,
    (e: unknown) => e,
  )) as HttpException;
  return { status: error.getStatus(), body: error.getResponse() };
}

describe('OrdersService (unit)', () => {
  it("pages the shopper's own orders", async () => {
    const { service, repository } = setup();

    const page = await service.listMine('u1', { page: 2 });

    expect(repository.listForUser).toHaveBeenCalledWith('u1', 2, ORDER_PAGE_SIZE);
    expect(page).toMatchObject({ page: 2, pageSize: ORDER_PAGE_SIZE, total: 11, totalPages: 2 });
    expect(page.items[0]).toMatchObject({ number: 'DK-1001', itemCount: 3 });
  });

  it("returns the shopper's own order and 404s anyone else's", async () => {
    const { service, repository } = setup();
    await expect(service.getMine('u1', 'o1')).resolves.toMatchObject({ number: 'DK-1001' });
    expect(repository.findForUser).toHaveBeenCalledWith('u1', 'o1');

    repository.findForUser.mockResolvedValue(null);
    await expect(errorOf(service.getMine('u2', 'o1'))).resolves.toMatchObject({
      status: 404,
      body: { code: ErrorCode.ORDER_NOT_FOUND },
    });
  });

  it("returns any shopper's order to an admin, with lines and address, and 404s an unknown one", async () => {
    const { service, repository } = setup();
    await expect(service.getAny('o1')).resolves.toMatchObject({
      number: 'DK-1001',
      shipping: { fullName: 'Mahmoud Ahmed' },
    });
    expect(repository.findById).toHaveBeenCalledWith('o1');

    repository.findById.mockResolvedValue(null);
    await expect(errorOf(service.getAny('nope'))).resolves.toMatchObject({
      status: 404,
      body: { code: ErrorCode.ORDER_NOT_FOUND },
    });
  });

  it('lists every order for admins, filtered by status', async () => {
    const { service, repository } = setup();

    const page = await service.listAll({ status: 'NEW', page: 1 });

    expect(repository.listAll).toHaveBeenCalledWith('NEW', 1, ADMIN_ORDER_PAGE_SIZE);
    expect(page.items[0]).toMatchObject({ fullName: 'Mahmoud Ahmed', city: 'Cairo' });
    expect(page.totalPages).toBe(1);
  });

  it('ships a new order without restocking', async () => {
    const { service, repository, cache } = setup();

    await expect(service.changeStatus('o1', 'SHIPPED')).resolves.toMatchObject({
      status: 'SHIPPED',
    });
    expect(repository.moveStatus).toHaveBeenCalledWith('o1', 'NEW', 'SHIPPED', false);
    expect(cache.invalidate).not.toHaveBeenCalled();
  });

  it('restocks when a new order is cancelled, and empties the catalog cache', async () => {
    const { service, repository, cache } = setup();
    repository.moveStatus.mockResolvedValue(summaryRecord({ status: 'CANCELLED' }));

    await service.changeStatus('o1', 'CANCELLED');

    expect(repository.moveStatus).toHaveBeenCalledWith('o1', 'NEW', 'CANCELLED', true);
    expect(cache.invalidate).toHaveBeenCalledTimes(1);
  });

  it('404s an unknown order', async () => {
    const { service, repository } = setup();
    repository.findStatus.mockResolvedValue(null);

    await expect(errorOf(service.changeStatus('o1', 'SHIPPED'))).resolves.toMatchObject({
      status: 404,
      body: { code: ErrorCode.ORDER_NOT_FOUND },
    });
  });

  it('refuses a move the table forbids, without writing', async () => {
    const { service, repository } = setup();
    repository.findStatus.mockResolvedValue('SHIPPED');

    await expect(errorOf(service.changeStatus('o1', 'CANCELLED'))).resolves.toMatchObject({
      status: 409,
      body: { code: ErrorCode.INVALID_STATUS_TRANSITION },
    });
    expect(repository.moveStatus).not.toHaveBeenCalled();
  });

  it('refuses a move another admin made invalid a moment ago', async () => {
    const { service, repository } = setup();
    repository.moveStatus.mockResolvedValue(null);

    await expect(errorOf(service.changeStatus('o1', 'SHIPPED'))).resolves.toMatchObject({
      status: 409,
      body: { code: ErrorCode.INVALID_STATUS_TRANSITION },
    });
  });
});
