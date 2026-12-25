import { BackupDesk, OfficeProblem } from '@carecrew/office';
import { AccessDenied } from '@carecrew/security';
import { z } from 'zod';
import { downloadResponse } from '@/server/file-response';
import { getRuntime } from '@/server/runtime';
import { currentStaff, signedIn } from '@/server/staff';

const MAX_BYTES = 400_000_000;

async function openDesk(): Promise<BackupDesk> {
  const [runtime, staff] = await Promise.all([getRuntime(), currentStaff()]);
  return new BackupDesk({ ...runtime, staff });
}

export async function GET(): Promise<Response> {
  try {
    return downloadResponse(await (await openDesk()).make(), 'application/octet-stream');
  } catch (error) {
    if (error instanceof AccessDenied) return new Response(null, { status: 403 });
    throw error;
  }
}

/** Puts a backup back. Not a server action, because a backup with many reports is larger than those allow. */
export async function POST(request: Request): Promise<Response> {
  // Another website must not be able to send a file here with this person's sign-in.
  const origin = request.headers.get('origin');
  if (origin === null || new URL(origin).host !== request.headers.get('host')) return new Response(null, { status: 403 });
  if (!(await signedIn())) return new Response(null, { status: 401 });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return Response.json({ ok: false, problem: 'invalid' }, { status: 413 });
  try {
    return Response.json({ ok: true, madeAt: await (await openDesk()).restore(await request.text()) });
  } catch (error) {
    if (error instanceof OfficeProblem) return Response.json({ ok: false, problem: error.problem }, { status: 400 });
    if (error instanceof z.ZodError) return Response.json({ ok: false, problem: 'backup_unreadable' }, { status: 400 });
    if (error instanceof AccessDenied) return new Response(null, { status: 403 });
    throw error;
  }
}
