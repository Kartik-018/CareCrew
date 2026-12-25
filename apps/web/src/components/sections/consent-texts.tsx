import { getTranslations } from 'next-intl/server';
import { PrivacyDesk } from '@carecrew/office';
import { ActionForm } from '@/components/actions';
import { Field } from '@/components/page-parts';
import { saveConsentTexts } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';
import { LANGUAGES } from './agents';

export async function ConsentTextsSection() {
  const [desk, t] = await Promise.all([getDesk(PrivacyDesk), getTranslations()]);
  const { consentTexts } = await desk.clinic();
  return (
    <section className="card">
      <h2 className="text-xl font-semibold">{t('privacy.texts')}</h2>
      <p className="text-muted mt-1 mb-4 text-sm">{t('privacy.textsHint')}</p>
      <ActionForm submit={t('privacy.textsSaved')} run={saveConsentTexts} keep>
        {(['care', 'marketing', 'guardian'] as const).map((purpose) => (
          <fieldset key={purpose}>
            <legend className="mb-2 font-medium">{t(`patients.purpose_${purpose}`)}</legend>
            <div className="grid gap-4 lg:grid-cols-3">
              {(['en', 'hi', 'hinglish'] as const).map((language) => (
                <Field key={language} label={LANGUAGES[language]}>
                  <textarea name={`${purpose}.${language}`} lang={language === 'hi' ? 'hi' : 'en'} className="field min-h-32 py-2" required maxLength={1_000} defaultValue={consentTexts[purpose][language]} />
                </Field>
              ))}
            </div>
          </fieldset>
        ))}
      </ActionForm>
    </section>
  );
}
