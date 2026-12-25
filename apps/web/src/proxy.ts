import { NextResponse, type NextRequest } from 'next/server';
import { sessionCookieName } from '@carecrew/auth/cookie';

/**
 * Remembers which page someone wanted before they sign in. This is a convenience, not the protection: every page and
 * change checks the session itself in `server/staff.ts`.
 */
export function proxy(request: NextRequest): NextResponse {
  if (request.cookies.has(sessionCookieName(process.env['APP_URL'] ?? 'http://localhost:3000'))) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  const target = request.nextUrl.clone();
  target.pathname = '/sign-in';
  target.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(target);
}

/** Every page except the public ones. Changes (POST) are left alone, because they answer for themselves. */
export const config = {
  matcher: [{ source: '/((?!_next|api|sign-in|forgot-password|set-password|demo-inbox|f/|r/|pay/|.*\\.).*)', missing: [{ type: 'header', key: 'next-action' }] }],
};
