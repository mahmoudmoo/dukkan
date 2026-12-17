'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Send, Sparkles, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { ASSISTANT_TEXT_MAX_LENGTH } from '@dukkan/shared';

import { useAssistant } from './assistant-provider';
import { AssistantBubble, ChatEntry } from './chat-items';

const CHIPS = ['gym', 'coffee', 'winter'] as const;

/** Three dots while the answer is on its way; screen readers hear the words instead. */
function TypingIndicator() {
  const t = useTranslations('assistant');
  return (
    <AssistantBubble>
      <span className="sr-only">{t('typing')}</span>
      <span className="flex gap-1 py-1.5" aria-hidden="true">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="bg-muted-foreground size-2 animate-bounce rounded-full motion-reduce:animate-none"
            style={{ animationDelay: `${String(delay)}ms` }}
          />
        ))}
      </span>
    </AssistantBubble>
  );
}

/**
 * The chat drawer (prototype `s-chat`): a side panel on the inline-end edge, full screen on
 * phones. Radix gives the focus trap, Escape to close and focus back to the button that opened it.
 */
export function AssistantDrawer() {
  const t = useTranslations('assistant');
  const tCommon = useTranslations('common');
  const { isOpen, close, items, waiting, error, send } = useAssistant();
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  // Radix gives focus back to a Dialog.Trigger; the drawer opens from several buttons instead.
  const opener = useRef<HTMLElement | null>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const scroller = logRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [items, waiting, error]);

  const submit = (text: string) => {
    if (waiting || text.trim() === '') return;
    send(text);
    setDraft('');
  };

  return (
    <DialogPrimitive.Root
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-transparent" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            opener.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            inputRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
          className="text-foreground fixed inset-y-0 end-0 z-50 flex w-full flex-col bg-white shadow-[0_0_50px_rgba(26,16,51,0.25)] sm:max-w-[410px]"
        >
          <header className="bg-indigo flex items-center gap-3 px-[18px] py-4 text-white">
            <span className="bg-accent-yellow text-indigo grid size-[42px] flex-none -rotate-6 place-items-center rounded-[14px]">
              <Sparkles className="size-5" aria-hidden="true" />
            </span>
            <div className="flex flex-1 flex-col">
              <DialogPrimitive.Title className="text-[17px] font-black">
                {t('title')}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-xs text-[#cfc6f2]">
                {t('subtitle')}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              aria-label={tCommon('close')}
              className="focus-visible:ring-accent-yellow grid size-11 place-items-center rounded-xl hover:bg-white/10 focus-visible:ring-2 focus-visible:outline-none"
            >
              <X className="size-5" aria-hidden="true" />
            </DialogPrimitive.Close>
          </header>

          <div ref={logRef} className="flex flex-1 flex-col gap-3 overflow-y-auto bg-[#f6f3fd] p-4">
            <AssistantBubble>{t('hello')}</AssistantBubble>
            {items.length === 0 ? (
              <ul aria-label={t('suggestions')} className="flex flex-wrap gap-2">
                {CHIPS.map((chip) => (
                  <li key={chip}>
                    <button
                      type="button"
                      disabled={waiting}
                      onClick={() => {
                        submit(t(`chips.${chip}`));
                      }}
                      className="border-indigo text-indigo hover:bg-lilac focus-visible:ring-primary min-h-[42px] rounded-full border-2 bg-white px-4 py-2 text-sm font-bold focus-visible:ring-2 focus-visible:outline-none"
                    >
                      {t(`chips.${chip}`)}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div role="log" aria-live="polite" className="flex flex-col gap-3">
              {items.map((item) => (
                <ChatEntry key={item.id} item={item} />
              ))}
              {waiting ? <TypingIndicator /> : null}
              {error ? (
                <div
                  role="alert"
                  className="border-danger text-danger flex border-2 bg-white flex-col items-start gap-2 self-start rounded-[18px] px-[15px] py-[11px]"
                >
                  <span>{t(`errors.${error.key}`)}</span>
                  <button
                    type="button"
                    onClick={error.retry}
                    className="focus-visible:ring-primary font-extrabold underline underline-offset-2 focus-visible:ring-2 focus-visible:outline-none"
                  >
                    {tCommon('retry')}
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <form
            className="flex flex-col gap-1.5 border-t-2 border-[#eee8ff] p-3"
            onSubmit={(event) => {
              event.preventDefault();
              submit(draft);
            }}
          >
            <div className="flex gap-2">
              <input
                ref={inputRef}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                }}
                maxLength={ASSISTANT_TEXT_MAX_LENGTH}
                aria-label={t('messageLabel')}
                aria-describedby="assistant-counter"
                placeholder={t('placeholder')}
                className="focus-visible:border-indigo min-h-12 flex-1 rounded-[14px] border-2 border-[#e4def5] px-3.5 focus-visible:outline-none"
              />
              <button
                type="submit"
                disabled={waiting || draft.trim() === ''}
                aria-label={t('send')}
                className="bg-primary hover:bg-primary-hover focus-visible:ring-indigo grid min-h-12 min-w-12 place-items-center rounded-[14px] text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50"
              >
                <Send className="size-5 rtl:-scale-x-100" aria-hidden="true" />
              </button>
            </div>
            <div className="text-muted-foreground flex justify-between gap-2 text-[11px]">
              <span>{t('note')}</span>
              <span id="assistant-counter">
                {t('counter', { count: draft.length, max: ASSISTANT_TEXT_MAX_LENGTH })}
              </span>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
