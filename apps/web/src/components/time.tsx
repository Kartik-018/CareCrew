import { getLocale } from 'next-intl/server';

/** "Fri, 25 Dec, 5:00 pm" in India time. */
export async function Time({ at }: { at: string }) {
  const region = (await getLocale()) === 'hi' ? 'hi-IN' : 'en-IN';
  const text = new Intl.DateTimeFormat(region, { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(at));
  return (
    <time dateTime={at} className="text-muted text-xs">
      {text}
    </time>
  );
}
