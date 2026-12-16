'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { useForm } from 'react-hook-form';

import { FormField } from '@/components/ui/form-field';
import { Link } from '@/i18n/navigation';
import { useGoogleSignIn, useSignUp } from '@/lib/auth/session';
import { SignupSchema, type SignupInput } from '@dukkan/shared';

import { AuthAlert, AuthInput, AuthSubmit } from './auth-fields';
import { apiErrorKey, fieldErrorKey } from './auth-messages';
import { GoogleSection } from './google-section';
import { useContinueWhenSignedIn } from './use-continue-when-signed-in';

interface SignUpFormProps {
  /** Page path (without locale) to open afterwards; already checked by `safeNextPath`. */
  next: string;
}

/**
 * New shopper account: Google, or name + email + password (at least 8 characters, the API's own
 * Zod schema). Every account made here is a CUSTOMER; the form has no way to ask for more.
 */
export function SignUpForm({ next }: SignUpFormProps) {
  const t = useTranslations('auth');
  const signUp = useSignUp();
  const google = useGoogleSignIn();
  useContinueWhenSignedIn(next);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupInput>({
    resolver: zodResolver(SignupSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  const { reset: resetSignUp } = signUp;
  const { mutate: googleSignIn } = google;
  const signInWithGoogle = useCallback(
    (idToken: string) => {
      resetSignUp();
      googleSignIn({ idToken });
    },
    [resetSignUp, googleSignIn],
  );

  const failure = signUp.error ?? google.error;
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
            signUp.mutate(values);
          })(event);
        }}
      >
        <FormField label={t('signUp.name')} error={fieldError(errors.name?.message)}>
          <AuthInput
            autoComplete="name"
            placeholder={t('signUp.namePlaceholder')}
            {...register('name')}
          />
        </FormField>
        <FormField label={t('signUp.email')} error={fieldError(errors.email?.message)}>
          <AuthInput
            type="email"
            autoComplete="email"
            dir="ltr"
            placeholder={t('signUp.emailPlaceholder')}
            className="text-start"
            {...register('email')}
          />
        </FormField>
        <FormField
          label={t('signUp.password')}
          hint={t('signUp.passwordHint')}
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
        {failure ? <AuthAlert>{t(`errors.${apiErrorKey(failure)}`)}</AuthAlert> : null}
        <AuthSubmit loading={signUp.isPending}>
          {signUp.isPending ? t('signUp.submitting') : t('signUp.submit')}
        </AuthSubmit>
      </form>
      <p className="text-muted-foreground text-center text-[13px]">
        {t('signUp.haveAccount')}{' '}
        <Link
          href={next === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(next)}`}
          className="text-primary font-semibold underline-offset-2 hover:underline"
        >
          {t('signUp.signIn')}
        </Link>
      </p>
    </div>
  );
}
