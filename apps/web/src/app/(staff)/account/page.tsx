import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ChangePasswordForm } from '@/components/auth-forms';
import { PageTitle } from '@/components/page-parts';
import { signedIn } from '@/server/staff';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('account') };
}

export default async function AccountPage() {
  const [person, t] = await Promise.all([signedIn(), getTranslations()]);
  if (!person) redirect('/sign-in');
  return (
    <>
      <PageTitle title={t('auth.account')} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="card">
          <h2 className="text-xl font-semibold">{person.name}</h2>
          <p className="mt-1">{t(`roles.${person.staff.role}`)}</p>
          <p className="text-muted">{person.email}</p>
          <p className="text-muted mt-4 text-sm">{t('auth.accountText')}</p>
        </section>
        <section className="card">
          <h2 className="mb-4 text-xl font-semibold">{t('auth.changePassword')}</h2>
          <ChangePasswordForm />
        </section>
      </div>
    </>
  );
}
