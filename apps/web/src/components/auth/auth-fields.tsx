import { Button, type ButtonProps } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

import type { ComponentProps } from 'react';

/** The prototype's auth inputs: 2 px lilac border, 12 px radius, 48 px tall. */
export function AuthInput({ className, ...props }: ComponentProps<'input'>) {
  return (
    <Input
      className={cn('min-h-12 rounded-xl border-2 border-[#E4DEF5] px-3 text-base', className)}
      {...props}
    />
  );
}

/** The red full-width submit button of the prototype's sign-in card. */
export function AuthSubmit({ className, ...props }: ButtonProps) {
  return (
    <Button
      type="submit"
      className={cn('min-h-[52px] w-full rounded-[14px] text-base font-extrabold', className)}
      {...props}
    />
  );
}

/** The API's answer, shown above the submit button. */
export function AuthAlert({ children }: { children: string }) {
  return (
    <p role="alert" className="text-danger rounded-xl bg-red-50 px-3 py-2 text-sm">
      {children}
    </p>
  );
}
