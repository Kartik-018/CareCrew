'use client';

import { Languages, SunMoon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useTransition } from 'react';
import { brand } from '@carecrew/config/brand';
import { setLanguage } from '@/server/preferences';

export function Header({ isDemo }: { isDemo: boolean }) {
  const t = useTranslations('shell');
  const locale = useLocale();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [isPending, startTransition] = useTransition();
  const other = locale === 'hi' ? 'en' : 'hi';

  return (
    <header className="border-border bg-surface border-b">
      <a href="#content" className="button-primary sr-only focus:not-sr-only focus:absolute focus:m-2 focus:inline-flex">
        {t('skip')}
      </a>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 sm:px-6">
        <span className="font-serif text-xl font-semibold">{brand.logoText}</span>
        {isDemo && <p className="text-muted order-last w-full text-xs sm:order-none sm:w-auto sm:flex-1">{t('demo')}</p>}
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            lang={other}
            className="button-quiet"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                await setLanguage(other);
                router.refresh();
              })
            }
          >
            <Languages aria-hidden className="size-4" />
            {t('language')}
          </button>
          <button type="button" className="button-quiet" aria-label={t('theme')} onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
            <SunMoon aria-hidden className="size-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
