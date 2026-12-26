import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { formatRupees } from '@carecrew/agents';
import type { Entities } from '@carecrew/core';
import { SetupDesk } from '@carecrew/office';
import { ActionForm, ConfirmButton } from '@/components/actions';
import { weekText } from '@/components/format';
import { Badge, Field, Fold } from '@/components/page-parts';
import { deleteKnowledge, saveKnowledge } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';
import { sittingsOf } from './doctors';

const KINDS = ['service', 'package', 'preparation', 'insurance', 'faq', 'policy'] as const;

async function EntryFields({ entry }: { entry?: Entities['knowledge'] }) {
  const t = await getTranslations('knowledge');
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('kind')}>
          <select name="kind" className="field" defaultValue={entry?.kind}>
            {KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(kind)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('entryTitle')}>
          <input name="title" className="field" required maxLength={100} defaultValue={entry?.title} />
        </Field>
        <Field label={t('price')} hint={t('priceHint')}>
          <input name="price" type="number" inputMode="decimal" className="field" min={0} step="0.01" defaultValue={entry?.pricePaise === undefined ? undefined : entry.pricePaise / 100} />
        </Field>
      </div>
      <Field label={t('body')} hint={t('bodyHint')}>
        <textarea name="body" className="field min-h-24 py-2" required maxLength={2_000} defaultValue={entry?.body} />
      </Field>
    </>
  );
}

export async function KnowledgeSection() {
  const [desk, locale, t] = await Promise.all([getDesk(SetupDesk), getLocale(), getTranslations()]);
  const [entries, doctors] = await Promise.all([desk.knowledge(), desk.doctors()]);
  return (
    <>
      <Fold title={t('knowledge.add')}>
        <ActionForm submit={t('knowledge.addSubmit')} run={saveKnowledge.bind(null, undefined)}>
          <EntryFields />
        </ActionForm>
      </Fold>
      <section className="card mb-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">{t('knowledge.doctors')}</h2>
          <Link href="/settings/doctors" className="button-quiet" aria-label={`${t('knowledge.doctors')}: ${t('knowledge.change')}`}>
            {t('knowledge.change')}
          </Link>
        </div>
        <ul className="divide-border mt-2 divide-y">
          {doctors.map((doctor) => (
            <li key={doctor.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
              <span>
                <span className="font-medium">{doctor.name}</span> <span className="text-muted">{doctor.speciality}</span> {!doctor.active && <Badge tone="wait">{t('knowledge.doctorOff')}</Badge>}
                <span className="block text-sm">{weekText(locale, sittingsOf(doctor)).join('; ')}</span>
              </span>
              <span className="font-serif text-lg font-semibold">{formatRupees(doctor.feePaise)}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="grid items-start gap-x-6 gap-y-7 lg:grid-cols-2">
        {KINDS.map((kind) => {
          const own = entries.filter((entry) => entry.kind === kind);
          return (
            <section key={kind}>
              <h2 className="mb-3 text-xl font-semibold">{t(`knowledge.${kind}`)}</h2>
              {own.length === 0 && <p className="text-muted">{t('knowledge.none')}</p>}
              <ul className="space-y-3">
                {own.map((entry) => (
                  <li key={entry.id} className="card">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold">{entry.title}</h3>
                      {entry.pricePaise !== undefined && <span className="font-serif text-lg font-semibold">{formatRupees(entry.pricePaise)}</span>}
                    </div>
                    <p className="mt-1 wrap-anywhere whitespace-pre-line">{entry.body}</p>
                    <details className="mt-1">
                      <summary className="text-link min-h-11 cursor-pointer py-3 text-sm">
                        {t('knowledge.edit')} <span className="sr-only">{entry.title}</span>
                      </summary>
                      <ActionForm submit={t('staff.save')} run={saveKnowledge.bind(null, entry.id)} keep>
                        <EntryFields entry={entry} />
                      </ActionForm>
                      <div className="mt-4">
                        <ConfirmButton label={t('knowledge.remove')} question={t('knowledge.removeSure', { title: entry.title })} confirm={t('knowledge.removeConfirm')} run={deleteKnowledge.bind(null, entry.id)} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
