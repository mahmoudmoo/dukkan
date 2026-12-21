'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Link, useRouter } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { signInHref } from '@/lib/auth/next-path';
import { useMe } from '@/lib/auth/session';
import { CART_KEY, useCart } from '@/lib/cart/use-cart';
import { formatPrice } from '@/lib/format';
import {
  cartReviewHref,
  checkoutProblem,
  type CheckoutProblem,
} from '@/lib/orders/checkout-problem';
import { usePlaceOrder } from '@/lib/orders/use-orders';
import {
  CheckoutFormSchema,
  shippingFor,
  toCheckoutInput,
  type Cart,
  type CheckoutFormOutput,
  type CheckoutFormValues,
} from '@dukkan/shared';

import { PaymentFields, ShippingFields } from './checkout-fields';

const FORM_ID = 'checkout-form';

const EMPTY_FORM: CheckoutFormValues = {
  fullName: '',
  phone: '',
  city: '',
  addressLine: '',
  cardNumber: '',
  expiry: '',
  cvc: '',
};

const bannerLinkClasses =
  'font-extrabold underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none rounded-sm';

/** The answer of a refused checkout, with the way forward where there is one. */
function ProblemBanner({ problem }: { problem: Exclude<CheckoutProblem, { kind: 'signedOut' }> }) {
  const t = useTranslations('checkout.errors');
  return (
    <div
      role="alert"
      className="flex flex-col gap-1 rounded-2xl border-2 border-red-200 bg-red-50 px-4 py-3 text-sm text-[#9b1c13]"
    >
      <p className="font-bold">{t(problem.key)}</p>
      {problem.kind === 'cart' ? (
        <Link href={cartReviewHref(problem.productIds)} className={bannerLinkClasses}>
          {t('reviewCart')}
        </Link>
      ) : null}
      {problem.kind === 'message' && problem.key === 'alreadyPlaced' ? (
        <Link href="/orders" className={bannerLinkClasses}>
          {t('myOrders')}
        </Link>
      ) : null}
    </div>
  );
}

/** Lines, shipping (free from EGP 1,500), total and the red "Place order" button. */
function OrderSummary({ cart, placing }: { cart: Cart; placing: boolean }) {
  const t = useTranslations('checkout');
  const locale = useLocale() as Locale;
  const lines = cart.items.filter((line) => line.available);
  const shipping = shippingFor(cart.subtotalEgp);

  return (
    <aside
      aria-labelledby="checkout-summary"
      className="bg-indigo flex flex-[1_1_300px] flex-col gap-2.5 rounded-[22px] p-[22px] text-white"
    >
      <h2 id="checkout-summary" className="font-display mb-1 text-xl font-extrabold">
        {t('summary')}
      </h2>
      <ul className="flex flex-col gap-2.5">
        {lines.map((line) => (
          <li key={line.productId} className="flex justify-between gap-2.5 text-sm">
            <span>
              {t('lineQuantity', {
                name: locale === 'ar' ? line.nameAr : line.nameEn,
                quantity: line.quantity,
              })}
            </span>
            <span className="font-bold whitespace-nowrap">
              {formatPrice(line.lineTotalEgp, locale)}
            </span>
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="my-1 h-px bg-[#45337f]" />
      <dl className="flex flex-col gap-2.5">
        <div className="flex justify-between gap-4">
          <dt>{t('shipping')}</dt>
          <dd className="font-bold">
            {shipping === 0 ? t('free') : formatPrice(shipping, locale)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-[17px] font-bold">{t('total')}</dt>
          <dd className="font-display text-accent-yellow text-[26px] font-black">
            {formatPrice(cart.subtotalEgp + shipping, locale)}
          </dd>
        </div>
      </dl>
      {shipping === 0 ? null : <p className="text-xs text-[#cfc6f2]">{t('freeOver')}</p>}
      <Button
        type="submit"
        form={FORM_ID}
        loading={placing}
        className="focus-visible:ring-accent-yellow focus-visible:ring-offset-indigo mt-1.5 min-h-[52px] rounded-[14px] p-3.5 text-base font-extrabold"
      >
        {placing ? t('placing') : t('placeOrder')}
      </Button>
    </aside>
  );
}

/**
 * The checkout page body (prototype `s-checkout-*`). One `Idempotency-Key` is made when the page
 * opens and sent with every try, so a double click or a retry after a network error can only
 * ever give one order. The form posts nothing by itself (`method="post"`, handled in script), so
 * card details never reach the address bar.
 */
export function CheckoutView() {
  const t = useTranslations('checkout');
  const common = useTranslations('common');
  const router = useRouter();
  const queryClient = useQueryClient();
  const cart = useCart();
  const placeOrder = usePlaceOrder();
  const me = useMe();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CheckoutFormValues, unknown, CheckoutFormOutput>({
    resolver: zodResolver(CheckoutFormSchema),
    defaultValues: EMPTY_FORM,
  });

  const problem = placeOrder.error ? checkoutProblem(placeOrder.error) : null;
  const signedOut = problem?.kind === 'signedOut';
  useEffect(() => {
    if (signedOut) router.replace(signInHref('/checkout'));
  }, [signedOut, router]);

  // After a placed order the cart is empty: keep showing "placing" until the done page opens.
  const placing = placeOrder.isPending || placeOrder.isSuccess;

  if (cart.isPending) {
    return (
      <div role="status" aria-label={t('loading')} className="flex flex-wrap items-start gap-6">
        <Skeleton className="h-[420px] min-w-0 flex-[999_1_520px] rounded-[22px]" />
        <Skeleton className="h-[300px] flex-[1_1_300px] rounded-[22px]" />
      </div>
    );
  }
  if (cart.isError) {
    return (
      <ErrorState
        title={t('loadError')}
        retryLabel={common('retry')}
        onRetry={() => {
          void cart.refetch();
        }}
      />
    );
  }
  if (cart.data.items.length === 0 && !placing) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-[22px] bg-[#eee8ff] p-11 text-center">
        <p className="font-semibold">{t('emptyCart')}</p>
        <Link
          href="/search"
          className="bg-primary focus-visible:ring-ring inline-flex min-h-[46px] items-center rounded-xl px-5 py-2.5 font-extrabold text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          {t('startShopping')}
        </Link>
      </div>
    );
  }

  const unavailable = cart.data.items.filter((line) => !line.available);
  // The API places orders for customer accounts only: say so before an admin fills the form.
  const shown: CheckoutProblem | null =
    problem ??
    (me.data?.role === 'ADMIN' ? { kind: 'message', key: 'adminAccount' } : null) ??
    (unavailable.length > 0
      ? { kind: 'cart', key: 'cartChanged', productIds: unavailable.map((l) => l.productId) }
      : null);

  return (
    <div className="flex flex-wrap items-start gap-6">
      <form
        id={FORM_ID}
        method="post"
        noValidate
        aria-label={t('title')}
        className="flex min-w-0 flex-[999_1_520px] flex-col gap-[18px]"
        onSubmit={(event) => {
          void handleSubmit((values) => {
            if (placeOrder.isPending || placeOrder.isSuccess) return;
            placeOrder.mutate(
              { idempotencyKey, body: toCheckoutInput(values) },
              {
                onSuccess: (order) => {
                  router.replace(`/orders/${order.orderId}/placed`);
                },
                onError: (error) => {
                  const refused = checkoutProblem(error);
                  if (refused.kind === 'cart' || refused.kind === 'message') {
                    // The cart may have changed under us: show it as the server has it now.
                    void queryClient.invalidateQueries({ queryKey: CART_KEY });
                  }
                },
              },
            );
          })(event);
        }}
      >
        {shown && shown.kind !== 'signedOut' ? <ProblemBanner problem={shown} /> : null}
        <ShippingFields register={register} errors={errors} />
        <PaymentFields register={register} errors={errors} />
      </form>
      <OrderSummary cart={cart.data} placing={placing} />
    </div>
  );
}
