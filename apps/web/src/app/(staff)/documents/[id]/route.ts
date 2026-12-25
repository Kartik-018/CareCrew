import { PatientDesk } from '@carecrew/office';
import { fileResponse } from '@/server/file-response';
import { getDesk } from '@/server/staff';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const [{ id }, desk] = await Promise.all([params, getDesk(PatientDesk)]);
  return desk.openDocument(id).then(fileResponse, () => new Response(null, { status: 404 }));
}
