export const COOKIE_PREFIX = 'carecrew';

/** Browsers send a cookie with the `__Secure-` name only over https. */
export const sessionCookieName = (appUrl: string): string => `${appUrl.startsWith('https:') ? '__Secure-' : ''}${COOKIE_PREFIX}.session_token`;
