import { getRuntime } from '@/server/runtime';

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const [{ token }, { links }] = await Promise.all([params, getRuntime()]);
  const file = await links.reportFile(token);
  if (!file) return new Response(null, { status: 303, headers: { Location: `/r/${encodeURIComponent(token)}` } });
  return new Response(new Uint8Array(file.content), {
    headers: {
      'Content-Type': file.type,
      'Content-Disposition': 'inline; filename="report"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
