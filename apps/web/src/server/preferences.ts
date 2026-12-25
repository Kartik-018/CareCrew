'use server';

import { cookies } from 'next/headers';
import { LOCALE_COOKIE } from '@/i18n/request';

export async function setLanguage(language: 'en' | 'hi'): Promise<void> {
  (await cookies()).set(LOCALE_COOKIE, language === 'hi' ? 'hi' : 'en', { sameSite: 'lax', maxAge: 31_536_000, path: '/' });
}
