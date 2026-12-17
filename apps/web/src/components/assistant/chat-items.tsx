'use client';

import { useLocale, useTranslations } from 'next-intl';

import { ProductImage } from '@/components/catalog/product-image';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatPrice } from '@/lib/format';
import type { ProductSummary } from '@dukkan/shared';

import { type ChatItem, type ConfirmStatus, useAssistant } from './assistant-provider';

function useProductName() {
  const locale = useLocale() as Locale;
  return (product: ProductSummary) => (locale === 'ar' ? product.nameAr : product.nameEn);
}

/** An assistant bubble, on the start side. */
export function AssistantBubble({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="max-w-[85%] self-start rounded-[18px] bg-white px-[15px] py-[11px] shadow-[0_1px_0_#e4def5]">
      {children}
    </div>
  );
}

/** A product the assistant found: photo, name, price and "View" (opens the product page). */
function ChatProductCard({ product }: Readonly<{ product: ProductSummary }>) {
  const t = useTranslations('assistant');
  const locale = useLocale() as Locale;
  const nameOf = useProductName();
  const { close } = useAssistant();
  return (
    <li>
      <Link
        href={`/p/${product.slug}`}
        onClick={close}
        className="text-foreground focus-visible:ring-primary flex items-center gap-3 rounded-2xl bg-white p-2 shadow-[0_1px_0_#e4def5] hover:shadow-[0_0_0_2px_#e4def5] focus-visible:ring-2 focus-visible:outline-none"
      >
        <span className="bg-lilac relative size-[58px] flex-none overflow-hidden rounded-xl">
          <ProductImage src={product.imageUrl} alt="" fill sizes="58px" className="object-cover" />
        </span>
        <span className="flex flex-1 flex-col">
          <span className="text-sm font-bold">{nameOf(product)}</span>
          <span className="font-display text-primary text-[15px] font-black">
            {formatPrice(product.priceEgp, locale)}
          </span>
        </span>
        <span className="text-indigo pe-2 text-sm font-extrabold" aria-hidden="true">
          {t('view')}
        </span>
      </Link>
    </li>
  );
}

/** The yellow card for a proposal: nothing reaches the cart until "Yes, add it". */
function ConfirmCard({ item }: Readonly<{ item: Extract<ChatItem, { kind: 'confirm' }> }>) {
  const t = useTranslations('assistant');
  const nameOf = useProductName();
  const { confirm, reject } = useAssistant();
  const { action, status } = item;
  const answered = new Map<ConfirmStatus, string>([
    ['yes', t('saidYes')],
    ['no', t('saidNo')],
    ['expired', t('expired')],
    ['handled', t('handled')],
  ]);
  return (
    <div
      role="group"
      aria-label={t('pendingLabel')}
      className="bg-warning-soft border-accent-yellow flex flex-col gap-2.5 rounded-[18px] border-2 p-3.5"
    >
      <span className="text-warning text-xs font-extrabold">{t('pendingLabel')}</span>
      <span className="font-bold">{t('confirmQuestion', { name: nameOf(action.product) })}</span>
      {action.quantity > 1 ? (
        <span className="text-muted-foreground text-sm">
          {t('quantity', { count: action.quantity })}
        </span>
      ) : null}
      {status === 'pending' || status === 'working' ? (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={status === 'working'}
            onClick={() => {
              confirm(item.id);
            }}
            className="bg-primary hover:bg-primary-hover focus-visible:ring-indigo min-h-[46px] flex-1 rounded-xl p-2.5 font-extrabold text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60"
          >
            {t('yes')}
          </button>
          <button
            type="button"
            disabled={status === 'working'}
            onClick={() => {
              reject(item.id);
            }}
            className="text-foreground focus-visible:ring-primary min-h-[46px] flex-1 rounded-xl border-2 border-[#e4def5] bg-white p-2.5 font-bold focus-visible:ring-2 focus-visible:outline-none disabled:opacity-60"
          >
            {t('no')}
          </button>
        </div>
      ) : (
        <span className="text-muted-foreground text-[13px] font-semibold">
          {answered.get(status)}
        </span>
      )}
    </div>
  );
}

/** One entry of the conversation. */
export function ChatEntry({ item }: Readonly<{ item: ChatItem }>) {
  const t = useTranslations('assistant');
  const nameOf = useProductName();
  const { close } = useAssistant();
  switch (item.kind) {
    case 'user':
      return (
        <div className="bg-indigo max-w-[85%] self-end rounded-[18px] px-[15px] py-[11px] break-words whitespace-pre-wrap text-white">
          {item.text}
        </div>
      );
    case 'assistant':
      return (
        <>
          <AssistantBubble>
            <span className="break-words whitespace-pre-wrap">{item.text}</span>
          </AssistantBubble>
          {item.products.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {item.products.map((product) => (
                <ChatProductCard key={product.id} product={product} />
              ))}
            </ul>
          ) : null}
        </>
      );
    case 'confirm':
      return <ConfirmCard item={item} />;
    case 'added':
      return (
        <div className="bg-success-soft flex max-w-[85%] flex-col gap-2 self-start rounded-[18px] px-[15px] py-[11px]">
          <span>{t('added', { name: nameOf(item.product) })}</span>
          <Link
            href="/cart"
            onClick={close}
            className="text-success self-start font-extrabold underline-offset-2 hover:underline"
          >
            {t('viewCart')}
          </Link>
        </div>
      );
    case 'declined':
      return <AssistantBubble>{t('declined')}</AssistantBubble>;
  }
}
