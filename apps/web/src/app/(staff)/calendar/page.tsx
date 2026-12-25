import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { fromIst, istDateKey, istDayAt } from '@carecrew/core';
import { VisitDesk } from '@carecrew/office';
import { CalendarBoard } from '@/components/calendar-board';
import { Allowed, PageTitle } from '@/components/page-parts';
import { formatter } from '@/components/format';
import { Time } from '@/components/time';
import { getRuntime } from '@/server/runtime';
import { getDesk } from '@/server/staff';

/** The day in the address, or today if it is missing or not a real date. */
function dayFrom(value: string | undefined, now: Date): Date {
  const [year, month, day] = (/^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '') ?? []).slice(1).map(Number);
  const date = year && month && day ? fromIst(year, month, day) : undefined;
  return date && istDateKey(date) === value ? date : istDayAt(now, 0);
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const [{ day }, { clock }, t, locale] = await Promise.all([searchParams, getRuntime(), getTranslations(), getLocale()]);
  const now = clock.now();
  const date = dayFrom(day, now);
  const isToday = istDateKey(date) === istDateKey(now);
  const title = formatter(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const time = formatter(locale, { hour: 'numeric', minute: '2-digit' });
  const linkTo = (days: number) => `/calendar?day=${istDateKey(istDayAt(date, days))}`;
  return (
    <>
      <PageTitle title={t('nav.calendar')} intro={t('calendar.intro')} />
      <Allowed permission="appointments.view">
        {async () => {
          const desk = await getDesk(VisitDesk);
          const canManage = desk.allows('appointments.manage');
          const [doctors, waitlist] = await Promise.all([desk.day(date), canManage ? desk.waitlist() : []]);
          return (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={linkTo(-1)} className="button-quiet px-3" aria-label={t('calendar.previous')}>
                  <ChevronLeft aria-hidden className="size-4" />
                </Link>
                <Link href={linkTo(1)} className="button-quiet px-3" aria-label={t('calendar.next')}>
                  <ChevronRight aria-hidden className="size-4" />
                </Link>
                {!isToday && (
                  <Link href="/calendar" className="button-quiet">
                    {t('calendar.today')}
                  </Link>
                )}
                <p className="ml-1 text-lg font-semibold">
                  {title.format(date)}
                  {isToday && <span className="text-muted font-normal"> · {t('calendar.today')}</span>}
                </p>
              </div>
              <CalendarBoard
                isToday={isToday}
                canManage={canManage}
                canFinish={desk.allows('visits.finish')}
                doctors={doctors.map((doctor) => ({
                  id: doctor.id,
                  name: doctor.name,
                  speciality: doctor.speciality,
                  free: doctor.free.map((at) => ({ at, time: time.format(new Date(at)) })),
                  visits: doctor.visits.map((visit) => ({
                    id: visit.id,
                    name: visit.patient.name,
                    phone: visit.patient.phone ?? t('staff.noPhone'),
                    at: visit.startsAt,
                    time: time.format(new Date(visit.startsAt)),
                    token: visit.token,
                    status: visit.status,
                    isNew: visit.visitType === 'new',
                    hasStarted: visit.startsAt <= now.toISOString(),
                  })),
                }))}
              />
              {canManage && (
                <section className="mt-8">
                  <h2 className="text-xl font-semibold">{t('calendar.waitlist')}</h2>
                  <p className="text-muted mb-3 text-sm">{t('calendar.waitlistIntro')}</p>
                  {waitlist.length === 0 ? (
                    <p className="text-muted">{t('calendar.waitlistEmpty')}</p>
                  ) : (
                    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {waitlist.map((entry) => (
                        <li key={entry.id} className="card">
                          <div className="flex justify-between gap-2">
                            <p className="font-medium">{entry.patient.name}</p>
                            {entry.offered && <span className="badge border-success">{t('calendar.offered')}</span>}
                          </div>
                          <p className="text-muted text-sm">
                            {entry.patient.phone ?? t('staff.noPhone')} · {entry.doctorName}
                          </p>
                          <p className="mt-1">
                            <Time at={entry.from} /> – <Time at={entry.until} />
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </>
          );
        }}
      </Allowed>
    </>
  );
}
