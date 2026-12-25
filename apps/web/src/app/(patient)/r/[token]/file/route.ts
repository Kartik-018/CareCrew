import { fileResponse } from '@/server/file-response';
import { getRuntime } from '@/server/runtime';

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const [{ token }, { links }] = await Promise.all([params, getRuntime()]);
  const file = await links.reportFile(token);
  return file ? fileResponse(file) : new Response(null, { status: 303, headers: { Location: `/r/${encodeURIComponent(token)}` } });
}
