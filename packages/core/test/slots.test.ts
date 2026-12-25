import { describe, expect, it } from 'vitest';
import { freeSlots, fromIst, toIst, type Appointment, type Doctor } from '../src/index';

const stamp = { clinicId: 'c1', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' };
const doctor: Doctor = {
  ...stamp,
  id: 'd1',
  name: 'Dr. Demo',
  speciality: 'Dermatology',
  consultMinutes: 30,
  feePaise: 60_000,
  sessions: [{ weekday: 6, hours: { start: '17:00', end: '20:00' }, breaks: [{ start: '18:00', end: '18:30' }] }],
  leaveDays: ['2027-01-02'],
  active: true,
};
// Saturday 26 December 2026
const saturday = fromIst(2026, 12, 26);
const sunday = fromIst(2026, 12, 27);
const friday = fromIst(2026, 12, 25, 18);
const times = (...args: Parameters<typeof freeSlots>) =>
  freeSlots(...args).map(({ startsAt }) => `${toIst(startsAt).hour}:${String(toIst(startsAt).minute).padStart(2, '0')}`);

describe('freeSlots', () => {
  it('follows sessions and breaks', () => {
    expect(times(doctor, [], saturday, sunday, friday)).toEqual(['17:00', '17:30', '18:30', '19:00', '19:30']);
  });

  it('skips booked times but reuses cancelled ones', () => {
    const at = (hour: number, minute: number) => fromIst(2026, 12, 26, hour, minute).toISOString();
    const visit: Appointment = { ...stamp, id: 'a1', patientId: 'p1', doctorId: 'd1', startsAt: at(17, 15), endsAt: at(17, 45), token: 1, status: 'booked', visitType: 'new' };
    expect(times(doctor, [visit], saturday, sunday, friday)).toEqual(['18:30', '19:00', '19:30']);
    expect(times(doctor, [{ ...visit, status: 'cancelled' }], saturday, sunday, friday)).toHaveLength(5);
  });

  it('offers nothing in the past, on leave, on other days or for an inactive doctor', () => {
    expect(times(doctor, [], saturday, sunday, fromIst(2026, 12, 26, 19))).toEqual(['19:30']);
    expect(times(doctor, [], fromIst(2027, 1, 2), fromIst(2027, 1, 3), friday)).toEqual([]);
    expect(times(doctor, [], sunday, fromIst(2027, 1, 2), friday)).toEqual([]);
    expect(times({ ...doctor, active: false }, [], saturday, sunday, friday)).toEqual([]);
  });

  it('respects the asked time range', () => {
    expect(times(doctor, [], fromIst(2026, 12, 26, 19), sunday, friday)).toEqual(['19:00', '19:30']);
  });
});
