export type LogLevel = 'info' | 'warn' | 'error';
type Details = Record<string, string | number | boolean | undefined>;

/** One line of JSON for each event, which every log service can read. Never pass names, phone numbers or message text. */
export function log(level: LogLevel, event: string, details: Details = {}): void {
  const line = JSON.stringify({ level, at: new Date().toISOString(), event, ...details });
  if (level === 'error') console.error(line);
  else console.log(line);
}

/** These say what the person who runs CareCrew has to do, and never hold patient data. */
const FOR_THE_OPERATOR = new Set(['EnvError', 'NotReadyError', 'OldDataError', 'OldTablesError', 'StoreInUseError', 'WrongKeyError']);
const REPORT_AGAIN_MS = 10 * 60_000;
const REPORT_TIMEOUT_MS = 5_000;
const reported = new Map<string, number>();

/** The first line of our own code in the error's trail. Trails hold file names and line numbers, never values. */
function placeOf(error: Error): string | undefined {
  const lines = (error.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line) && !/node_modules|node:/.test(line));
  return lines[0]?.trim().replace(/^at /, '').replace(/(?:file:\/\/)?[^\s()]*[\\/](?=(?:apps|packages|\.next)[\\/])/, '').slice(0, 200);
}

/** What the database or the network calls the problem, such as "42P01" or "ECONNREFUSED". */
function codeOf(error: unknown): string | undefined {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    const { code } = cause as Error & { code?: unknown };
    if (typeof code === 'string' && /^[A-Z0-9_]{2,40}$/.test(code)) return code;
  }
  return undefined;
}

/** Error messages can contain patient text, so only the kind of error and its place in the code are kept. */
export function logError(error: unknown, details: Details = {}): void {
  const type = error instanceof Error ? error.name : 'unknown';
  const place = error instanceof Error ? placeOf(error) : undefined;
  const problem = error instanceof Error && FOR_THE_OPERATOR.has(type) ? error.message : undefined;
  log('error', 'error', { type, code: codeOf(error), place, problem, ...details });
  void report(type, place ?? 'unknown place', details);
}

/**
 * Next.js and other packages print whole errors, and the error of a failed query holds the values that were being
 * saved. After this, any error they print becomes the short line above.
 */
export function printErrorsShort(): void {
  for (const level of ['error', 'warn'] as const) {
    const print = console[level].bind(console);
    console[level] = (...values: unknown[]) => {
      const errors = values.filter((value) => value instanceof Error);
      if (errors.length === 0) print(...values);
      for (const error of errors) logError(error);
    };
  }
}

/** Tells the team's chat about an error, at most once in ten minutes for the same one. */
async function report(type: string, place: string, details: Details): Promise<void> {
  const url = process.env['ERROR_WEBHOOK_URL'];
  const key = `${type} ${place}`;
  if (!url || Date.now() - (reported.get(key) ?? 0) < REPORT_AGAIN_MS) return;
  reported.set(key, Date.now());
  try {
    const body = JSON.stringify({ text: `CareCrew: ${type} at ${place}`, type, place, ...details });
    const answer = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(REPORT_TIMEOUT_MS) });
    if (!answer.ok) log('warn', 'error_report_refused', { status: answer.status });
  } catch {
    log('warn', 'error_report_failed');
  }
}
