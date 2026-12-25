import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { APIError } from 'better-auth/api';
import { parseSetCookieHeader } from 'better-auth/cookies';
import { newId, type Clock, type Staff } from '@carecrew/core';
import type { EmailSender } from '@carecrew/notify';
import { RateLimiter, type StaffIdentity } from '@carecrew/security';
import type { Store } from '@carecrew/store';
import { adapterFor } from './adapter';
import { COOKIE_PREFIX } from './cookie';
import { passwordEmail } from './emails';
import { MAX_PASSWORD, MIN_PASSWORD } from './limits';
import { checkPassword, type PasswordProblem } from './password';

export interface StaffAuthOptions {
  store: Store;
  clock: Clock;
  email: EmailSender;
  /** AUTH_SECRET. It signs the cookie. */
  secret: string;
  appUrl: string;
  /** Google sign-in is offered when these are set. It only works for people the clinic has added. */
  google?: { clientId: string; clientSecret: string };
  onError: (error: unknown) => void;
}

/** A cookie for the web app to set on its answer. */
export interface AuthCookie {
  name: string;
  value: string;
  options: { httpOnly: boolean; secure: boolean; sameSite: 'lax'; path: string; maxAge?: number };
}
export type SignInResult = { ok: true; cookies: AuthCookie[] } | { ok: false; problem: 'wrong' | 'too_many' };
export type PasswordResult = { ok: true } | { ok: false; problem: PasswordProblem | 'link_ended' };
export type ChangeResult = { ok: true; cookies: AuthCookie[] } | { ok: false; problem: PasswordProblem | 'wrong' | 'too_many' };

export interface SignedIn {
  staff: StaffIdentity;
  name: string;
  email: string;
}

const HOUR = 60 * 60;
/** One working day. People sign in again the next morning, which matters on a shared desk computer. */
const SESSION_SECONDS = 12 * HOUR;
const RESET_SECONDS = HOUR;
const INVITE_SECONDS = 3 * 24 * HOUR;
const QUARTER_HOUR_MS = 15 * 60_000;
/** Better Auth finds a password link by this name. */
const resetName = (token: string) => `reset-password:${token}`;

function createAuth(options: StaffAuthOptions, hooks: Pick<BetterAuthOptions, 'databaseHooks'> & { sendReset: (person: Account, token: string) => void }) {
  return betterAuth({
    appName: 'CareCrew',
    baseURL: options.appUrl,
    basePath: '/api/auth',
    secret: options.secret,
    trustedOrigins: [options.appUrl],
    database: adapterFor(options.store.accounts),
    databaseHooks: hooks.databaseHooks,
    user: {
      additionalFields: {
        clinicId: { type: 'string', required: true, input: false },
        staffId: { type: 'string', required: true, input: false },
      },
    },
    emailAndPassword: {
      enabled: true,
      // Only an administrator can add people.
      disableSignUp: true,
      minPasswordLength: MIN_PASSWORD,
      maxPasswordLength: MAX_PASSWORD,
      resetPasswordTokenExpiresIn: RESET_SECONDS,
      revokeSessionsOnPasswordReset: true,
      // Not awaited, so the time it takes does not show whether an address has an account.
      sendResetPassword: ({ user, token }) => {
        hooks.sendReset(user as unknown as Account, token);
        return Promise.resolve();
      },
    },
    session: { expiresIn: SESSION_SECONDS, disableSessionRefresh: true },
    // Links are stored as fingerprints, so a copy of the database cannot be used to change a password.
    verification: { storeIdentifier: 'hashed' },
    socialProviders: options.google ? { google: { ...options.google, disableSignUp: true, prompt: 'select_account' } } : {},
    advanced: { cookiePrefix: COOKIE_PREFIX, useSecureCookies: options.appUrl.startsWith('https:'), database: { generateId: () => newId() } },
    telemetry: { enabled: false },
    logger: { disabled: true },
  });
}

interface Account {
  id: string;
  name: string;
  email: string;
  clinicId: string;
  staffId: string;
}

/**
 * Staff sign-in. Better Auth keeps the passwords and sessions. The clinic's own staff list decides who may come in and
 * what they may do, and it is read again on every request, so a change there works at once.
 */
export class StaffAuth {
  readonly hasGoogle: boolean;
  readonly #options: StaffAuthOptions;
  readonly #auth: ReturnType<typeof createAuth>;
  readonly #triesPerPerson = new RateLimiter({ limit: 8, windowMs: QUARTER_HOUR_MS });
  readonly #triesPerAddress = new RateLimiter({ limit: 40, windowMs: QUARTER_HOUR_MS });
  readonly #emailsPerPerson = new RateLimiter({ limit: 3, windowMs: QUARTER_HOUR_MS });

  constructor(options: StaffAuthOptions) {
    this.#options = options;
    this.hasGoogle = options.google !== undefined;
    this.#auth = createAuth(options, {
      sendReset: (account, token) => void this.#sendReset(account, token).catch(options.onError),
      databaseHooks: {
        session: {
          create: {
            // Runs for passwords and for Google.
            before: async (session) => ((await this.#personOf(await this.#accountById(session.userId)))?.active ? undefined : false),
            after: async (session) => {
              const account = await this.#accountById(session.userId);
              if (account) await this.#audit(account, 'sign_in');
            },
          },
        },
      },
    });
  }

  /** `from` is the network address, used only to limit guessing. */
  async signIn({ email, password, from }: { email: string; password: string; from: string }): Promise<SignInResult> {
    const key = email.trim().toLowerCase();
    if (!this.#triesPerPerson.allow(key) || !this.#triesPerAddress.allow(from)) return { ok: false, problem: 'too_many' };
    try {
      const { headers } = await this.#auth.api.signInEmail({ body: { email: key, password }, returnHeaders: true });
      this.#triesPerPerson.clear(key);
      this.#triesPerAddress.clear(from);
      return { ok: true, cookies: this.#cookies(headers) };
    } catch (error) {
      if (!(error instanceof APIError)) throw error;
      const account = await this.#accountByEmail(key);
      if (account) await this.#audit(account, 'denied', 'Sign-in refused');
      return { ok: false, problem: 'wrong' };
    }
  }

  /** The person behind a request, or nothing if they are not signed in or no longer work at the clinic. */
  async identify(headers: Headers): Promise<SignedIn | undefined> {
    const found = await this.#auth.api.getSession({ headers });
    const person = found && (await this.#personOf(found.user));
    if (!person?.active) return undefined;
    return { staff: { staffId: person.id, clinicId: person.clinicId, role: person.role, doctorId: person.doctorId }, name: person.name, email: person.email };
  }

  async signOut(headers: Headers): Promise<AuthCookie[]> {
    return this.#cookies((await this.#auth.api.signOut({ headers, returnHeaders: true })).headers);
  }

  /** Sends a link if the address belongs to a person who may sign in. The caller always gives the same answer. */
  async requestReset(email: string, from: string): Promise<void> {
    const key = email.trim().toLowerCase();
    if (!this.#emailsPerPerson.allow(key) || !this.#triesPerAddress.allow(from)) return;
    await this.#auth.api.requestPasswordReset({ body: { email: key } });
  }

  async isLinkOpen(token: string): Promise<boolean> {
    const found = await (await this.#auth.$context).internalAdapter.findVerificationValue(resetName(token));
    return found !== null && found.expiresAt > new Date();
  }

  /** Sets a password with the link from an email. Every open session of that person ends. */
  async setPassword(token: string, password: string): Promise<PasswordResult> {
    const { internalAdapter } = await this.#auth.$context;
    const found = await internalAdapter.findVerificationValue(resetName(token));
    const account = found && found.expiresAt > new Date() ? await this.#accountById(found.value) : undefined;
    if (!account) return { ok: false, problem: 'link_ended' };
    const problem = checkPassword(password, [account.name, account.email]);
    if (problem) return { ok: false, problem };
    try {
      await this.#auth.api.resetPassword({ body: { newPassword: password, token } });
    } catch (error) {
      if (error instanceof APIError) return { ok: false, problem: 'link_ended' };
      throw error;
    }
    await this.#endLinks(account);
    // Only the person who reads this mailbox, or was given the link by an administrator, could do this.
    await internalAdapter.updateUser(account.id, { emailVerified: true });
    this.#triesPerPerson.clear(account.email);
    await this.#audit(account, 'update', 'New password');
    return { ok: true };
  }

  /** For someone who is signed in. Their other sessions end, and this one gets a new cookie. */
  async changePassword(headers: Headers, current: string, next: string): Promise<ChangeResult> {
    const person = await this.identify(headers);
    if (!person) return { ok: false, problem: 'wrong' };
    if (!this.#triesPerPerson.allow(person.email)) return { ok: false, problem: 'too_many' };
    const problem = checkPassword(next, [person.name, person.email]);
    if (problem) return { ok: false, problem };
    try {
      const changed = await this.#auth.api.changePassword({ body: { currentPassword: current, newPassword: next, revokeOtherSessions: true }, headers, returnHeaders: true });
      this.#triesPerPerson.clear(person.email);
      await this.#audit(person.staff, 'update', 'New password');
      return { ok: true, cookies: this.#cookies(changed.headers) };
    } catch (error) {
      if (error instanceof APIError) return { ok: false, problem: 'wrong' };
      throw error;
    }
  }

  /** Two people cannot sign in with the same address, also when they work at different clinics. */
  async isEmailFree(email: string, staffId: string | undefined): Promise<boolean> {
    const account = await this.#accountByEmail(email.trim().toLowerCase());
    return account === undefined || account.staffId === staffId || !(await this.#personOf(account));
  }

  /**
   * Gives a person an account and sends them a link to choose a password. If no email service is connected or the email
   * does not go out, the link is returned, so that the administrator can hand it over.
   */
  async invite(clinicId: string, staffId: string): Promise<{ link?: string }> {
    const person = await this.#options.store.forClinic(clinicId).staff.get(staffId);
    if (!person?.active) throw new Error('Only active staff can be invited');
    const account = await this.#addAccount(person);
    await this.#endLinks(account);
    const token = newId().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
    const { internalAdapter } = await this.#auth.$context;
    await internalAdapter.createVerificationValue({ identifier: resetName(token), value: account.id, expiresAt: new Date(Date.now() + INVITE_SECONDS * 1000) });
    const link = this.#link(token);
    try {
      await this.#options.email.send(passwordEmail(person.email, person.name, link, 'invite'));
      return this.#options.email.name === 'mock' ? { link } : {};
    } catch (error) {
      this.#options.onError(error);
      return { link };
    }
  }

  /**
   * Call this after an administrator has changed a person. A blocked person is out at once. With a new address everything
   * from the old one stops working, because it may have belonged to a stranger. The answer says if they need a new link.
   */
  async staffChanged(clinicId: string, staffId: string): Promise<{ needsLink: boolean }> {
    const [person, account] = [await this.#options.store.forClinic(clinicId).staff.get(staffId), await this.#accountOf(clinicId, staffId)];
    if (!account || !person) return { needsLink: person?.active ?? false };
    const { internalAdapter } = await this.#auth.$context;
    const hasMoved = person.email !== account.email;
    if (hasMoved || !person.active) {
      await internalAdapter.deleteUserSessions(account.id);
      await this.#endLinks(account);
    }
    if (hasMoved) {
      await internalAdapter.deleteAccounts(account.id);
      await this.#release(person.email);
    }
    if (hasMoved || person.name !== account.name) {
      await internalAdapter.updateUser(account.id, { name: person.name, email: person.email, ...(hasMoved && { emailVerified: false }) });
    }
    return { needsLink: hasMoved && person.active };
  }

  /** Accounts for the invented demo staff, all with the same known password. Changed ones are put back. */
  async setDemoAccounts(clinicIds: readonly string[], password: string): Promise<void> {
    const context = await this.#auth.$context;
    let hash: string | undefined;
    for (const clinicId of clinicIds) {
      for (const person of await this.#options.store.forClinic(clinicId).staff.list()) {
        const { id } = await this.#addAccount(person);
        await this.staffChanged(clinicId, person.id);
        hash ??= await context.password.hash(password);
        if (await context.internalAdapter.findCredentialAccount(id)) await context.internalAdapter.updatePassword(id, hash);
        else await context.internalAdapter.linkAccount({ userId: id, accountId: id, providerId: 'credential', password: hash });
      }
    }
  }

  /** Where to send the browser for Google sign-in, with the cookies that prove the answer belongs to it. */
  async startGoogle(): Promise<{ url: string; cookies: AuthCookie[] }> {
    const { headers, response } = await this.#auth.api.signInSocial({ body: { provider: 'google', callbackURL: '/home', errorCallbackURL: '/sign-in?problem=google' }, returnHeaders: true });
    if (!response.url) throw new Error('Google sign-in is not set up');
    return { url: response.url, cookies: this.#cookies(headers) };
  }

  /** Answers Google when it sends the browser back. Every other address under /api/auth stays closed. */
  async handleCallback(request: Request): Promise<Response> {
    if (!this.hasGoogle || new URL(request.url).pathname !== '/api/auth/callback/google') return new Response(null, { status: 404 });
    return this.#auth.handler(request);
  }

  /** Removes sessions and links that have ended. */
  async cleanUp(): Promise<void> {
    const { adapter } = await this.#auth.$context;
    const ended = [{ field: 'expiresAt', operator: 'lt' as const, value: new Date() }];
    await adapter.deleteMany({ model: 'session', where: ended });
    await adapter.deleteMany({ model: 'verification', where: ended });
  }

  async #sendReset(account: Account, token: string): Promise<void> {
    if (!(await this.#personOf(account))?.active) return;
    await this.#options.email.send(passwordEmail(account.email, account.name, this.#link(token), 'reset'));
  }

  #link(token: string): string {
    return new URL(`/set-password?token=${token}`, this.#options.appUrl).href;
  }

  async #addAccount(person: Staff): Promise<Account> {
    const existing = await this.#accountOf(person.clinicId, person.id);
    if (existing) return existing;
    await this.#release(person.email);
    const { internalAdapter } = await this.#auth.$context;
    return (await internalAdapter.createUser({ name: person.name, email: person.email, emailVerified: false, clinicId: person.clinicId, staffId: person.id }, { method: 'admin' })) as unknown as Account;
  }

  /** Password links that were sent earlier stop working. */
  async #endLinks({ id }: Account): Promise<void> {
    await (await this.#auth.$context).adapter.deleteMany({ model: 'verification', where: [{ field: 'value', value: id }] });
  }

  /** Frees an address whose person is no longer on any staff list, for example after the demo was started again. */
  async #release(email: string): Promise<void> {
    const account = await this.#accountByEmail(email);
    if (account && !(await this.#personOf(account))) await (await this.#auth.$context).internalAdapter.deleteUser(account.id);
  }

  async #personOf(account: Pick<Account, 'clinicId' | 'staffId'> | undefined): Promise<Staff | undefined> {
    return account && this.#options.store.forClinic(account.clinicId).staff.get(account.staffId);
  }

  #accountOf(clinicId: string, staffId: string): Promise<Account | undefined> {
    return this.#findAccount([
      { field: 'clinicId', value: clinicId },
      { field: 'staffId', value: staffId },
    ]);
  }
  #accountById(id: string): Promise<Account | undefined> {
    return this.#findAccount([{ field: 'id', value: id }]);
  }
  #accountByEmail(email: string): Promise<Account | undefined> {
    return this.#findAccount([{ field: 'email', value: email }]);
  }
  async #findAccount(where: { field: string; value: string }[]): Promise<Account | undefined> {
    return (await (await this.#auth.$context).adapter.findOne<Account>({ model: 'user', where })) ?? undefined;
  }

  async #audit(account: Pick<Account, 'clinicId' | 'staffId'>, action: 'sign_in' | 'denied' | 'update', detail?: string): Promise<void> {
    const now = this.#options.clock.now().toISOString();
    const { auditLog } = this.#options.store.forClinic(account.clinicId);
    // After a wrong password nobody knows who it was.
    const actor = action === 'denied' ? ({ kind: 'system' } as const) : ({ kind: 'staff', staffId: account.staffId } as const);
    await auditLog.insert({ id: newId(), clinicId: account.clinicId, createdAt: now, updatedAt: now, actor, action, entity: 'sign_in', entityId: account.staffId, detail });
  }

  #cookies(headers: Headers): AuthCookie[] {
    const secure = this.#options.appUrl.startsWith('https:');
    return headers.getSetCookie().flatMap((header) => [...parseSetCookieHeader(header)].map(([name, { value, 'max-age': maxAge }]) => ({ name, value, options: { httpOnly: true, secure, sameSite: 'lax' as const, path: '/', maxAge } })));
  }
}
