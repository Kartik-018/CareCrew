import { addDefaults, defaultConsentTexts } from '@carecrew/agents';
import { newId, phoneInput, type Clock } from '@carecrew/core';
import { copyClinic, InMemoryStore, type Store } from '@carecrew/store';
import { z } from 'zod';

const line = z.string().trim().min(1).max(200);
export const newClinicSchema = z.object({ name: line, kind: z.enum(['clinic', 'lab']), city: line, address: line, phone: phoneInput, adminName: line, adminEmail: z.string().trim().toLowerCase().pipe(z.email()) });
export type NewClinic = z.infer<typeof newClinicSchema>;

/** Doctors' offices keep records for three years. The clinic can choose another time in Settings. */
const RETENTION_DAYS = 3 * 365;

/**
 * Creates a clinic with its first administrator, who fills in the rest on the set-up page. Opening hours and doctors
 * stay empty, so the agents cannot promise anything before that. Templates wait for WhatsApp's approval.
 */
export async function createClinic({ store, clock }: { store: Store; clock: Clock }, input: NewClinic): Promise<{ clinicId: string; adminId: string }> {
  const { name, kind, city, address, phone, adminName, adminEmail } = newClinicSchema.parse(input);
  const [clinicId, adminId, now] = [newId(), newId(), clock.now().toISOString()];
  const stamp = { clinicId, createdAt: now, updatedAt: now };
  // Built in memory first, so a failure cannot leave half a clinic.
  const draft = new InMemoryStore();
  const clinic = draft.forClinic(clinicId);
  await clinic.clinics.insert({ ...stamp, id: clinicId, name, kind, city, address, phone, emergencyNumbers: {}, hours: [], consentTexts: defaultConsentTexts(name), retentionDays: RETENTION_DAYS });
  await clinic.staff.insert({ ...stamp, id: adminId, name: adminName, email: adminEmail, role: 'admin', onDuty: true, active: true });
  await addDefaults(clinic, stamp, { approval: 'draft' });
  await clinic.auditLog.insert({ ...stamp, id: newId(), actor: { kind: 'system' }, action: 'create', entity: 'clinics', entityId: clinicId, detail: 'New clinic' });
  await copyClinic(draft, store, clinicId);
  return { clinicId, adminId };
}
