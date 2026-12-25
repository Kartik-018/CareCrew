import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ForgotForm } from '@/components/auth-forms';
import { getRuntime } from '@/server/runtime';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('forgotTitle') };
}

export default async function ForgotPasswordPage() {
  const [{ env }, t] = await Promise.all([getRuntime(), getTranslations('auth')]);
  return (
    <section className="card mx-auto max-w-md">
      <h1 className="text-2xl font-semibold">{t('forgotTitle')}</h1>
      <p className="text-muted mt-1 mb-4">{t('forgotText')}</p>
      <ForgotForm isDemo={env.DEMO_MODE} />
      <Link href="/sign-in" className="text-link mt-3 inline-flex min-h-11 items-center text-sm underline-offset-2 hover:underline">
        {t('backToSignIn')}
      </Link>
    </section>
  );
}
