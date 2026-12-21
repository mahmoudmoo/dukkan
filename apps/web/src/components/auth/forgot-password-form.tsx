'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';

import { FormField } from '@/components/ui/form-field';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { PasswordResetRequestSchema, type PasswordResetRequestInput } from '@dukkan/shared';

import { AuthAlert, AuthInput, AuthSubmit } from './auth-fields';
import { apiErrorKey, fieldErrorKey } from './auth-messages';

/** The locale comes from the page, not the form. */
const FormSchema = PasswordResetRequestSchema.pick({ email: true });
type FormValues = Pick<PasswordResetRequestInput, 'email'>;

/**
 * Asks for a reset link. The API answers the same whether or not the email has an account, so
 * the confirmation never says which (no account enumeration).
 */
export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const locale = useLocale() === 'ar' ? 'ar' : 'en';
  const request = useMutation({
    mutationFn: (input: PasswordResetRequestInput) =>
      apiFetch<undefined>('/auth/password-reset', { method: 'POST', body: input }),
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(FormSchema), defaultValues: { email: '' } });

  const backLink = (
    <Link
      href="/sign-in"
      className="text-primary text-center text-[13px] font-semibold underline-offset-2 hover:underline"
    >
      {t('forgot.backToSignIn')}
    </Link>
  );

  if (request.isSuccess) {
    return (
      <div role="status" className="flex flex-col gap-3.5">
        <h2 className="text-lg font-extrabold">{t('forgot.sentTitle')}</h2>
        <p>{t('forgot.sent', { email: request.variables.email })}</p>
        {backLink}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      <form
        noValidate
        className="flex flex-col gap-3.5"
        onSubmit={(event) => {
          void handleSubmit((values) => {
            request.mutate({ email: values.email, locale });
          })(event);
        }}
      >
        <FormField
          label={t('forgot.email')}
          error={
            errors.email?.message === undefined
              ? undefined
              : t(`errors.${fieldErrorKey(errors.email.message)}`)
          }
        >
          <AuthInput
            type="email"
            autoComplete="email"
            dir="ltr"
            placeholder={t('forgot.emailPlaceholder')}
            className="text-start"
            {...register('email')}
          />
        </FormField>
        {request.error ? <AuthAlert>{t(`errors.${apiErrorKey(request.error)}`)}</AuthAlert> : null}
        <AuthSubmit loading={request.isPending}>
          {request.isPending ? t('forgot.submitting') : t('forgot.submit')}
        </AuthSubmit>
      </form>
      {backLink}
    </div>
  );
}
