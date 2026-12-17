'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { cartErrorKey } from '@/components/cart/use-cart-feedback';
import { useToast } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api/client';
import {
  confirmAssistantAction,
  rejectAssistantAction,
  sendAssistantMessage,
} from '@/lib/assistant/assistant-api';
import { readConversationId, storeConversationId } from '@/lib/assistant/conversation-id';
import { CART_KEY } from '@/lib/cart/use-cart';
import {
  type AssistantLocale,
  ErrorCode,
  type PendingAssistantAction,
  type ProductSummary,
} from '@dukkan/shared';

/** What the shopper sees in the chat, oldest first. The welcome and the chips are not items. */
export type ChatItem =
  | { id: number; kind: 'user'; text: string }
  | { id: number; kind: 'assistant'; text: string; products: readonly ProductSummary[] }
  | { id: number; kind: 'confirm'; action: PendingAssistantAction; status: ConfirmStatus }
  | { id: number; kind: 'added'; product: ProductSummary }
  | { id: number; kind: 'declined' };

/** A proposal: waiting for a tap, being sent, or answered (or too old to answer). */
export type ConfirmStatus = 'pending' | 'working' | 'yes' | 'no' | 'expired' | 'handled';

/** Why the last message got no answer; the shopper can send it again. */
export type ChatErrorKey = 'busy' | 'unavailable' | 'generic';

export interface ChatError {
  key: ChatErrorKey;
  retry: () => void;
}

/** The message that got no answer, kept so "Try again" can send it as it was. */
interface FailedMessage {
  key: ChatErrorKey;
  text: string;
  productSlug: string | undefined;
}

/** A product the chat is about, from "Ask the assistant about this". */
export interface ContextProduct {
  slug: string;
  name: string;
}

interface AssistantApi {
  isOpen: boolean;
  /** Opens the drawer; with a product, asks about it at once (and keeps it as context). */
  open: (product?: ContextProduct) => void;
  close: () => void;
  items: readonly ChatItem[];
  /** True while a message waits for its answer (send is disabled, the typing dots show). */
  waiting: boolean;
  error: ChatError | null;
  send: (text: string) => void;
  confirm: (itemId: number) => void;
  reject: (itemId: number) => void;
}

const AssistantContext = createContext<AssistantApi | null>(null);

/** The assistant's state; must be used under `AssistantProvider` (the store layout). */
export function useAssistant(): AssistantApi {
  const context = useContext(AssistantContext);
  if (!context) throw new Error('useAssistant must be used inside <AssistantProvider>');
  return context;
}

function messageErrorKey(error: unknown): ChatErrorKey {
  if (!(error instanceof ApiRequestError)) return 'generic';
  if (error.status === 429) return 'busy';
  if (error.status === 503) return 'unavailable';
  return 'generic';
}

/** How a refused confirm or reject leaves the card, or null when the cart refused (try again). */
function actionErrorStatus(error: unknown): ConfirmStatus | null {
  if (!(error instanceof ApiRequestError)) return null;
  switch (error.code) {
    case ErrorCode.ACTION_EXPIRED:
    case ErrorCode.ACTION_NOT_FOUND:
      return 'expired';
    case ErrorCode.ACTION_ALREADY_HANDLED:
      return 'handled';
    default:
      return null;
  }
}

/**
 * Holds the conversation for the whole store visit, so closing the drawer or moving to another
 * page keeps it. Only the conversation id is stored (sessionStorage); the messages live in memory.
 */
export function AssistantProvider({ children }: Readonly<{ children: ReactNode }>) {
  const locale = useLocale() as AssistantLocale;
  const t = useTranslations('cart');
  const tAssistant = useTranslations('assistant');
  const tErrors = useTranslations('cart.errors');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState<readonly ChatItem[]>([]);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState<FailedMessage | null>(null);
  const nextId = useRef(1);
  const waitingRef = useRef(false);
  const contextSlug = useRef<string | undefined>(undefined);

  const append = useCallback((...added: DistributiveOmit<ChatItem, 'id'>[]) => {
    setItems((current) => [
      ...current,
      ...added.map((item) => ({ ...item, id: nextId.current++ })),
    ]);
  }, []);

  const setStatus = useCallback((itemId: number, status: ConfirmStatus) => {
    setItems((current) =>
      current.map((item) =>
        item.id === itemId && item.kind === 'confirm' ? { ...item, status } : item,
      ),
    );
  }, []);

  const request = useCallback(
    (text: string, productSlug: string | undefined) => {
      waitingRef.current = true;
      setWaiting(true);
      setFailed(null);
      const conversationId = readConversationId();
      sendAssistantMessage({
        text,
        locale,
        ...(conversationId === undefined ? {} : { conversationId }),
        ...(productSlug === undefined ? {} : { contextProductSlug: productSlug }),
      })
        .then(({ conversationId: id, reply }) => {
          storeConversationId(id);
          append({ kind: 'assistant', text: reply.text, products: reply.products ?? [] });
          if (reply.pendingAction) {
            append({ kind: 'confirm', action: reply.pendingAction, status: 'pending' });
          }
        })
        .catch((failure: unknown) => {
          setFailed({ key: messageErrorKey(failure), text, productSlug });
        })
        .finally(() => {
          waitingRef.current = false;
          setWaiting(false);
        });
    },
    [append, locale],
  );

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (text === '' || waitingRef.current) return;
      append({ kind: 'user', text });
      request(text, contextSlug.current);
    },
    [append, request],
  );

  const open = useCallback(
    (product?: ContextProduct) => {
      setIsOpen(true);
      contextSlug.current = product?.slug;
      if (product) send(tAssistant('about', { name: product.name }));
    },
    [send, tAssistant],
  );

  const findAction = useCallback(
    (itemId: number) => {
      const item = items.find((candidate) => candidate.id === itemId);
      return item?.kind === 'confirm' && item.status === 'pending' ? item.action : null;
    },
    [items],
  );

  const confirm = useCallback(
    (itemId: number) => {
      const action = findAction(itemId);
      if (!action) return;
      setStatus(itemId, 'working');
      confirmAssistantAction(action.id)
        .then(() => {
          setStatus(itemId, 'yes');
          append({ kind: 'added', product: action.product });
          void queryClient.invalidateQueries({ queryKey: CART_KEY });
          toast.show(t('added'), 'success', { label: t('viewCart'), href: '/cart' });
        })
        .catch((failure: unknown) => {
          const status = actionErrorStatus(failure);
          setStatus(itemId, status ?? 'pending');
          if (status === null) toast.show(tErrors(cartErrorKey(failure)), 'error');
        });
    },
    [append, findAction, queryClient, setStatus, t, tErrors, toast],
  );

  const reject = useCallback(
    (itemId: number) => {
      const action = findAction(itemId);
      if (!action) return;
      setStatus(itemId, 'working');
      rejectAssistantAction(action.id)
        .then(() => {
          setStatus(itemId, 'no');
          append({ kind: 'declined' });
        })
        .catch((failure: unknown) => {
          const status = actionErrorStatus(failure);
          setStatus(itemId, status ?? 'pending');
          if (status === null) toast.show(tErrors('generic'), 'error');
        });
    },
    [append, findAction, setStatus, tErrors, toast],
  );

  const close = useCallback(() => {
    setIsOpen(false);
  }, []);

  const error = useMemo<ChatError | null>(
    () =>
      failed && {
        key: failed.key,
        retry: () => {
          if (!waitingRef.current) request(failed.text, failed.productSlug);
        },
      },
    [failed, request],
  );

  const value = useMemo<AssistantApi>(
    () => ({ isOpen, open, close, items, waiting, error, send, confirm, reject }),
    [isOpen, open, close, items, waiting, error, send, confirm, reject],
  );
  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

/** `Omit` that keeps a union a union (each member loses `K` on its own). */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
