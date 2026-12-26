import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ConversationFilter } from '@carecrew/office';
import { Allowed, Empty, PageTitle } from '@/components/page-parts';
import { Time } from '@/components/time';
import { staffText } from '@/i18n/staff-text';
import { getOffice } from '@/server/staff';

/** A busy clinic has thousands of chats, and this page refreshes itself, so it shows a part of them. */
const PAGE = 50;
const MOST = 500;
const FILTERS: readonly ConversationFilter[] = ['all', 'needs_staff', 'new', 'booked', 'emergency'];

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ show?: string | string[]; count?: string | string[] }> }) {
  const [{ show, count }, t, locale] = await Promise.all([searchParams, getTranslations(), getLocale()]);
  const filter = FILTERS.find((item) => item === show) ?? 'all';
  const size = Math.min(MOST, Math.max(PAGE, Math.trunc(Number(count)) || PAGE));
  return (
    <>
      <PageTitle title={t('nav.inbox')} />
      <Allowed permission="patients.view">
        {async () => {
          const found = await (await getOffice()).conversations(filter, size + 1);
          const conversations = found.slice(0, size);
          return (
            <>
              <nav aria-label={t('staff.status')} className="mb-4 flex gap-2 overflow-x-auto pb-1">
                {FILTERS.map((item) => (
                  <Link key={item} href={`/inbox?show=${item}`} aria-current={item === filter ? 'page' : undefined} className={`shrink-0 ${item === filter ? 'button-primary' : 'button-quiet'}`}>
                    {item === 'all' ? t('staff.all') : t(`status.${item}`)}
                  </Link>
                ))}
              </nav>
              {conversations.length === 0 ? (
                <Empty>{t('staff.noConversations')}</Empty>
              ) : (
                <ul className="card divide-border divide-y p-0 sm:p-0">
                  {conversations.map((item) => (
                    <li key={item.id}>
                      <Link href={`/inbox/${item.id}`} className="hover:bg-background flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                        <span className="min-w-0 flex-1 basis-48">
                          <span className="font-medium">{item.patient.name}</span>
                          <span className="text-muted block truncate text-sm">{item.preview === '' && item.media ? t(`staff.file_${item.media}`) : (item.preview ?? t('staff.hidden'))}</span>
                          {item.task && <span className="border-warning mt-1 block border-l-4 pl-2 text-sm">{item.task.reason === undefined ? t('staff.taskUnclear') : staffText(locale, item.task.reason)}</span>}
                        </span>
                        <span className={`rounded-full border px-3 py-1 text-xs font-medium ${item.status === 'emergency' ? 'border-emergency text-alarm' : item.status === 'needs_staff' ? 'border-warning' : 'border-border text-muted'}`}>{t(`status.${item.status}`)}</span>
                        <Time at={item.at} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {found.length > size && size < MOST && (
                <Link href={`/inbox?show=${filter}&count=${size + PAGE}`} scroll={false} className="button-quiet mt-4">
                  {t('staff.older')}
                </Link>
              )}
            </>
          );
        }}
      </Allowed>
    </>
  );
}
