import { OfficeProblem, PrivacyDesk } from '@carecrew/office';
import { AccessDenied } from '@carecrew/security';
import { downloadResponse } from '@/server/file-response';
import { getDesk } from '@/server/staff';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    return downloadResponse(await (await getDesk(PrivacyDesk)).exportPatient((await params).id), 'application/json; charset=utf-8');
  } catch (error) {
    if (error instanceof OfficeProblem || error instanceof AccessDenied) return new Response(null, { status: 404 });
    throw error;
  }
}
