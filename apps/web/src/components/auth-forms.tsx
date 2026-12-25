'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useActionState, useId, type ReactNode } from 'react';
import { MIN_PASSWORD } from '@carecrew/auth/limits';
import { changePassword, requestPassword, setPassword, signIn, type AuthState } from '@/server/auth-actions';

type Action = (state: AuthState, form: FormData) => Promise<AuthState>;

function Input({ label, hint, ...input }: { label: string; hint?: string; name: string; type: 'email' | 'password'; autoComplete: string; autoFocus?: boolean; minLength?: number }) {
  const id = useId();
  return (
    <div>
      <label className="block text-sm font-medium">
        {label}
        <input className="field" required maxLength={input.type === 'email' ? 200 : 128} aria-describedby={hint && id} {...input} />
      </label>
      {hint && (
        <p id={id} className="text-muted mt-1 text-xs">
          {hint}
        </p>
      )}
    </div>
  );
}

/** One of the forms below. They also work before the page's script has loaded. */
function AuthForm({ action, submit, children, done }: { action: Action; submit: string; children: ReactNode; done: ReactNode }) {
  const t = useTranslations('auth');
  const [state, run, isPending] = useActionState(action, {});
  if (state.done) return <div role="status">{done}</div>;
  return (
    <form action={run} className="space-y-4">
      {children}
      <button type="submit" className="button-primary w-full" disabled={isPending}>
        {submit}
      </button>
      <p role="alert" className={state.problem ? 'border-warning border-l-4 pl-3 text-sm' : ''}>
        {state.problem && t(`problem_${state.problem}`)}
      </p>
    </form>
  );
}

export function SignInForm({ next }: { next: string }) {
  const t = useTranslations('auth');
  return (
    <AuthForm action={signIn} submit={t('signIn')} done={null}>
      <input type="hidden" name="next" value={next} />
      <Input label={t('email')} name="email" type="email" autoComplete="username" />
      <Input label={t('password')} name="password" type="password" autoComplete="current-password" />
    </AuthForm>
  );
}

export function ForgotForm({ isDemo }: { isDemo: boolean }) {
  const t = useTranslations('auth');
  const done = (
    <>
      <p>{t('forgotDone')}</p>
      {isDemo && (
        <Link href="/demo-inbox" className="button-quiet mt-4">
          {t('openInbox')}
        </Link>
      )}
    </>
  );
  return (
    <AuthForm action={requestPassword} submit={t('sendLink')} done={done}>
      <Input label={t('email')} name="email" type="email" autoComplete="username" autoFocus />
    </AuthForm>
  );
}

function NewPassword() {
  const t = useTranslations('auth');
  return (
    <>
      <Input label={t('newPassword')} hint={t('passwordHint', { count: MIN_PASSWORD })} name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} />
      <Input label={t('again')} name="again" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} />
    </>
  );
}

export function SetPasswordForm({ token }: { token: string }) {
  const t = useTranslations('auth');
  const done = (
    <>
      <p>{t('passwordSaved')}</p>
      <Link href="/sign-in" className="button-primary mt-4">
        {t('signIn')}
      </Link>
    </>
  );
  return (
    <AuthForm action={setPassword} submit={t('savePassword')} done={done}>
      <input type="hidden" name="token" value={token} />
      <NewPassword />
    </AuthForm>
  );
}

export function ChangePasswordForm() {
  const t = useTranslations('auth');
  return (
    <AuthForm action={changePassword} submit={t('savePassword')} done={<p>{t('passwordChanged')}</p>}>
      <Input label={t('currentPassword')} name="current" type="password" autoComplete="current-password" />
      <NewPassword />
    </AuthForm>
  );
}
