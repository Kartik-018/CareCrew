import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { sessionCookieName } from '@carecrew/auth/cookie';
import { RateLimiter, senderOf } from '@carecrew/security';

/** Pages that work without signing in. */
const PUBLIC = /^\/(?:api|sign-in|forgot-password|set-password|demo-inbox|f|r|pay)(?:\/|$)/;
/** Private links that patients open, and the way back from Google. The other public pages limit tries themselves. */
const LIMITED = /^\/(?:f|r|pay|api\/auth)\//;
/** Files, which the browser's own viewer shows. Some viewers stop working under a content policy. */
const FILE = /\/file$|^\/documents\//;
const MINUTE_MS = 60_000;
// High, because many phones in India share one address. Still far too low to guess a link of 24 random bytes.
const visits = new RateLimiter({ limit: 240, windowMs: MINUTE_MS });
const changes = new RateLimiter({ limit: 40, windowMs: MINUTE_MS });

const appUrl = () => process.env['APP_URL'] ?? 'http://localhost:3000';

/** Only scripts that this server put on the page may run, so text from a patient can never become a program. */
function contentPolicy(nonce: string, isEncrypted: boolean): string {
  const isDev = process.env.NODE_ENV === 'development';
  const signIn = process.env['GOOGLE_CLIENT_ID'] ? ' https://accounts.google.com' : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    isDev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    `form-action 'self'${signIn}`,
    "frame-ancestors 'none'",
    ...(isEncrypted ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

function isTooOften(request: NextRequest): boolean {
  if (!LIMITED.test(request.nextUrl.pathname)) return false;
  const sender = senderOf(request.headers, process.env['CLIENT_ADDRESS_HEADER']?.trim() || 'x-forwarded-for');
  return !(request.method === 'POST' ? changes : visits).allow(sender);
}

/**
 * Adds the security headers, slows down floods on public links, and remembers which page someone wanted before they
 * sign in. The last one is a convenience, not the protection: every page and change checks the session itself in
 * `server/staff.ts`.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const isEncrypted = appUrl().startsWith('https:');
  let response: NextResponse;
  // Changes answer for themselves if someone is not signed in.
  const needsSignIn = !PUBLIC.test(pathname) && !request.headers.has('next-action') && !request.cookies.has(sessionCookieName(appUrl()));
  if (isTooOften(request)) {
    const text = 'Too many tries. Please wait a minute and open the link again.\nबहुत बार कोशिश हुई। एक मिनट रुककर लिंक फिर से खोलें।';
    response = new NextResponse(text, { status: 429, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' } });
  } else if (needsSignIn) {
    const target = request.nextUrl.clone();
    target.pathname = '/sign-in';
    target.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + search)}`;
    response = NextResponse.redirect(target);
  } else if (FILE.test(pathname)) {
    response = NextResponse.next();
  } else {
    const nonce = randomBytes(16).toString('base64');
    const policy = contentPolicy(nonce, isEncrypted);
    const headers = new Headers(request.headers);
    // Next.js puts the number from here on its own scripts, and the layout on the others.
    headers.set('content-security-policy', policy);
    headers.set('x-nonce', nonce);
    // A private link opens in the language of its patient.
    headers.set('x-page', pathname);
    response = NextResponse.next({ request: { headers } });
    response.headers.set('content-security-policy', policy);
  }
  if (isEncrypted) response.headers.set('strict-transport-security', 'max-age=31536000');
  return response;
}

/** Everything except the app's own scripts, styles and icon. */
export const config = { matcher: ['/((?!_next/|icon\\.svg$|favicon\\.ico$).*)'] };
