'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch, ApiRequestError } from '@/lib/api/client';
import { CART_KEY } from '@/lib/cart/use-cart';
import {
  MeSchema,
  SessionSchema,
  type GoogleSignInInput,
  type LoginInput,
  type Me,
  type SignupInput,
} from '@dukkan/shared';

export const ME_KEY = ['me'] as const;

/**
 * The signed-in user, `null` when nobody is signed in (401 after a failed refresh), an error for
 * anything else (network, 5xx) so the UI can offer a retry instead of treating it as signed out.
 */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async (): Promise<Me | null> => {
      try {
        return MeSchema.parse(await apiFetch<unknown>('/me'));
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

/**
 * Signup, login and Google all answer `{ user }` and set the session cookies. The API has just
 * moved the guest cart into the account, so the cached cart is refetched.
 */
function useSessionMutation<Input>(path: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Input): Promise<Me> =>
      SessionSchema.parse(await apiFetch<unknown>(path, { method: 'POST', body: input })).user,
    onSuccess: async (user) => {
      queryClient.setQueryData(ME_KEY, user);
      await queryClient.invalidateQueries({ queryKey: CART_KEY });
    },
  });
}

/** `POST /auth/login`. */
export function useSignIn() {
  return useSessionMutation<LoginInput>('/auth/login');
}

/** `POST /auth/signup`: always a CUSTOMER account. */
export function useSignUp() {
  return useSessionMutation<SignupInput>('/auth/signup');
}

/** `POST /auth/google`: the API verifies the Google ID token and sets the session. */
export function useGoogleSignIn() {
  return useSessionMutation<GoogleSignInInput>('/auth/google');
}

/**
 * Revokes the session on the server; the local session is dropped even if that call fails. Every
 * other cached answer belonged to the signed-out user and is removed; `me` is set to `null` in
 * place (not removed), so components already watching it switch to the signed-out view.
 */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<undefined>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] });
      queryClient.setQueryData(ME_KEY, null);
    },
  });
}
