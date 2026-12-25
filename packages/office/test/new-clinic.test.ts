import { expect, it } from 'vitest';
import { AGENT_IDS } from '@carecrew/core';
import { createClinic, newClinicSchema, SetupDesk } from '../src/index';
import { openOffice } from './open-office';

const input = { name: 'Second Demo Clinic', kind: 'clinic', city: 'Demo City', address: '1 Example Road', phone: '10000 00200', adminName: 'Uma Demo', adminEmail: ' Uma@second.example ' } as const;

it('creates a clinic that its administrator can set up, apart from the others', async () => {
  const { services, pipeline, clinic: first, clock, channel } = await openOffice();
  const before = await first.staff.list();
  const { clinicId, adminId } = await createClinic(services, input);
  const clinic = services.store.forClinic(clinicId);
  expect(await clinic.clinics.list()).toMatchObject([{ id: clinicId, name: 'Second Demo Clinic', phone: '+911000000200', hours: [], emergencyNumbers: {} }]);
  expect(await clinic.staff.list()).toMatchObject([{ id: adminId, email: 'uma@second.example', role: 'admin', active: true }]);
  expect((await clinic.agentSettings.list()).map(({ agent }) => agent).sort()).toEqual([...AGENT_IDS].sort());
  expect(new Set((await clinic.templates.list()).map(({ approval }) => approval))).toEqual(new Set(['draft']));
  expect(await first.staff.list()).toEqual(before);

  const desk = new SetupDesk({ store: services.store, clock, pipeline, staff: { staffId: adminId, clinicId, role: 'admin' } });
  expect(await desk.progress()).toEqual({ clinic: false, doctors: false, knowledge: false, staff: false, agents: true, consent: true });

  // Even before any set-up, an emergency gets help and reaches the administrator.
  await pipeline.receive({ clinicId, from: '+911000912345', text: 'chest pain, cannot breathe', externalId: 'n.1' });
  expect(channel.sent.at(-1)?.text).toContain('112');
  expect(await clinic.emergencyAlerts.list({ where: { status: 'active' } })).toHaveLength(1);
  // And without doctors nothing can be booked or promised.
  await pipeline.receive({ clinicId, from: '+911000912346', text: 'kal shaam appointment chahiye', externalId: 'n.2' });
  expect(await clinic.appointments.list()).toEqual([]);
});

it('refuses incomplete details', () => {
  expect(newClinicSchema.safeParse({ ...input, phone: '12345' }).success).toBe(false);
  expect(newClinicSchema.safeParse({ ...input, adminEmail: 'uma' }).success).toBe(false);
  expect(newClinicSchema.safeParse({ ...input, name: '  ' }).success).toBe(false);
});
