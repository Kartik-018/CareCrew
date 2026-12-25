import { getLocale, getTranslations } from 'next-intl/server';
import { formatRupees } from '@carecrew/agents';
import { istDateKey, type Doctor } from '@carecrew/core';
import { SetupDesk } from '@carecrew/office';
import { ActionForm } from '@/components/actions';
import { DateList } from '@/components/date-list';
import { weekText, type WeekRange } from '@/components/format';
import { Badge, Field, Fold, Tick } from '@/components/page-parts';
import { WeekHours } from '@/components/week-hours';
import { getRuntime } from '@/server/runtime';
import { saveDoctor } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

/** One entry per stretch of time, so a break shows as the gap between two of them. */
export const sittingsOf = (doctor: Pick<Doctor, 'sessions'>): WeekRange[] =>
  doctor.sessions.flatMap(({ weekday, hours, breaks }) => {
    const pauses = [...breaks].sort((a, b) => a.start.localeCompare(b.start));
    const starts = [hours.start, ...pauses.map((pause) => pause.end)];
    const ends = [...pauses.map((pause) => pause.start), hours.end];
    return starts.map((start, index) => ({ weekday, start, end: ends[index] ?? hours.end }));
  });

async function DoctorFields({ doctor, today }: { doctor?: Doctor; today: string }) {
  const t = await getTranslations('settings');
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('doctorName')}>
          <input name="name" className="field" required maxLength={100} defaultValue={doctor?.name} />
        </Field>
        <Field label={t('speciality')}>
          <input name="speciality" className="field" required maxLength={100} defaultValue={doctor?.speciality} />
        </Field>
        <Field label={t('minutes')}>
          <input name="minutes" type="number" inputMode="numeric" className="field" required min={5} max={120} defaultValue={doctor?.consultMinutes ?? 15} />
        </Field>
        <Field label={t('fee')}>
          <input name="fee" type="number" inputMode="decimal" className="field" required min={0} step="0.01" defaultValue={doctor && doctor.feePaise / 100} />
        </Field>
      </div>
      <WeekHours name="sessions" title={t('sittings')} hint={t('sittingsHint')} empty={t('away')} initial={doctor ? sittingsOf(doctor) : []} />
      <DateList name="leaveDays" min={today} initial={doctor?.leaveDays.filter((day) => day >= today) ?? []} />
      <Tick name="active" label={t('active')} isOn={doctor?.active ?? true} />
    </>
  );
}

export async function DoctorsSection() {
  const [desk, { clock }, locale, t] = await Promise.all([getDesk(SetupDesk), getRuntime(), getLocale(), getTranslations()]);
  const doctors = await desk.doctors();
  const today = istDateKey(clock.now());
  return (
    <>
      <Fold title={t('settings.addDoctor')}>
        <ActionForm submit={t('settings.addDoctor')} run={saveDoctor.bind(null, undefined)}>
          <DoctorFields today={today} />
        </ActionForm>
      </Fold>
      <ul className="space-y-4">
        {doctors.map((doctor) => (
          <li key={doctor.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold">{doctor.name}</h3>
                <p className="text-muted text-sm">
                  {doctor.speciality} · {formatRupees(doctor.feePaise)} · {t('settings.perVisit', { minutes: doctor.consultMinutes })}
                </p>
              </div>
              {!doctor.active && <Badge tone="wait">{t('knowledge.doctorOff')}</Badge>}
            </div>
            <ul className="mt-2 text-sm">
              {weekText(locale, sittingsOf(doctor)).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <details className="mt-1">
              <summary className="text-link min-h-11 cursor-pointer py-3 text-sm">
                {t('settings.edit')} <span className="sr-only">{doctor.name}</span>
              </summary>
              <ActionForm submit={t('staff.save')} run={saveDoctor.bind(null, doctor.id)} keep>
                <DoctorFields doctor={doctor} today={today} />
              </ActionForm>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
