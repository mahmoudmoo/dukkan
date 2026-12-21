'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';

import { FormField } from '@/components/ui/form-field';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { ME_KEY } from '@/lib/auth/session';
import { PasswordResetConfirmSchema, type PasswordResetConfirmInput } from '@dukkan/shared';

import { AuthAlert, AuthInput, AuthSubmit } from './auth-fields';
import { apiErrorKey, fieldErrorKey } from './auth-messages';

/** The new password under the signup policy, typed twice; the token comes from the page. */
const FormSchema = PasswordResetConfirmSchema.pick({ password: true })
  .extend({ confirm: PasswordResetConfirmSchema.shape.password })
  .refine((values) => values.password === values.confirm, {
    path: ['confirm'],
    error: 'passwordsDoNotMatch',
  });
interface FormValues {
  password: string;
  confirm: string;
}

const linkClass =
  'text-primary text-center text-[13px] font-semibold underline-offset-2 hover:underline';

interface ResetPasswordFormProps {
  /** The token from the emailed link, already checked for shape by the page. */
  token: string;
}

/**
 * Sets a new password with the emailed link. The API signs every device out, so the cached
 * session is dropped and the shopper signs in again with the new password.
 */
export function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const t = useTranslations('auth');
  const queryClient = useQueryClient();
  const reset = useMutation({
    mutationFn: (input: PasswordResetConfirmInput) =>
      apiFetch<undefined>('/auth/password-reset/confirm', { method: 'POST', body: input }),
    onSuccess: () => {
      queryClient.setQueryData(ME_KEY, null);
    },
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { password: '', confirm: '' },
  });
  const fieldError = (message: string | undefined) =>
    message === undefined ? undefined : t(`errors.${fieldErrorKey(message)}`);

  if (reset.isSuccess) {
    return (
      <div role="status" className="flex flex-col gap-3.5">
        <h2 className="text-lg font-extrabold">{t('reset.doneTitle')}</h2>
        <p>{t('reset.done')}</p>
        <Link href="/sign-in" className={linkClass}>
          {t('reset.signIn')}
        </Link>
      </div>
    );
  }

  const failure = reset.error === null ? null : apiErrorKey(reset.error);
  return (
    <form
      noValidate
      className="flex flex-col gap-3.5"
      onSubmit={(event) => {
        void handleSubmit((values) => {
          reset.mutate({ token, password: values.password });
        })(event);
      }}
    >
      <FormField
        label={t('reset.password')}
        hint={t('reset.passwordHint')}
        error={fieldError(errors.password?.message)}
      >
        <AuthInput
          type="password"
          autoComplete="new-password"
          dir="ltr"
          className="text-start"
          {...register('password')}
        />
      </FormField>
      <FormField label={t('reset.confirm')} error={fieldError(errors.confirm?.message)}>
        <AuthInput
          type="password"
          autoComplete="new-password"
          dir="ltr"
          className="text-start"
          {...register('confirm')}
        />
      </FormField>
      {failure === null ? null : <AuthAlert>{t(`errors.${failure}`)}</AuthAlert>}
      {failure === 'RESET_TOKEN_INVALID' ? (
        <Link href="/forgot-password" className={linkClass}>
          {t('reset.requestNew')}
        </Link>
      ) : null}
      <AuthSubmit loading={reset.isPending}>
        {reset.isPending ? t('reset.submitting') : t('reset.submit')}
      </AuthSubmit>
    </form>
  );
}
