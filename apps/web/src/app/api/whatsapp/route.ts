import { after } from 'next/server';
import { readBody } from '@/server/read-body';
import { getRuntime } from '@/server/runtime';

/** WhatsApp sends at most 3 MB. */
const MAX_BYTES = 3_500_000;

/** WhatsApp calls this once, when the webhook is set up. */
export async function GET(request: Request): Promise<Response> {
  const { whatsapp } = await getRuntime();
  if (!whatsapp) return new Response(null, { status: 404 });
  const challenge = whatsapp.answerSetup(new URL(request.url).searchParams);
  return challenge === undefined ? new Response(null, { status: 403 }) : new Response(challenge, { headers: { 'content-type': 'text/plain' } });
}

/** Messages from patients and news about messages to them. */
export async function POST(request: Request): Promise<Response> {
  const { whatsapp } = await getRuntime();
  if (!whatsapp) return new Response(null, { status: 404 });
  const body = await readBody(request, MAX_BYTES);
  if (!body) return new Response(null, { status: 413 });
  const { status, work } = await whatsapp.receive(body, request.headers.get('x-hub-signature-256'));
  after(work);
  return new Response(null, { status });
}
