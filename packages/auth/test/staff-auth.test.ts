import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAuthTables } from 'better-auth/db';
import { getTableColumns, type Table } from 'drizzle-orm';
import { systemClock, type Staff } from '@carecrew/core';
import { MockEmailSender, type EmailMessage } from '@carecrew/notify';
import { Cipher } from '@carecrew/security';
import { InMemoryStore, JsonFileStore, PostgresStore, type Store } from '@carecrew/store';
import { checkPassword, sessionCookieName, StaffAuth, type SignInResult } from '../src/index';

const cipher = new Cipher(randomBytes(32).toString('base64'));
const migrationsFolder = join(import.meta.dirname, '../../store/migrations');
const appUrl = 'http://localhost:3000';
const DEMO_PASSWORD = 'one-Known-demo-word';
const NEW_PASSWORD = 'mango river 47 lamp';
const time = '2026-12-25T12:00:00.000Z';
const person = (id: string, extra: Partial<Staff> = {}): Staff => ({ id, clinicId: 'c1', createdAt: time, updatedAt: time, name: `Demo ${id}`, email: `${id}@clinic.example`, role: 'receptionist', onDuty: true, active: true, ...extra });

let folder: string;
let shared: Store;
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'carecrew-auth-'));
  shared = await PostgresStore.open({ url: 'pglite:', cipher, migrationsFolder });
}, 60_000);
afterAll(async () => {
  await shared.close();
  await rm(folder, { recursive: true, force: true });
});

let round = 0;
const stores: [string, () => Promise<Store>][] = [
  ['memory', () => Promise.resolve(new InMemoryStore())],
  ['the encrypted file', () => JsonFileStore.open(join(folder, `${round}`, 'store.enc'), cipher)],
  ['PostgreSQL', () => Promise.resolve(shared)],
];

describe.each(stores)('staff sign-in on %s', (_name, open) => {
  let store: Store;
  let email: MockEmailSender;
  let auth: StaffAuth;
  // The shared database is not emptied, so each test uses its own people.
  let ids: Record<'asha' | 'ben', string>;
  const make = (extra: Partial<ConstructorParameters<typeof StaffAuth>[0]> = {}) =>
    new StaffAuth({ store, clock: systemClock, email, secret: 'x'.repeat(40), appUrl, onError: (error) => { throw error; }, ...extra });
  const headersOf = (result: SignInResult): Headers => {
    if (!result.ok) throw new Error(`Not signed in: ${result.problem}`);
    return new Headers({ cookie: result.cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join('; ') });
  };
  const signIn = (id: string, password = DEMO_PASSWORD, from = '10.0.0.1') => auth.signIn({ email: `${id}@clinic.example`, password, from });
  const tokenIn = ({ text }: EmailMessage) => /token=(\S+)/.exec(text)?.[1] ?? '';
  const audit = async () => (await store.forClinic('c1').auditLog.list({ orderBy: 'id' })).filter((entry) => Object.values(ids).includes(entry.entityId ?? ''));

  beforeEach(async () => {
    round += 1;
    ids = { asha: `asha${round}`, ben: `ben${round}` };
    store = await open();
    email = new MockEmailSender();
    auth = make();
    await store.forClinic('c1').staff.insert(person(ids.asha, { role: 'admin' }));
    await store.forClinic('c1').staff.insert(person(ids.ben, { role: 'doctor', doctorId: 'd1' }));
    await auth.setDemoAccounts(['c1'], DEMO_PASSWORD);
  });

  it('signs a person in with their role, and out again', async () => {
    const result = await signIn(ids.ben);
    if (!result.ok) throw new Error(result.problem);
    const [cookie] = result.cookies;
    expect(cookie).toMatchObject({ name: sessionCookieName(appUrl), options: { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 12 * 60 * 60 } });
    const headers = headersOf(result);
    expect(await auth.identify(headers)).toEqual({ staff: { staffId: ids.ben, clinicId: 'c1', role: 'doctor', doctorId: 'd1' }, name: `Demo ${ids.ben}`, email: `${ids.ben}@clinic.example` });
    const cleared = await auth.signOut(headers);
    expect(cleared.find(({ name }) => name === cookie?.name)?.options.maxAge).toBe(0);
    expect(await auth.identify(headers)).toBeUndefined();
    expect(await audit()).toMatchObject([{ action: 'sign_in', actor: { kind: 'staff', staffId: ids.ben } }]);
  });

  it('refuses a wrong password, an unknown person and a changed cookie', async () => {
    expect(await signIn(ids.ben, 'wrong password here')).toEqual({ ok: false, problem: 'wrong' });
    expect(await signIn('nobody')).toEqual({ ok: false, problem: 'wrong' });
    const headers = headersOf(await signIn(ids.ben));
    expect(await auth.identify(new Headers({ cookie: (headers.get('cookie') ?? '').replace(/.$/, 'A').replace(/^([^=]+=..)./, '$1z') }))).toBeUndefined();
    expect(await auth.identify(new Headers())).toBeUndefined();
    expect((await audit()).map((entry) => entry.action)).toEqual(['denied', 'sign_in']);
  });

  it('uses the staff list on every request, so a change there works at once', async () => {
    const headers = headersOf(await signIn(ids.ben));
    const { staff } = store.forClinic('c1');
    await staff.update(ids.ben, { role: 'nurse', doctorId: undefined });
    expect((await auth.identify(headers))?.staff.role).toBe('nurse');
    await staff.update(ids.ben, { active: false });
    expect(await auth.identify(headers)).toBeUndefined();
    expect(await signIn(ids.ben)).toEqual({ ok: false, problem: 'wrong' });
    await auth.staffChanged('c1', ids.ben);
    await staff.update(ids.ben, { active: true });
    // The old session ended for good.
    expect(await auth.identify(headers)).toBeUndefined();
  });

  it('stops everything from the old address when it changes, because it may have been a stranger', async () => {
    const headers = headersOf(await signIn(ids.ben));
    const { link } = await auth.invite('c1', ids.ben);
    const oldToken = new URL(link!).searchParams.get('token')!;
    expect(await auth.isLinkOpen(oldToken)).toBe(true);
    await store.forClinic('c1').staff.update(ids.ben, { email: `new-${ids.ben}@clinic.example` });
    expect(await auth.staffChanged('c1', ids.ben)).toEqual({ needsLink: true });
    expect(await auth.identify(headers)).toBeUndefined();
    expect(await auth.isLinkOpen(oldToken)).toBe(false);
    expect(await signIn(ids.ben)).toEqual({ ok: false, problem: 'wrong' });
    expect(await signIn(`new-${ids.ben}`)).toEqual({ ok: false, problem: 'wrong' });

    const { link: newLink } = await auth.invite('c1', ids.ben);
    expect(await auth.setPassword(new URL(newLink!).searchParams.get('token')!, NEW_PASSWORD)).toEqual({ ok: true });
    expect(await signIn(`new-${ids.ben}`, NEW_PASSWORD)).toMatchObject({ ok: true });
    expect(await auth.staffChanged('c1', ids.ben)).toEqual({ needsLink: false });
    expect(await auth.isEmailFree(`New-${ids.ben}@clinic.example`, ids.asha)).toBe(false);
    expect(await auth.isEmailFree(`new-${ids.ben}@clinic.example`, ids.ben)).toBe(true);
  });

  it('frees the address of someone who is no longer on the list', async () => {
    const { staff } = store.forClinic('c1');
    const address = `${ids.ben}@clinic.example`;
    expect(await auth.isEmailFree(address, undefined)).toBe(false);
    await staff.delete(ids.ben);
    expect(await auth.isEmailFree(address, undefined)).toBe(true);
    await staff.insert(person(`again-${ids.ben}`, { email: address }));
    const { link } = await auth.invite('c1', `again-${ids.ben}`);
    expect(await signIn(ids.ben)).toEqual({ ok: false, problem: 'wrong' });
    expect(await auth.setPassword(new URL(link!).searchParams.get('token')!, NEW_PASSWORD)).toEqual({ ok: true });
    expect(await signIn(ids.ben, NEW_PASSWORD)).toMatchObject({ ok: true });
  });

  it('ends an earlier link when a new one is sent', async () => {
    const [first, second] = [await auth.invite('c1', ids.ben), await auth.invite('c1', ids.ben)].map(({ link }) => new URL(link!).searchParams.get('token')!);
    expect(await auth.isLinkOpen(first!)).toBe(false);
    expect(await auth.isLinkOpen(second!)).toBe(true);
  });

  it('stops guessing after a few tries', async () => {
    for (let attempt = 0; attempt < 8; attempt++) await signIn(ids.ben, `wrong password ${attempt}`);
    expect(await signIn(ids.ben)).toEqual({ ok: false, problem: 'too_many' });
    expect(await signIn(ids.asha)).toMatchObject({ ok: true });
  });

  it('changes a password with an emailed link, once, and ends open sessions', async () => {
    const headers = headersOf(await signIn(ids.ben));
    await auth.requestReset(`${ids.ben.toUpperCase()}@clinic.example`, '10.0.0.1');
    await vi.waitFor(() => expect(email.sent).toHaveLength(1));
    expect(email.sent[0]?.to).toBe(`${ids.ben}@clinic.example`);
    const token = tokenIn(email.sent[0]!);
    expect(JSON.stringify(store.accounts.kind === 'memory' ? store.accounts.tables : '')).not.toContain(token);
    expect(await auth.isLinkOpen(token)).toBe(true);
    expect(await auth.setPassword(token, 'short')).toEqual({ ok: false, problem: 'password_short' });
    expect(await auth.setPassword(token, `${ids.ben}123456`)).toEqual({ ok: false, problem: 'password_common' });
    expect(await auth.setPassword(token, NEW_PASSWORD)).toEqual({ ok: true });
    expect(await auth.setPassword(token, 'another long phrase 9')).toEqual({ ok: false, problem: 'link_ended' });
    expect(await auth.isLinkOpen(token)).toBe(false);
    expect(await auth.identify(headers)).toBeUndefined();
    expect(await signIn(ids.ben)).toEqual({ ok: false, problem: 'wrong' });
    expect(await signIn(ids.ben, NEW_PASSWORD)).toMatchObject({ ok: true });
  });

  it('lets a signed-in person change their password and ends their other sessions', async () => {
    const [here, elsewhere] = [headersOf(await signIn(ids.ben)), headersOf(await signIn(ids.ben))];
    expect(await auth.changePassword(here, 'not my password', NEW_PASSWORD)).toEqual({ ok: false, problem: 'wrong' });
    expect(await auth.changePassword(here, DEMO_PASSWORD, 'short')).toEqual({ ok: false, problem: 'password_short' });
    const changed = await auth.changePassword(here, DEMO_PASSWORD, NEW_PASSWORD);
    expect(changed).toMatchObject({ ok: true });
    expect(await auth.identify(elsewhere)).toBeUndefined();
    expect(await auth.identify(headersOf(changed as SignInResult))).toBeDefined();
    expect(await auth.changePassword(new Headers(), DEMO_PASSWORD, NEW_PASSWORD)).toEqual({ ok: false, problem: 'wrong' });
    await auth.setDemoAccounts(['c1'], DEMO_PASSWORD);
    expect(await signIn(ids.ben)).toMatchObject({ ok: true });
  });

  it('sends nothing to unknown or blocked people, and at most three emails in a row', async () => {
    await store.forClinic('c1').staff.update(ids.asha, { active: false });
    for (const id of ['nobody', ids.asha, ids.ben, ids.ben, ids.ben, ids.ben]) await auth.requestReset(`${id}@clinic.example`, '10.0.0.2');
    await vi.waitFor(() => expect(email.sent).toHaveLength(3));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(email.sent.map((message) => message.to)).toEqual(Array(3).fill(`${ids.ben}@clinic.example`));
  });

  it('invites a new person with a link, shown on screen only while no email service is connected', async () => {
    const id = `carl${round}`;
    await store.forClinic('c1').staff.insert(person(id));
    expect(await signIn(id)).toEqual({ ok: false, problem: 'wrong' });
    const { link } = await auth.invite('c1', id);
    expect(link).toContain(`${appUrl}/set-password?token=`);
    expect(tokenIn(email.sent[0]!)).toBe(new URL(link ?? '').searchParams.get('token'));
    expect(await auth.setPassword(tokenIn(email.sent[0]!), NEW_PASSWORD)).toEqual({ ok: true });
    expect(await signIn(id, NEW_PASSWORD)).toMatchObject({ ok: true });
    const send = vi.fn(() => Promise.resolve());
    expect(await make({ email: { name: 'smtp', send } }).invite('c1', id)).toEqual({});
    expect(send).toHaveBeenCalledOnce();
  });

  it('keeps every address under /api/auth closed except the answer from Google', async () => {
    const post = (path: string, body: object) => new Request(`${appUrl}/api/auth${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: appUrl }, body: JSON.stringify(body) });
    const withGoogle = make({ google: { clientId: 'id', clientSecret: 'secret' } });
    for (const request of [post('/sign-up/email', { name: 'x', email: 'x@y.example', password: NEW_PASSWORD }), post('/update-user', { name: 'x' }), post('/sign-in/email', {})]) {
      expect((await withGoogle.handleCallback(request)).status).toBe(404);
    }
    expect((await auth.handleCallback(new Request(`${appUrl}/api/auth/callback/google?code=1&state=2`))).status).toBe(404);
    const { url, cookies } = await withGoogle.startGoogle();
    expect(new URL(url).host).toBe('accounts.google.com');
    expect(cookies.length).toBeGreaterThan(0);
    const answer = await withGoogle.handleCallback(new Request(`${appUrl}/api/auth/callback/google?code=1&state=made-up`));
    expect(answer.headers.getSetCookie().join()).not.toContain('session_token');
  });

  it('removes what has ended', async () => {
    const headers = headersOf(await signIn(ids.ben));
    await auth.cleanUp();
    expect(await auth.identify(headers)).toBeDefined();
    vi.useFakeTimers({ now: Date.now() + 13 * 60 * 60_000, toFake: ['Date'] });
    try {
      expect(await auth.identify(headers)).toBeUndefined();
      await auth.cleanUp();
    } finally {
      vi.useRealTimers();
    }
    expect(await auth.identify(headers)).toBeUndefined();
  });
});

describe('where accounts are kept', () => {
  it('keeps sessions in the encrypted file after a restart', async () => {
    const path = join(folder, 'restart', 'store.enc');
    const options = { clock: systemClock, email: new MockEmailSender(), secret: 'x'.repeat(40), appUrl, onError: () => undefined };
    const first = await JsonFileStore.open(path, cipher);
    await first.forClinic('c1').staff.insert(person('dina'));
    const auth = new StaffAuth({ ...options, store: first });
    await auth.setDemoAccounts(['c1'], DEMO_PASSWORD);
    const result = await auth.signIn({ email: 'dina@clinic.example', password: DEMO_PASSWORD, from: 'x' });
    if (!result.ok) throw new Error(result.problem);
    await first.close();
    expect(await readFile(path, 'utf8')).not.toContain('dina@clinic.example');
    const second = await JsonFileStore.open(path, cipher);
    const headers = new Headers({ cookie: result.cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join('; ') });
    expect((await new StaffAuth({ ...options, store: second }).identify(headers))?.staff.staffId).toBe('dina');
    expect(await new StaffAuth({ ...options, secret: 'y'.repeat(40), store: second }).identify(headers)).toBeUndefined();
    await second.close();
  });

  it('has a PostgreSQL column for every field that Better Auth uses', () => {
    if (shared.accounts.kind !== 'postgres') throw new Error('Not PostgreSQL');
    const expected = getAuthTables({ user: { additionalFields: { clinicId: { type: 'string' }, staffId: { type: 'string' } } } });
    for (const [name, table] of Object.entries(shared.accounts.tables)) {
      const fields = Object.keys(expected[name]?.fields ?? {});
      expect(fields.length, name).toBeGreaterThan(0);
      expect(Object.keys(getTableColumns(table as Table)).sort(), name).toEqual([...new Set([...fields, 'id', 'createdAt', 'updatedAt'])].sort());
    }
  });
});

describe('checkPassword', () => {
  it.each(['mango river 47 lamp', 'Tr4ffic#Bicycle', 'नीला आसमान 2026 बारिश'])('accepts %s', (password) => expect(checkPassword(password, ['Kavita Demo'])).toBeUndefined());
  it.each(['short 1', 'x'.repeat(129)])('refuses the length of %s', (password) => expect(checkPassword(password)).toBe('password_short'));
  it.each(['password1234', 'Kavita123456', 'aaaaaaaaaaaaa', 'carecrew2026', '1234567890', 'Welcome@clinic'])('refuses %s', (password) => expect(checkPassword(password, ['Kavita Demo'])).toBe('password_common'));
});
