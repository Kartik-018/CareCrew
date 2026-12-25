import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import en from '../../messages/en.json';
import hi from '../../messages/hi.json';

export const LOCALE_COOKIE = 'carecrew-language';

export default getRequestConfig(async () => {
  const isHindi = (await cookies()).get(LOCALE_COOKIE)?.value === 'hi';
  return { locale: isHindi ? 'hi' : 'en', messages: isHindi ? hi : en, timeZone: 'Asia/Kolkata' };
});
