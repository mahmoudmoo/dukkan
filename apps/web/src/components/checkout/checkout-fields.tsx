'use client';

import { useLocale, useTranslations } from 'next-intl';

import { FormField } from '@/components/ui/form-field';
import { controlClasses, Input } from '@/components/ui/input';
import type { Locale } from '@/i18n/routing';
import { DELIVERY_CITIES } from '@/lib/orders/cities';
import { cn } from '@/lib/utils';
import { TEST_CARDS, type CheckoutField, type CheckoutFormValues } from '@dukkan/shared';

import type { ComponentProps } from 'react';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';

/** The prototype's checkout inputs: 2 px lilac border, 12 px radius, 48 px tall. */
const fieldClasses = 'min-h-12 rounded-xl border-2 border-[#E4DEF5] px-3 text-base';

function CheckoutInput({ className, ...props }: ComponentProps<'input'>) {
  return <Input className={cn(fieldClasses, className)} {...props} />;
}

/** `4242424242424242` → `4242 4242 4242 4242`, as printed on a card. */
const cardGroups = (digits: string) => digits.replace(/(\d{4})(?=\d)/g, '$1 ');

interface FieldsProps {
  register: UseFormRegister<CheckoutFormValues>;
  errors: FieldErrors<CheckoutFormValues>;
}

/** One message per field, keyed by its name (`checkout.errors.<field>`). */
function useFieldError(errors: FieldErrors<CheckoutFormValues>) {
  const t = useTranslations('checkout.errors');
  // eslint-disable-next-line security/detect-object-injection -- `field` is a closed union
  return (field: CheckoutField) => (errors[field] ? t(field) : undefined);
}

/** Full name, mobile, city and address (prototype `s-checkout-*`, "Delivery details"). */
export function ShippingFields({ register, errors }: FieldsProps) {
  const t = useTranslations('checkout');
  const locale = useLocale() as Locale;
  const errorOf = useFieldError(errors);

  return (
    <section
      aria-labelledby="checkout-ship-to"
      className="grid grid-cols-1 gap-3.5 rounded-[22px] border-2 border-[#eee8ff] bg-white p-6 sm:grid-cols-2"
    >
      <h2 id="checkout-ship-to" className="font-display text-xl font-extrabold sm:col-span-2">
        {t('shipTo')}
      </h2>
      <FormField label={t('fullName')} error={errorOf('fullName')} required>
        <CheckoutInput
          autoComplete="name"
          placeholder={t('fullNamePlaceholder')}
          {...register('fullName')}
        />
      </FormField>
      <FormField label={t('phone')} error={errorOf('phone')} required>
        <CheckoutInput
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          dir="ltr"
          placeholder="01xxxxxxxxx"
          className="text-start"
          {...register('phone')}
        />
      </FormField>
      <FormField label={t('city')} error={errorOf('city')} required>
        <select className={cn(controlClasses, fieldClasses, 'pe-8')} {...register('city')}>
          <option value="">{t('cityPlaceholder')}</option>
          {DELIVERY_CITIES.map((city) => (
            <option key={city.en} value={city.en}>
              {/* eslint-disable-next-line security/detect-object-injection -- closed union */}
              {city[locale]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField label={t('address')} error={errorOf('addressLine')} required>
        <CheckoutInput
          autoComplete="street-address"
          placeholder={t('addressPlaceholder')}
          {...register('addressLine')}
        />
      </FormField>
    </section>
  );
}

/**
 * The test payment (ADR 0004): the "TEST" card banner, the test-card hint and the card fields.
 * The card is never kept: it lives in the form until the request is sent, browsers are asked not
 * to save it, and the API stores only its brand and last 4 digits.
 */
export function PaymentFields({ register, errors }: FieldsProps) {
  const t = useTranslations('checkout');
  const errorOf = useFieldError(errors);

  return (
    <section
      aria-labelledby="checkout-payment"
      className="flex flex-col gap-3 rounded-[22px] border-2 border-[#eee8ff] bg-white p-6"
    >
      <h2 id="checkout-payment" className="font-display text-xl font-extrabold">
        {t('payment')}
      </h2>
      <div className="border-indigo flex items-center gap-3.5 rounded-2xl border-2 bg-[#eee8ff] px-4 py-3.5">
        <span
          aria-hidden="true"
          className="bg-indigo text-accent-yellow flex h-[34px] w-[50px] flex-none items-center justify-center rounded-lg text-[11px] font-black"
        >
          {t('testBadge')}
        </span>
        <span className="flex flex-col">
          <span className="font-extrabold">{t('testPay')}</span>
          <span className="text-[13px] text-[#4a3f6b]">{t('testPaySub')}</span>
        </span>
      </div>
      <p className="text-[13px] text-[#4a3f6b]">
        {t('testCards', {
          approved: cardGroups(TEST_CARDS.approved),
          declined: cardGroups(TEST_CARDS.declined),
        })}
      </p>
      <div className="grid grid-cols-2 gap-3.5">
        <FormField
          label={t('cardNumber')}
          error={errorOf('cardNumber')}
          required
          className="col-span-2"
        >
          <CheckoutInput
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            placeholder="4242 4242 4242 4242"
            className="text-start"
            {...register('cardNumber')}
          />
        </FormField>
        <FormField label={t('expiry')} error={errorOf('expiry')} required>
          <CheckoutInput
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            placeholder="MM/YY"
            className="text-start"
            {...register('expiry')}
          />
        </FormField>
        <FormField label={t('cvc')} error={errorOf('cvc')} required>
          <CheckoutInput
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            placeholder="123"
            className="text-start"
            {...register('cvc')}
          />
        </FormField>
      </div>
    </section>
  );
}
