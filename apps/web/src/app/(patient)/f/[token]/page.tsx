import { getLocale, getTranslations } from 'next-intl/server';
import { LinkEnded } from '@/components/link-ended';
import { RegistrationForm } from '@/components/registration-form';
import { getRuntime } from '@/server/runtime';

export default async function RegistrationPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, { links }, t, locale] = await Promise.all([params, getRuntime(), getTranslations('form'), getLocale()]);
  const language = locale === 'hi' ? 'hi' : 'en';
  const form = await links.registration(token);
  if (!form) return <LinkEnded />;
  return (
    <>
      <h1 className="text-3xl font-semibold">{t('title')}</h1>
      <p className="text-muted mt-1 mb-6">{form.clinic.name}</p>
      <RegistrationForm token={token} name={form.patient.name} insurers={form.insurers} done={form.done} language={language} consentTexts={{ care: form.clinic.consentTexts.care[language], marketing: form.clinic.consentTexts.marketing[language], guardian: form.clinic.consentTexts.guardian[language] }} />
    </>
  );
}
