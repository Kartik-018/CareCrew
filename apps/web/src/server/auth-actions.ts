'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { AuthCookie, ChangeResult, PasswordResult, SignInResult } from '@carecrew/auth';
import { ROLES, type Role } from '@carecrew/core';
import { DEMO_CLINIC_ID, DEMO_CLINIC_IDS, DEMO_PASSWORD } from '@carecrew/demo';
import { getRuntime } from './runtime';

type ProblemOf<Result> = Result extends { ok: false; problem: infer Problem } ? Problem : never;
export type AuthProblem = ProblemOf<SignInResult | PasswordResult | ChangeResult> | 'different';
export interface AuthState {
  problem?: AuthProblem;
  done?: boolean;
}

const field = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

/** The last address was added by the server nearest to the app. Earlier ones can be made up by the sender. */
async function sender(): Promise<string> {
  return (await headers()).get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'direct';
}

async function keep(changes: AuthCookie[]): Promise<void> {
  const jar = await cookies();
  for (const { name, value, options } of changes) jar.set(name, value, options);
}

/** Only pages of this app, so a link in an email cannot send people to another site after they sign in. */
async function pageInApp(path: string): Promise<string> {
  const { APP_URL } = (await getRuntime()).env;
  const base = new URL(APP_URL);
  const target = URL.canParse(path, base) ? new URL(path, base) : base;
  return path.startsWith('/') && target.origin === base.origin && !target.pathname.startsWith('//') ? `${target.pathname}${target.search}` : '/home';
}

export async function signIn(_state: AuthState, form: FormData): Promise<AuthState> {
  const { auth } = await getRuntime();
  const result = await auth.signIn({ email: field(form, 'email'), password: field(form, 'password'), from: await sender() });
  if (!result.ok) return { problem: result.problem };
  await keep(result.cookies);
  redirect(await pageInApp(field(form, 'next')));
}

/** In demo mode, anyone can enter as any of the invented staff. */
async function enterAs(role: Role): Promise<void> {
  const { env, auth, store } = await getRuntime();
  if (!env.DEMO_MODE) throw new Error('This works only in demo mode');
  const [person] = await store.forClinic(DEMO_CLINIC_ID).staff.list({ where: { role, active: true }, limit: 1 });
  if (!person) throw new Error('This demo account does not exist');
  const attempt = () => auth.signIn({ email: person.email, password: DEMO_PASSWORD, from: 'demo' });
  let result = await attempt();
  if (!result.ok) {
    // Someone tried out "Forgot your password?" with this account.
    await auth.setDemoAccounts(DEMO_CLINIC_IDS, DEMO_PASSWORD);
    result = await attempt();
  }
  if (!result.ok) throw new Error('The demo account could not be opened');
  await auth.signOut(new Headers(await headers()));
  await keep(result.cookies);
}

const roleFrom = (value: string): Role => ROLES.find((role) => role === value) ?? 'receptionist';

export async function enterDemo(form: FormData): Promise<void> {
  await enterAs(roleFrom(field(form, 'role')));
  redirect(await pageInApp(field(form, 'next')));
}
export async function switchDemoRole(role: string): Promise<void> {
  await enterAs(roleFrom(role));
  revalidatePath('/', 'layout');
}

export async function signInWithGoogle(): Promise<void> {
  const { auth } = await getRuntime();
  if (!auth.hasGoogle) redirect('/sign-in');
  const { url, cookies: changes } = await auth.startGoogle();
  await keep(changes);
  redirect(url);
}

export async function signOut(): Promise<void> {
  const { auth } = await getRuntime();
  await keep(await auth.signOut(new Headers(await headers())));
  redirect('/sign-in');
}

/** Always gives the same answer, so nobody can find out who works here. */
export async function requestPassword(_state: AuthState, form: FormData): Promise<AuthState> {
  const { auth } = await getRuntime();
  const email = field(form, 'email');
  if (email.includes('@')) await auth.requestReset(email, await sender()).catch(() => undefined);
  return { done: true };
}

export async function setPassword(_state: AuthState, form: FormData): Promise<AuthState> {
  const { auth } = await getRuntime();
  if (field(form, 'password') !== field(form, 'again')) return { problem: 'different' };
  const result = await auth.setPassword(field(form, 'token'), field(form, 'password'));
  return result.ok ? { done: true } : { problem: result.problem };
}

export async function changePassword(_state: AuthState, form: FormData): Promise<AuthState> {
  const { auth } = await getRuntime();
  if (field(form, 'password') !== field(form, 'again')) return { problem: 'different' };
  const result = await auth.changePassword(new Headers(await headers()), field(form, 'current'), field(form, 'password'));
  if (!result.ok) return { problem: result.problem };
  await keep(result.cookies);
  return { done: true };
}
