'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { refreshStoreCatalog } from '@/lib/catalog/refresh';
import { type DemoResetResult, DemoResetResultSchema } from '@dukkan/shared';

/**
 * `POST /admin/reset-demo`: puts the demo store back as seeded (once a minute). Afterwards every
 * admin screen reloads and the store drops its cached catalog, so the restored prices show.
 */
export function useResetDemo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<DemoResetResult> =>
      DemoResetResultSchema.parse(await apiFetch<unknown>('/admin/reset-demo', { method: 'POST' })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin'] });
      try {
        await refreshStoreCatalog();
      } catch {
        // The store's catalog cache expires within a minute anyway.
      }
    },
  });
}
