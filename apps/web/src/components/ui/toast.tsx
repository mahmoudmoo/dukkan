'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

type ToastTone = 'success' | 'error';

/** A link shown beside the message, e.g. "View cart". */
export interface ToastAction {
  label: string;
  href: string;
}

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction | undefined;
}

interface ToastApi {
  show: (message: string, tone?: ToastTone, action?: ToastAction) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const AUTO_DISMISS_MS = 4000;
let nextId = 1;

/** Access `show(message, tone)`; must be rendered under `ToastProvider`. */
export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}

function ToastView({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const t = useTranslations('common');

  useEffect(() => {
    const timer = setTimeout(() => {
      onDismiss(toast.id);
    }, AUTO_DISMISS_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [toast.id, onDismiss]);

  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-md border bg-background px-4 py-3 text-sm shadow-lg',
        toast.tone === 'error' ? 'border-danger text-danger' : 'border-border text-foreground',
      )}
    >
      <span>{toast.message}</span>
      {toast.action ? (
        <Link
          href={toast.action.href}
          onClick={() => {
            onDismiss(toast.id);
          }}
          className="text-indigo focus-visible:ring-ring rounded-sm font-extrabold underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {toast.action.label}
        </Link>
      ) : null}
      <button
        type="button"
        aria-label={t('close')}
        onClick={() => {
          onDismiss(toast.id);
        }}
        className="focus-visible:ring-ring rounded-sm focus-visible:ring-2 focus-visible:outline-none"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/** Polite live region anchored to the bottom `end` corner (mirrors in RTL). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback((message: string, tone: ToastTone = 'success', action?: ToastAction) => {
    setToasts((current) => [...current, { id: nextId++, message, tone, action }]);
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed end-4 bottom-4 z-[60] flex flex-col gap-2"
      >
        {toasts.map((toast) => (
          <ToastView key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
