import { getTranslations } from 'next-intl/server';
import { ROLES, type Doctor, type Staff } from '@carecrew/core';
import { SetupDesk } from '@carecrew/office';
import { ActionButton, ActionForm } from '@/components/actions';
import { Badge, Field, Fold, Tick } from '@/components/page-parts';
import { inviteStaff, saveStaff } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

async function StaffFields({ person, doctors }: { person?: Staff; doctors: readonly Doctor[] }) {
  const t = await getTranslations();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('settings.staffName')}>
          <input name="name" className="field" required maxLength={100} defaultValue={person?.name} />
        </Field>
        <Field label={t('settings.email')}>
          <input name="email" type="email" className="field" required maxLength={200} defaultValue={person?.email} />
        </Field>
        <Field label={t('settings.role')}>
          <select name="role" className="field" defaultValue={person?.role ?? 'receptionist'}>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {t(`roles.${role}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('settings.doctorOf')} hint={t('settings.doctorOfHint')}>
          <select name="doctorId" className="field" defaultValue={person?.doctorId ?? ''}>
            <option value="">{t('settings.noDoctor')}</option>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        <Tick name="onDuty" label={t('settings.onDuty')} hint={t('settings.onDutyHint')} isOn={person?.onDuty ?? true} />
        <Tick name="active" label={t('settings.staffActive')} isOn={person?.active ?? true} />
      </div>
    </>
  );
}

export async function StaffSection() {
  const [desk, t] = await Promise.all([getDesk(SetupDesk), getTranslations()]);
  const [people, doctors] = await Promise.all([desk.staffList(), desk.doctors()]);
  return (
    <>
      <Fold title={t('settings.addStaff')}>
        <ActionForm submit={t('settings.addStaff')} run={saveStaff.bind(null, undefined)}>
          <StaffFields doctors={doctors} />
        </ActionForm>
      </Fold>
      <ul className="card divide-border divide-y py-0!">
        {people.map((person) => (
          <li key={person.id}>
            <details>
              <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="font-medium">{person.name}</span>
                <span className="text-muted text-sm">{person.email}</span>
                <span className="ml-auto flex gap-1.5">
                  <Badge>{t(`roles.${person.role}`)}</Badge>
                  {!person.active ? <Badge tone="wait">{t('settings.notActive')}</Badge> : person.onDuty && <Badge tone="good">{t('settings.onDuty')}</Badge>}
                </span>
              </summary>
              <div className="pb-5">
                <ActionForm submit={t('staff.save')} run={saveStaff.bind(null, person.id)} keep>
                  <StaffFields person={person} doctors={doctors} />
                </ActionForm>
                {person.active && (
                  <div className="border-border mt-5 border-t pt-4">
                    <p className="text-muted mb-2 text-sm">{t('settings.inviteHint')}</p>
                    <ActionButton label={t('settings.invite')} run={inviteStaff.bind(null, person.id)} />
                  </div>
                )}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
