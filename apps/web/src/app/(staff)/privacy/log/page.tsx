import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { PrivacyDesk } from '@carecrew/office';
import { Allowed, Badge, Empty, Field } from '@/components/page-parts';
import { Time } from '@/components/time';
import { staffText } from '@/i18n/staff-text';
import { getDesk } from '@/server/staff';

const ACTIONS = ['view', 'create', 'update', 'delete', 'export', 'message', 'sign_in', 'denied'] as const;
/** Worth a second look when someone goes through the list. */
const NOTABLE: readonly string[] = ['denied', 'export', 'delete'];

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ action?: string; staff?: string; before?: string }> }) {
  const [query, t, locale] = await Promise.all([searchParams, getTranslations(), getLocale()]);
  const action = ACTIONS.find((item) => item === query.action);
  /** Labels for values that come from the data, so new ones still show something. */
  const say = (key: string, fallback: string) => {
    const known = key as Parameters<typeof t>[0];
    return t.has(known) ? t(known) : fallback;
  };
  return (
    <Allowed permission="privacy.manage">
      {async () => {
        const { rows, staff, next } = await (await getDesk(PrivacyDesk)).auditLog({ action, staffId: query.staff === '' ? undefined : query.staff, before: query.before });
        const filters = new URLSearchParams({ ...(action && { action }), ...(query.staff && { staff: query.staff }) });
        return (
          <>
            <p className="text-muted mb-4">{t('privacy.logIntro')}</p>
            <form className="mb-5 flex flex-wrap items-end gap-3">
              <Field label={t('privacy.what')}>
                <select name="action" className="field" defaultValue={action ?? ''}>
                  <option value="">{t('privacy.everything')}</option>
                  {ACTIONS.map((item) => (
                    <option key={item} value={item}>
                      {t(`privacy.action_${item}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('privacy.who')}>
                <select name="staff" className="field" defaultValue={query.staff ?? ''}>
                  <option value="">{t('privacy.everyone')}</option>
                  {staff.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="submit" className="button-primary">
                {t('privacy.show')}
              </button>
            </form>
            {rows.length === 0 ? (
              <Empty>{t('privacy.noEntries')}</Empty>
            ) : (
              <ul className="card divide-border divide-y p-0!">
                {rows.map((row) => (
                  <li key={row.id} className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[9rem_10rem_9rem_1fr] sm:items-baseline sm:px-5">
                    <Time at={row.at} />
                    <span className="font-medium">{row.isStaff ? row.who : row.who === 'system' ? t('privacy.system') : say(`agents.${row.who}`, row.who)}</span>
                    <span>
                      <Badge tone={NOTABLE.includes(row.action) ? 'wait' : 'plain'}>{t(`privacy.action_${row.action}`)}</Badge>
                    </span>
                    <span>
                      {say(`privacy.entity_${row.entity}`, row.entity)}
                      {row.patient && <span className="text-muted"> · {row.patient}</span>}
                      {row.detail && <span className="text-muted block">{staffText(locale, row.detail)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex gap-3">
              {query.before && (
                <Link href={`/privacy/log?${filters}`} className="button-quiet">
                  {t('staff.newest')}
                </Link>
              )}
              {next && (
                <Link href={`/privacy/log?${new URLSearchParams([...filters, ['before', next]])}`} className="button-quiet">
                  {t('staff.older')}
                </Link>
              )}
            </div>
          </>
        );
      }}
    </Allowed>
  );
}
