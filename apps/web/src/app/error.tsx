'use client';

import { Problem } from '@/components/problem';

export default function PageError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main id="content" className="px-4">
      <Problem retry={retry} />
    </main>
  );
}
