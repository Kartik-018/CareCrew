import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { SignedIn } from '@carecrew/auth';
import { Office, type DeskOptions } from '@carecrew/office';
import type { StaffIdentity } from '@carecrew/security';
import { getRuntime } from './runtime';

/** Who is using the app, or nothing if nobody is signed in. Read once per request. */
export const signedIn = cache(async (): Promise<SignedIn | undefined> => {
  const { auth } = await getRuntime();
  // Not from `headers()`: after a change of role, only `cookies()` has the new cookie.
  return auth.identify(new Headers({ cookie: (await cookies()).toString() }));
});

/** Every staff page, download and change starts here. Anyone who is not signed in goes to the sign-in page. */
export async function currentStaff(): Promise<StaffIdentity> {
  const person = await signedIn();
  if (!person) redirect('/sign-in');
  return person.staff;
}

/** Opens one part of the office as the signed-in person. */
export async function getDesk<D>(Type: new (options: DeskOptions) => D): Promise<D> {
  const [runtime, staff] = await Promise.all([getRuntime(), currentStaff()]);
  return new Type({ ...runtime, staff });
}

export const getOffice = (): Promise<Office> => getDesk(Office);
