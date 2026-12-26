import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale } from 'next-intl/server';
import { ThemeProvider } from 'next-themes';
import type { ReactNode } from 'react';
import { brand } from '@carecrew/config/brand';
import { Header } from '@/components/header';
import { getRuntime } from '@/server/runtime';
import './globals.css';

export const metadata: Metadata = { title: { default: brand.name, template: `%s | ${brand.name}` }, description: brand.tagline };
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f5f0' },
    { media: '(prefers-color-scheme: dark)', color: '#0c1618' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [locale, { env }, sent] = await Promise.all([getLocale(), getRuntime(), headers()]);
  return (
    <html lang={locale} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider>
          <ThemeProvider attribute="class" disableTransitionOnChange nonce={sent.get('x-nonce') ?? undefined}>
            <Header isDemo={env.DEMO_MODE} />
            {children}
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
