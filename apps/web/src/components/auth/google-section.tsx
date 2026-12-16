'use client';

import { useTranslations } from 'next-intl';

import { googleClientId } from '@/lib/auth/google-identity';

import { GoogleSignInButton } from './google-sign-in-button';

interface GoogleSectionProps {
  onCredential: (idToken: string) => void;
  pending: boolean;
}

/**
 * Google's button and the "or" divider above the email form. Not rendered at all when the
 * deployment has no `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (Google sign-in is optional).
 */
export function GoogleSection({ onCredential, pending }: GoogleSectionProps) {
  const t = useTranslations('auth');
  const clientId = googleClientId();
  if (!clientId) return null;

  return (
    <>
      <GoogleSignInButton clientId={clientId} onCredential={onCredential} />
      {pending ? (
        <p role="status" className="text-muted-foreground text-center text-sm">
          {t('google.signingIn')}
        </p>
      ) : null}
      <div
        className="text-muted-foreground flex items-center gap-2.5 text-[13px]"
        aria-hidden="true"
      >
        <span className="h-px flex-1 bg-[#E4DEF5]" />
        {t('or')}
        <span className="h-px flex-1 bg-[#E4DEF5]" />
      </div>
    </>
  );
}
