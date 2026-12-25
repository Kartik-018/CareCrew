import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** The link in an email holds a secret, so it must not be passed on to other sites. */
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="content" className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
      {children}
    </main>
  );
}
