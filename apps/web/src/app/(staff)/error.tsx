'use client';

import { Problem } from '@/components/problem';

/** Keeps the menu, so staff can go on with something else. */
export default function StaffPageError({ retry }: { error: unknown; retry: () => void }) {
  return <Problem retry={retry} />;
}
