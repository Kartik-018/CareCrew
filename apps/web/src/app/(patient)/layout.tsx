import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** Private links must not appear in search results or be passed on to other sites. */
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function PatientLayout({ children }: { children: ReactNode }) {
  return (
    <main id="content" className="mx-auto max-w-xl px-4 py-8">
      {children}
    </main>
  );
}
