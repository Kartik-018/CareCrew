import { getLocale } from 'next-intl/server';

export function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', ...options });
}

/** "Fri, 25 Dec, 5:00 pm" in India time, or only the date. */
export async function Time({ at, dateOnly = false }: { at: string; dateOnly?: boolean }) {
  const options: Intl.DateTimeFormatOptions = dateOnly ? { day: 'numeric', month: 'short', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
  return (
    <time dateTime={at} className="text-muted text-xs">
      {formatter(await getLocale(), options).format(new Date(at))}
    </time>
  );
}
