'use client';

import { Sparkles } from 'lucide-react';

import { useAssistant, type ContextProduct } from './assistant-provider';

import type { ReactNode } from 'react';

export interface AskAssistantButtonProps {
  /** Ask about this product at once ("Ask the assistant about this"); none just opens the chat. */
  product?: ContextProduct;
  className: string;
  children: ReactNode;
}

/** A button anywhere in the store that opens the assistant drawer. */
export function AskAssistantButton({
  product,
  className,
  children,
}: Readonly<AskAssistantButtonProps>) {
  const { open } = useAssistant();
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={className}
      onClick={() => {
        open(product);
      }}
    >
      <Sparkles className="size-[18px]" aria-hidden="true" />
      {children}
    </button>
  );
}
