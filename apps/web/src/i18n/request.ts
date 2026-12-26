import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import en from '../../messages/en.json';
import hi from '../../messages/hi.json';
import { getRuntime } from '@/server/runtime';

export const LOCALE_COOKIE = 'carecrew-language';
const PRIVATE_PAGES = { r: 'report', f: 'registration', pay: 'payment' } as const;

/** What the person chose here, else the language they write to the clinic in, else the one of their browser. */
async function isInHindi(): Promise<boolean> {
  const [chosen, sent] = await Promise.all([cookies(), headers()]);
  const choice = chosen.get(LOCALE_COOKIE)?.value;
  if (choice) return choice === 'hi';
  const [, page, token] = /^\/(r|f|pay)\/([^/]+)/.exec(sent.get('x-page') ?? '') ?? [];
  const spoken = page && token && (await (await getRuntime()).links.language(token, PRIVATE_PAGES[page as keyof typeof PRIVATE_PAGES]));
  return spoken ? spoken === 'hi' : /^\s*hi\b/i.test(sent.get('accept-language') ?? '');
}

export default getRequestConfig(async () => {
  const isHindi = await isInHindi();
  return { locale: isHindi ? 'hi' : 'en', messages: isHindi ? hi : en, timeZone: 'Asia/Kolkata' };
});
