import type { ReactNode } from 'react';

interface AuthCardProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

/** The centred white card of the prototype's sign-in screen (440 px, 2 px lilac border, 26 px radius). */
export function AuthCard({ title, subtitle, children }: AuthCardProps) {
  return (
    <section className="border-lilac mx-auto my-5 flex w-full max-w-[440px] flex-col gap-3.5 rounded-[26px] border-2 bg-white p-6 sm:p-[34px]">
      <h1 className="font-display text-[28px] leading-tight font-black">{title}</h1>
      <p className="text-muted-foreground">{subtitle}</p>
      {children}
    </section>
  );
}
