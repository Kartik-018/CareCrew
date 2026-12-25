import type { ReactNode } from 'react';
import { StaffBar } from '@/components/staff-bar';

export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <StaffBar />
      <main id="content" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {children}
      </main>
    </>
  );
}
