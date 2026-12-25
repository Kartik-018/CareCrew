import { getRuntime } from '@/server/runtime';

/** Only used when Google sends the browser back after sign-in. */
export async function GET(request: Request): Promise<Response> {
  return (await getRuntime()).auth.handleCallback(request);
}
