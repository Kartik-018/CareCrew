import { getLocale } from 'next-intl/server';
import { formatter } from './format';

/** "Fri, 25 Dec, 5:00 pm" in India time, or only the date. */
export async function Time({ at, dateOnly = false }: { at: string; dateOnly?: boolean }) {
  const options: Intl.DateTimeFormatOptions = dateOnly ? { day: 'numeric', month: 'short', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
  return (
    <time dateTime={at} className="text-muted text-xs">
      {formatter(await getLocale(), options).format(new Date(at))}
    </time>
  );
}
