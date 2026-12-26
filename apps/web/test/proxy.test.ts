import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionCookieName } from '@carecrew/auth/cookie';
import { config, proxy } from '../src/proxy';

const ORIGIN = 'https://care.clinic.example';
function ask(path: string, { from = '203.0.113.1', cookie, method, headers }: { from?: string; cookie?: string; method?: string; headers?: Record<string, string> } = {}) {
  return proxy(new NextRequest(`${ORIGIN}${path}`, { method, headers: { 'x-forwarded-for': from, ...(cookie && { cookie }), ...headers } }));
}
const policyOf = (response: Response) => response.headers.get('content-security-policy') ?? '';

afterEach(() => vi.unstubAllEnvs());

describe('what every request passes', () => {
  it('lets only scripts of this server run, with a new number each time', () => {
    vi.stubEnv('APP_URL', ORIGIN);
    const [first, second] = [policyOf(ask('/sign-in')), policyOf(ask('/sign-in'))];
    expect(first).toMatch(/script-src 'self' 'nonce-[\w+/=]{24}' 'strict-dynamic';/);
    expect(first).not.toBe(second);
    expect(first).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/);
    expect(first).toContain("frame-ancestors 'none'");
    expect(ask('/sign-in').headers.get('strict-transport-security')).toBe('max-age=31536000');
  });

  it('asks for a sign-in on staff pages only', () => {
    vi.stubEnv('APP_URL', ORIGIN);
    const redirect = ask('/patients?q=a');
    expect(redirect.headers.get('location')).toBe(`${ORIGIN}/sign-in?next=%2Fpatients%3Fq%3Da`);
    expect(ask('/patients', { cookie: `${sessionCookieName(ORIGIN)}=x` }).headers.get('location')).toBeNull();
    for (const path of ['/r/abc', '/f/abc', '/pay/abc', '/api/health', '/api/whatsapp', '/set-password?token=x']) expect(ask(path).headers.get('location'), path).toBeNull();
    // Names that only start like a public page are not public.
    expect(ask('/feedback').headers.get('location')).toContain('/sign-in');
    expect(ask('/reports/r1/file').headers.get('location')).toContain('/sign-in');
  });

  it('slows down floods on private links, for each sender apart', () => {
    const statuses = (from: string, headers?: Record<string, string>) => Array.from({ length: 241 }, (_, index) => ask(`/r/guess${index}`, { from, headers }).status);
    const first = statuses('198.51.100.1');
    expect(first.slice(0, 240)).not.toContain(429);
    expect(first.at(-1)).toBe(429);
    // Another person, and pages of staff, are not held up.
    expect(ask('/r/abc', { from: '198.51.100.2' }).status).toBe(200);
    expect(ask('/sign-in', { from: '198.51.100.1' }).status).toBe(200);
    vi.stubEnv('CLIENT_ADDRESS_HEADER', 'do-connecting-ip');
    expect(statuses('10.0.0.1', { 'do-connecting-ip': '198.51.100.3' }).at(-1)).toBe(429);
    expect(ask('/r/abc', { from: '10.0.0.1', headers: { 'do-connecting-ip': '198.51.100.4' } }).status).toBe(200);
  });

  it('covers addresses with a dot too, and leaves out only its own files', () => {
    const covered = new RegExp(`^${config.matcher[0]}$`);
    for (const path of ['/r/abc.def', '/home', '/', '/api/whatsapp']) expect(covered.test(path), path).toBe(true);
    for (const path of ['/_next/static/a.js', '/icon.svg', '/favicon.ico']) expect(covered.test(path), path).toBe(false);
  });
});
