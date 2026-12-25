import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { SetPasswordForm } from '@/components/auth-forms';
import { getRuntime } from '@/server/runtime';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('choosePassword') };
}

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const [{ token }, { auth }, t] = await Promise.all([searchParams, getRuntime(), getTranslations('auth')]);
  const isOpen = typeof token === 'string' && (await auth.isLinkOpen(token));
  return (
    <section className="card mx-auto max-w-md">
      <h1 className="mb-4 text-2xl font-semibold">{t('choosePassword')}</h1>
      {isOpen ? (
        <SetPasswordForm token={token} />
      ) : (
        <>
          <p>{t('problem_link_ended')}</p>
          <Link href="/forgot-password" className="button-quiet mt-4">
            {t('newLink')}
          </Link>
        </>
      )}
    </section>
  );
}
