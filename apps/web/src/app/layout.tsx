import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale } from 'next-intl/server';
import { ThemeProvider } from 'next-themes';
import type { ReactNode } from 'react';
import { brand } from '@carecrew/config/brand';
import { Header } from '@/components/header';
import { StaffBar } from '@/components/staff-bar';
import './globals.css';

export const metadata: Metadata = { title: { default: brand.name, template: `%s | ${brand.name}` }, description: brand.tagline };
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f5f0' },
    { media: '(prefers-color-scheme: dark)', color: '#0c1618' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={await getLocale()} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider>
          <ThemeProvider attribute="class" disableTransitionOnChange>
            <Header />
            <StaffBar />
            <main id="content" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
              {children}
            </main>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
