import { ClipboardCheck, HeartPulse, MessagesSquare } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { brand } from '@carecrew/config/brand';
import { ROLES } from '@carecrew/core';
import { DEMO_PASSWORD } from '@carecrew/demo';
import { SignInForm } from '@/components/auth-forms';
import { enterDemo, signInWithGoogle } from '@/server/auth-actions';
import { getRuntime } from '@/server/runtime';
import { signedIn } from '@/server/staff';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('signIn') };
}

const POINTS = [
  { name: 'pointAnswers', Icon: MessagesSquare },
  { name: 'pointSafety', Icon: HeartPulse },
  { name: 'pointPeople', Icon: ClipboardCheck },
] as const;

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[]; problem?: string }> }) {
  if (await signedIn()) redirect('/home');
  const [query, { env, auth }, locale, t] = await Promise.all([searchParams, getRuntime(), getLocale(), getTranslations()]);
  const next = typeof query.next === 'string' ? query.next : '/home';
  return (
    <div className="grid items-start gap-10 lg:grid-cols-2">
      <div className="lg:pt-8">
        <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">{locale === 'hi' ? brand.taglineHi : brand.tagline}</h1>
        <ul className="mt-6 hidden space-y-4 sm:block">
          {POINTS.map(({ name, Icon }) => (
            <li key={name} className="flex gap-3">
              <Icon aria-hidden className="text-primary mt-0.5 size-5 shrink-0" />
              {t(`auth.${name}`)}
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-5">
        {env.DEMO_MODE && (
          <section className="card">
            <h2 className="text-xl font-semibold">{t('auth.demoTitle')}</h2>
            <p className="text-muted mt-1 text-sm">{t('auth.demoText')}</p>
            <form action={enterDemo} className="mt-4 grid grid-cols-2 gap-2">
              <input type="hidden" name="next" value={next} />
              {ROLES.map((role) => (
                <button key={role} name="role" value={role} className="border-border hover:border-primary hover:bg-background min-h-16 rounded-xl border px-3 py-2 text-left">
                  <span className="block font-medium">{t(`roles.${role}`)}</span>
                  <span className="text-muted block text-xs">{t(`auth.role_${role}`)}</span>
                </button>
              ))}
            </form>
          </section>
        )}
        <section className="card">
          <h2 className="mb-4 text-xl font-semibold">{t('auth.signIn')}</h2>
          {query.problem === 'google' && (
            <p role="alert" className="border-warning mb-4 border-l-4 pl-3 text-sm">
              {t('auth.googleFailed')}
            </p>
          )}
          <SignInForm next={next} />
          {auth.hasGoogle && (
            <form action={signInWithGoogle} className="mt-3">
              <button type="submit" className="button-quiet w-full">
                {t('auth.google')}
              </button>
            </form>
          )}
          <Link href="/forgot-password" className="text-link mt-3 inline-flex min-h-11 items-center text-sm underline-offset-2 hover:underline">
            {t('auth.forgot')}
          </Link>
          {env.DEMO_MODE && (
            <p className="text-muted border-border mt-2 border-t pt-3 text-xs">
              {t('auth.demoPassword')} <code className="text-text">receptionist@demo-clinic.example</code>, <code className="text-text">{DEMO_PASSWORD}</code>
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
