import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { ROLES, type Role } from '@carecrew/core';
import { DEMO_CLINIC_ID } from '@carecrew/demo';
import { Office, type DeskOptions } from '@carecrew/office';
import type { StaffIdentity } from '@carecrew/security';
import { getRuntime } from './runtime';

export const ROLE_COOKIE = 'carecrew-demo-role';

/** Who is using the app. Until sign-in is built, this is a demo account chosen in the header. */
export const currentStaff = cache(async (): Promise<StaffIdentity> => {
  const { env, store } = await getRuntime();
  if (!env.DEMO_MODE) throw new Error('Staff sign-in is not built yet, so only demo mode can be used');
  const chosen = (await cookies()).get(ROLE_COOKIE)?.value;
  const role: Role = ROLES.find((item) => item === chosen) ?? 'receptionist';
  const [person] = await store.forClinic(DEMO_CLINIC_ID).staff.list({ where: { role, active: true }, limit: 1 });
  if (!person) throw new Error('This demo account does not exist');
  return { staffId: person.id, clinicId: person.clinicId, role: person.role, doctorId: person.doctorId };
});

/** Opens one part of the office as the signed-in person. */
export async function getDesk<D>(Type: new (options: DeskOptions) => D): Promise<D> {
  const [runtime, staff] = await Promise.all([getRuntime(), currentStaff()]);
  return new Type({ ...runtime, staff });
}

export const getOffice = (): Promise<Office> => getDesk(Office);
