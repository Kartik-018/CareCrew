import { logError } from '@carecrew/runtime';
import { getRuntime } from '@/server/runtime';

const TIMEOUT_MS = 5_000;

/** For the host, which restarts the app if this fails. Says nothing about what is wrong: the log does. */
export async function GET(): Promise<Response> {
  const headers = { 'cache-control': 'no-store' };
  let timer: NodeJS.Timeout | undefined;
  try {
    const tooLate = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('The health check took too long')), TIMEOUT_MS);
    });
    const { plannedWork } = await Promise.race([getRuntime().then((runtime) => runtime.health()), tooLate]);
    return Response.json({ status: 'ok', plannedWork }, { headers });
  } catch (error) {
    logError(error, { where: '/api/health' });
    return Response.json({ status: 'down' }, { status: 503, headers });
  } finally {
    clearTimeout(timer);
  }
}
