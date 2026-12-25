import { describe, expect, it } from 'vitest';
import { agentSettingSchema, emergencyAlertSchema, entitySchemas, newId, patientSchema } from '../src/index';

const base = { id: 'x1', clinicId: 'c1', createdAt: '2026-12-25T12:00:00.000Z', updatedAt: '2026-12-25T12:00:00.000Z' };

it('makes unique ids that sort in the order they were made', () => {
  const ids = Array.from({ length: 10_000 }, () => newId());
  expect([...ids].sort()).toEqual(ids);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

describe('records', () => {
  it('always belong to a clinic', () => {
    for (const schema of Object.values(entitySchemas)) {
      const result = schema.safeParse({ ...base, clinicId: undefined });
      expect(result.error?.issues.some((issue) => issue.path[0] === 'clinicId')).toBe(true);
    }
  });

  it.each(['safety', 'supervisor'])('cannot switch off the %s agent', (agent) => {
    const setting = { ...base, agent, enabled: false, autonomy: 'auto_safe', tone: 'warm' };
    expect(agentSettingSchema.safeParse(setting).success).toBe(false);
    expect(agentSettingSchema.safeParse({ ...setting, enabled: true }).success).toBe(true);
    expect(agentSettingSchema.safeParse({ ...setting, enabled: true, hours: { start: '09:00', end: '18:00' } }).success).toBe(false);
    expect(agentSettingSchema.safeParse({ ...setting, enabled: true, languages: ['en'] }).success).toBe(false);
    expect(agentSettingSchema.safeParse({ ...setting, agent: 'billing', hours: { start: '09:00', end: '18:00' }, languages: ['en'] }).success).toBe(true);
  });

  it('cannot close an emergency without a name and a note', () => {
    const alert = { ...base, conversationId: 'v1', patientId: 'p1', messageId: 'm1', level: 'emergency', categories: ['chest_pain'], status: 'closed' };
    expect(emergencyAlertSchema.safeParse(alert).success).toBe(false);
    expect(emergencyAlertSchema.safeParse({ ...alert, closedBy: 's1', closingNote: 'Family reached hospital' }).success).toBe(true);
  });

  it('needs a phone number with a country code', () => {
    const patient = { ...base, name: 'Demo Patient', language: 'en' };
    expect(patientSchema.safeParse({ ...patient, phone: '9876543210' }).success).toBe(false);
    expect(patientSchema.safeParse({ ...patient, phone: '+919876543210' }).success).toBe(true);
  });
});
