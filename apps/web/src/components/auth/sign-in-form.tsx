'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { useForm } from 'react-hook-form';

import { FormField } from '@/components/ui/form-field';
import { Link } from '@/i18n/navigation';
import { useGoogleSignIn, useSignIn } from '@/lib/auth/session';
import { LoginSchema, type LoginInput } from '@dukkan/shared';

import { AuthAlert, AuthInput, AuthSubmit } from './auth-fields';
import { apiErrorKey, fieldErrorKey } from './auth-messages';
import { GoogleSection } from './google-section';
import { useContinueWhenSignedIn } from './use-continue-when-signed-in';

interface SignInFormProps {
  /** Page path (without locale) to open after signing in; already checked by `safeNextPath`. */
  next: string;
}

/**
 * Google or email + password sign-in (prototype `s-login-ar`). Validation uses the same Zod schema
 * as the API; the API's answer is mapped to a localized message by its stable error code, and a
 * wrong email looks exactly like a wrong password (no account enumeration).
 */
export function SignInForm({ next }: SignInFormProps) {
  const t = useTranslations('auth');
  const signIn = useSignIn();
  const google = useGoogleSignIn();
  useContinueWhenSignedIn(next);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(LoginSchema),
    defaultValues: { email: '', password: '' },
  });

  const { reset: resetSignIn } = signIn;
  const { mutate: googleSignIn } = google;
  const signInWithGoogle = useCallback(
    (idToken: string) => {
      resetSignIn();
      googleSignIn({ idToken });
    },
    [resetSignIn, googleSignIn],
  );

  // Only the latest attempt's error shows, whichever way the visitor tried.
  const failure = signIn.error ?? google.error;
  const fieldError = (message: string | undefined) =>
    message === undefined ? undefined : t(`errors.${fieldErrorKey(message)}`);

  return (
    <div className="flex flex-col gap-3.5">
      <GoogleSection onCredential={signInWithGoogle} pending={google.isPending} />
      <form
        noValidate
        className="flex flex-col gap-3.5"
        onSubmit={(event) => {
          void handleSubmit((values) => {
            google.reset();
            signIn.mutate(values);
          })(event);
        }}
      >
        <FormField label={t('signIn.email')} error={fieldError(errors.email?.message)}>
          <AuthInput
            type="email"
            autoComplete="email"
            dir="ltr"
            placeholder={t('signIn.emailPlaceholder')}
            className="text-start"
            {...register('email')}
          />
        </FormField>
        <FormField label={t('signIn.password')} error={fieldError(errors.password?.message)}>
          <AuthInput
            type="password"
            autoComplete="current-password"
            dir="ltr"
            className="text-start"
            {...register('password')}
          />
        </FormField>
        <Link
          href="/forgot-password"
          className="text-primary -mt-1.5 self-start text-[13px] font-semibold underline-offset-2 hover:underline"
        >
          {t('signIn.forgotPassword')}
        </Link>
        {failure ? <AuthAlert>{t(`errors.${apiErrorKey(failure)}`)}</AuthAlert> : null}
        <AuthSubmit loading={signIn.isPending}>
          {signIn.isPending ? t('signIn.submitting') : t('signIn.submit')}
        </AuthSubmit>
      </form>
      <p className="text-muted-foreground text-center text-[13px]">
        {t('signIn.noAccount')}{' '}
        <Link
          href={next === '/' ? '/sign-up' : `/sign-up?next=${encodeURIComponent(next)}`}
          className="text-primary font-semibold underline-offset-2 hover:underline"
        >
          {t('signIn.createAccount')}
        </Link>
      </p>
    </div>
  );
}
