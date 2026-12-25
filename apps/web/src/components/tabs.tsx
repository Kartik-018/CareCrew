'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** Links between the parts of one page. The row scrolls sideways on a phone. */
export function Tabs({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const path = usePathname();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path]);
  return (
    <nav aria-label={label} className="border-border mb-5 overflow-x-auto border-b">
      <ul ref={list} className="flex">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={path === item.href ? 'page' : undefined}
              className={`flex min-h-11 items-center border-b-2 px-4 text-sm whitespace-nowrap ${path === item.href ? 'border-primary font-semibold' : 'text-muted hover:text-text border-transparent'}`}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
