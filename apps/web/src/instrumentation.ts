import type { Instrumentation } from 'next';

/** Runs once when the server starts, before the first visitor. */
export async function register(): Promise<void> {
  if (process.env['NEXT_RUNTIME'] !== 'nodejs') return;
  await import('./server/check-settings');
  // Whole errors only show while someone works on the code, with "pnpm dev".
  if (process.env.NODE_ENV === 'production') (await import('@carecrew/runtime/log')).printErrorsShort();
}

/** Errors that no page handled. */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, { routePath, routeType }) => {
  if (process.env['NEXT_RUNTIME'] !== 'nodejs') return;
  const { logError } = await import('@carecrew/runtime/log');
  logError(error, { where: routePath, kind: routeType });
};
