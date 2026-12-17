'use client';

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useRef } from 'react';

import { apiFetch } from '@/lib/api/client';
import { refreshStoreCatalog } from '@/lib/catalog/refresh';
import {
  AdminProductPageSchema,
  AdminProductSchema,
  ReindexResultSchema,
  UploadedImageSchema,
  type AdminProduct,
  type AdminProductPage,
  type ProductCreateInput,
  type ProductUpdateInput,
  type ReindexResult,
} from '@dukkan/shared';

export const ADMIN_PRODUCTS_KEY = ['admin', 'products'] as const;

/** While a row says "Indexing…", the table asks again this often… */
export const INDEX_POLL_INTERVAL_MS = 3000;
/** …for at most this long; a product still pending after that is shown as it stands. */
export const INDEX_POLL_LIMIT_MS = 60_000;

const listKey = (query: string, page: number) =>
  [...ADMIN_PRODUCTS_KEY, 'list', { query, page }] as const;
const productKey = (id: string) => [...ADMIN_PRODUCTS_KEY, 'detail', id] as const;

function listPath(query: string, page: number): string {
  const params = new URLSearchParams({ page: String(page) });
  if (query !== '') params.set('query', query);
  return `/admin/products?${params.toString()}`;
}

export function hasPendingIndex(page: AdminProductPage | undefined): boolean {
  return page?.items.some((product) => product.embeddingStatus === 'PENDING') ?? false;
}

/**
 * `GET /admin/products`: one page of every product with its search-index status. While any row
 * is PENDING (just saved, being embedded) it is fetched again every 3 s, for at most 60 s from
 * when that started, so "Indexing…" turns into "Indexed" or "Failed" without a reload.
 * `pollUntil` (a timestamp) keeps it polling after a reindex, which leaves FAILED rows as they
 * are until each one is done.
 */
export function useAdminProducts(query: string, page: number, pollUntil = 0) {
  const pollStartedAt = useRef<number | null>(null);
  return useQuery({
    queryKey: listKey(query, page),
    queryFn: async (): Promise<AdminProductPage> =>
      AdminProductPageSchema.parse(await apiFetch<unknown>(listPath(query, page))),
    placeholderData: keepPreviousData,
    refetchInterval: (current) => {
      const now = Date.now();
      if (now < pollUntil) return INDEX_POLL_INTERVAL_MS;
      if (!hasPendingIndex(current.state.data)) {
        pollStartedAt.current = null;
        return false;
      }
      pollStartedAt.current ??= now;
      return now - pollStartedAt.current < INDEX_POLL_LIMIT_MS ? INDEX_POLL_INTERVAL_MS : false;
    },
  });
}

/** `GET /admin/products/:id`, for the edit form. */
export function useAdminProduct(id: string) {
  return useQuery({
    queryKey: productKey(id),
    queryFn: async (): Promise<AdminProduct> =>
      AdminProductSchema.parse(
        await apiFetch<unknown>(`/admin/products/${encodeURIComponent(id)}`),
      ),
  });
}

/** Puts a saved product into every cached list page that shows it, and into its detail. */
function rememberSaved(queryClient: QueryClient, saved: AdminProduct): void {
  queryClient.setQueryData(productKey(saved.id), saved);
  queryClient.setQueriesData<AdminProductPage>(
    { queryKey: [...ADMIN_PRODUCTS_KEY, 'list'] },
    (page) =>
      page && {
        ...page,
        items: page.items.map((product) => (product.id === saved.id ? saved : product)),
      },
  );
}

export type SaveProductInput =
  | { kind: 'create'; body: ProductCreateInput }
  | { kind: 'update'; id: string; body: ProductUpdateInput };

/**
 * `POST /admin/products` or `PATCH /admin/products/:id`. Either way the API answers with the
 * product as PENDING (it is being embedded); the lists are refetched when next shown.
 */
export function useSaveProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SaveProductInput): Promise<AdminProduct> =>
      AdminProductSchema.parse(
        input.kind === 'create'
          ? await apiFetch<unknown>('/admin/products', { method: 'POST', body: input.body })
          : await apiFetch<unknown>(`/admin/products/${encodeURIComponent(input.id)}`, {
              method: 'PATCH',
              body: input.body,
            }),
      ),
    onSuccess: async (saved) => {
      rememberSaved(queryClient, saved);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...ADMIN_PRODUCTS_KEY, 'list'] }),
        refreshStore(),
      ]);
    },
  });
}

/** The table's active switch: `PATCH /admin/products/:id { active }`. */
export function useSetProductActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }): Promise<AdminProduct> =>
      AdminProductSchema.parse(
        await apiFetch<unknown>(`/admin/products/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { active },
        }),
      ),
    onSuccess: async (saved) => {
      rememberSaved(queryClient, saved);
      await refreshStore();
    },
  });
}

/** Tells the store to drop its cached catalog; a failure only means the store catches up later. */
async function refreshStore(): Promise<void> {
  try {
    await refreshStoreCatalog();
  } catch {
    // The store's catalog cache expires within a minute anyway.
  }
}

/** `POST /admin/products/reindex`: re-embeds every PENDING or FAILED product (once a minute). */
export function useReindexProducts() {
  return useMutation({
    mutationFn: async (): Promise<ReindexResult> =>
      ReindexResultSchema.parse(
        await apiFetch<unknown>('/admin/products/reindex', { method: 'POST' }),
      ),
  });
}

/** `POST /admin/uploads/product-image`: stores the photo and answers where it is served from. */
export async function uploadProductImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  const { url } = UploadedImageSchema.parse(
    await apiFetch<unknown>('/admin/uploads/product-image', { method: 'POST', formData }),
  );
  return url;
}
