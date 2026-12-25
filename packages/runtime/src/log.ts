export type LogLevel = 'info' | 'warn' | 'error';

/** One line of JSON for each event, which every log service can read. Never pass names, phone numbers or message text. */
export function log(level: LogLevel, event: string, details: Record<string, string | number | boolean> = {}): void {
  const line = JSON.stringify({ level, at: new Date().toISOString(), event, ...details });
  if (level === 'error') console.error(line);
  else console.log(line);
}

/** Error messages can contain patient text, so only the type is logged. */
export function logError(error: unknown): void {
  log('error', 'error', { type: error instanceof Error ? error.name : 'unknown' });
}
