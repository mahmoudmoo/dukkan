import { apiFetch } from '@/lib/api/client';
import {
  type AssistantConfirmResponse,
  AssistantConfirmResponseSchema,
  type AssistantMessageInput,
  type AssistantMessageResponse,
  AssistantMessageResponseSchema,
  type AssistantRejectResponse,
  AssistantRejectResponseSchema,
  CART_CSRF_HEADER,
  CART_CSRF_VALUE,
} from '@dukkan/shared';

/** Every assistant call needs the cart's CSRF header: a message can create the guest cart. */
const CSRF_HEADERS = { [CART_CSRF_HEADER]: CART_CSRF_VALUE };

/** `POST /assistant/messages`. */
export async function sendAssistantMessage(
  input: AssistantMessageInput,
): Promise<AssistantMessageResponse> {
  const answer = await apiFetch<unknown>('/assistant/messages', {
    method: 'POST',
    headers: CSRF_HEADERS,
    body: input,
  });
  return AssistantMessageResponseSchema.parse(answer);
}

/** `POST /assistant/actions/:id/confirm`: the only way a proposal reaches the cart. */
export async function confirmAssistantAction(id: string): Promise<AssistantConfirmResponse> {
  const answer = await apiFetch<unknown>(`/assistant/actions/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
    headers: CSRF_HEADERS,
  });
  return AssistantConfirmResponseSchema.parse(answer);
}

/** `POST /assistant/actions/:id/reject`. */
export async function rejectAssistantAction(id: string): Promise<AssistantRejectResponse> {
  const answer = await apiFetch<unknown>(`/assistant/actions/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    headers: CSRF_HEADERS,
  });
  return AssistantRejectResponseSchema.parse(answer);
}
