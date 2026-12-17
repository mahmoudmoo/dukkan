'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import {
  AdminOrderPageSchema,
  AdminOrderSummarySchema,
  AdminOverviewSchema,
  OrderDetailSchema,
  type AdminOrderPage,
  type AdminOrderSummary,
  type AdminOverview,
  type OrderDetail,
  type OrderStatus,
} from '@dukkan/shared';

export const ADMIN_OVERVIEW_KEY = ['admin', 'overview'] as const;
export const ADMIN_ORDERS_KEY = ['admin', 'orders'] as const;

const ordersListKey = [...ADMIN_ORDERS_KEY, 'list'] as const;
const orderKey = (id: string) => [...ADMIN_ORDERS_KEY, 'detail', id] as const;

/** The status filter of the orders page: every order, or those of one status. */
export type OrderFilter = OrderStatus | 'ALL';

function listPath(filter: OrderFilter, page: number): string {
  const params = new URLSearchParams({ page: String(page) });
  if (filter !== 'ALL') params.set('status', filter);
  return `/admin/orders?${params.toString()}`;
}

/** `GET /admin/overview`: today's numbers (Cairo day) and the newest orders. */
export function useAdminOverview() {
  return useQuery({
    queryKey: ADMIN_OVERVIEW_KEY,
    queryFn: async (): Promise<AdminOverview> =>
      AdminOverviewSchema.parse(await apiFetch<unknown>('/admin/overview')),
  });
}

/** `GET /admin/orders`: one page of every order, newest first, optionally of one status. */
export function useAdminOrders(filter: OrderFilter, page: number) {
  return useQuery({
    queryKey: [...ordersListKey, { filter, page }],
    queryFn: async (): Promise<AdminOrderPage> =>
      AdminOrderPageSchema.parse(await apiFetch<unknown>(listPath(filter, page))),
    placeholderData: keepPreviousData,
  });
}

/** `GET /admin/orders/:id`: an order's lines and shipping address, loaded when its row opens. */
export function useAdminOrder(id: string) {
  return useQuery({
    queryKey: orderKey(id),
    queryFn: async (): Promise<OrderDetail> =>
      OrderDetailSchema.parse(await apiFetch<unknown>(`/admin/orders/${encodeURIComponent(id)}`)),
  });
}

export interface MoveOrderInput {
  id: string;
  status: OrderStatus;
}

type ListSnapshot = [readonly unknown[], AdminOrderPage | undefined][];

/** Gives the order `id` the status `status` in every cached list page that shows it. */
function withStatus(
  page: AdminOrderPage | undefined,
  id: string,
  change: Partial<AdminOrderSummary>,
): AdminOrderPage | undefined {
  return (
    page && {
      ...page,
      items: page.items.map((order) => (order.id === id ? { ...order, ...change } : order)),
    }
  );
}

/**
 * `PATCH /admin/orders/:id/status`. Optimistic: every cached list shows the new status at once,
 * and goes back to what it was if the API refuses (another admin moved the order, or the network
 * failed). Lists, the order and the overview are fetched again afterwards either way.
 */
export function useMoveOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: MoveOrderInput): Promise<AdminOrderSummary> =>
      AdminOrderSummarySchema.parse(
        await apiFetch<unknown>(`/admin/orders/${encodeURIComponent(id)}/status`, {
          method: 'PATCH',
          body: { status },
        }),
      ),
    onMutate: async ({ id, status }): Promise<{ lists: ListSnapshot }> => {
      await queryClient.cancelQueries({ queryKey: ordersListKey });
      const lists = queryClient.getQueriesData<AdminOrderPage>({ queryKey: ordersListKey });
      queryClient.setQueriesData<AdminOrderPage>({ queryKey: ordersListKey }, (page) =>
        withStatus(page, id, { status }),
      );
      return { lists };
    },
    onError: (_error, _input, context) => {
      for (const [key, page] of context?.lists ?? []) {
        queryClient.setQueryData(key, page);
      }
    },
    onSuccess: (moved) => {
      queryClient.setQueriesData<AdminOrderPage>({ queryKey: ordersListKey }, (page) =>
        withStatus(page, moved.id, moved),
      );
    },
    onSettled: async (_data, _error, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ordersListKey }),
        queryClient.invalidateQueries({ queryKey: orderKey(id) }),
        queryClient.invalidateQueries({ queryKey: ADMIN_OVERVIEW_KEY }),
      ]);
    },
  });
}
