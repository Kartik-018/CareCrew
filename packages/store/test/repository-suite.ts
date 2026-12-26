import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entitySchemas, type Appointment, type Job, type Message, type Patient } from '@carecrew/core';
import { ConflictError, NotFoundError, type ClinicRecords, type Store } from '../src/index';

const time = '2026-12-25T12:00:00.000Z';
const base = (id: string, clinicId = 'c1') => ({ id, clinicId, createdAt: time, updatedAt: time });
export const patient = (id: string, extra: Partial<Patient> = {}): Patient => ({
  ...base(id),
  name: `Demo ${id}`,
  phone: '+911000000001',
  language: 'hinglish',
  ...extra,
});
const appointment = (id: string, extra: Partial<Appointment> = {}): Appointment => ({
  ...base(id),
  patientId: 'p1',
  doctorId: 'd1',
  startsAt: '2026-12-26T12:00:00.000Z',
  endsAt: '2026-12-26T12:15:00.000Z',
  token: 1,
  status: 'booked',
  visitType: 'new',
  ...extra,
});
const job = (id: string, extra: Partial<Job> = {}): Job => ({ ...base(id), type: 'remind', payload: {}, runAt: time, attempts: 0, status: 'waiting', ...extra });

/** Every store must pass this same suite. */
export function repositorySuite(name: string, open: () => Promise<Store>): void {
  describe(`${name}: repository suite`, () => {
    let store: Store;
    beforeEach(async () => {
      store = await open();
    });
    afterEach(() => store.close());

    it('saves, reads, changes and deletes a record', async () => {
      const { patients } = store.forClinic('c1');
      await patients.insert(patient('p1', { insurer: 'Demo Insurance' }));
      expect(await patients.get('p1')).toEqual(patient('p1', { insurer: 'Demo Insurance' }));
      const changed = await patients.update('p1', { name: 'नया नाम', insurer: undefined });
      expect(changed.name).toBe('नया नाम');
      expect(changed.insurer).toBeUndefined();
      expect(await patients.delete('p1')).toBe(true);
      expect(await patients.delete('p1')).toBe(false);
      expect(await patients.get('p1')).toBeUndefined();
    });

    it('finds records by a list of values and by a range', async () => {
      const { appointments, patients, reports } = store.forClinic('c1');
      for (const [id, hour, status] of [['a1', '09', 'completed'], ['a2', '10', 'booked'], ['a3', '11', 'booked'], ['a4', '12', 'no_show']] as const) {
        await appointments.insert(appointment(id, { patientId: `p${id}`, startsAt: `2026-12-26T${hour}:00:00.000Z`, endsAt: `2026-12-26T${hour}:15:00.000Z`, status }));
      }
      await store.forClinic('c2').appointments.insert({ ...appointment('other'), clinicId: 'c2' });
      const ids = async (options: Parameters<typeof appointments.list>[0]) => (await appointments.list({ orderBy: 'startsAt', ...options })).map((row) => row.id);
      expect(await ids({ oneOf: { status: ['completed', 'no_show'] } })).toEqual(['a1', 'a4']);
      expect(await ids({ oneOf: { patientId: ['pa2', 'pa4', 'nobody'] }, where: { status: 'booked' } })).toEqual(['a2']);
      expect(await ids({ oneOf: { id: [] } })).toEqual([]);
      expect(await ids({ oneOf: { id: ['a1', 'other'] } })).toEqual(['a1']);
      // The first time is part of the range, the last is not.
      expect(await ids({ from: { startsAt: '2026-12-26T10:00:00.000Z' }, until: { startsAt: '2026-12-26T12:00:00.000Z' } })).toEqual(['a2', 'a3']);
      expect(await ids({ until: { startsAt: '2026-12-26T12:00:00.000Z' }, descending: true, limit: 2 })).toEqual(['a3', 'a2']);
      // A field without a value is in no range.
      await reports.insert({ ...base('r1'), patientId: 'p1', title: 'Demo', status: 'ready' });
      await reports.insert({ ...base('r2'), patientId: 'p1', title: 'Demo', status: 'shared', sharedAt: time });
      expect((await reports.list({ from: { sharedAt: '1970-01-01T00:00:00.000Z' } })).map((row) => row.id)).toEqual(['r2']);
      expect((await reports.list({ until: { sharedAt: '2030-01-01T00:00:00.000Z' } })).map((row) => row.id)).toEqual(['r2']);
      await patients.insert(patient('p1'));
      expect((await patients.list({ oneOf: { id: ['p1', 'p2'] } })).map((row) => row.name)).toEqual(['Demo p1']);
    });

    it('replaces one clinic in a single step, or not at all', async () => {
      const own = store.forClinic('c1');
      const empty = Object.fromEntries(Object.keys(entitySchemas).map((name) => [name, []])) as unknown as ClinicRecords;
      await own.patients.insert(patient('old'));
      await store.forClinic('c2').patients.insert({ ...patient('other'), clinicId: 'c2' });
      const refused = [
        { ...empty, patients: [patient('new'), patient('new')] },
        { ...empty, patients: [patient('new')], appointments: [appointment('a1'), appointment('a2')] },
        { ...empty, patients: [{ ...patient('new'), name: '' }] },
        { ...empty, patients: [{ ...patient('new'), clinicId: 'c2' }] },
        { ...empty, patients: [patient('other')] },
      ];
      for (const records of refused) {
        await expect(store.replaceClinic('c1', records)).rejects.toThrow();
        expect((await own.patients.list()).map((item) => item.id)).toEqual(['old']);
      }
      await store.replaceClinic('c1', { ...empty, patients: [patient('new')], appointments: [appointment('a1')] });
      expect((await own.patients.list()).map((item) => item.id)).toEqual(['new']);
      expect(await own.appointments.list()).toHaveLength(1);
      expect(await store.forClinic('c2').patients.list()).toHaveLength(1);
    });

    it('never shows or changes another clinic', async () => {
      await store.forClinic('c1').patients.insert(patient('p1'));
      const other = store.forClinic('c2').patients;
      expect(await other.get('p1')).toBeUndefined();
      expect(await other.list()).toEqual([]);
      expect(await other.delete('p1')).toBe(false);
      await expect(other.update('p1', { name: 'x' })).rejects.toThrow(NotFoundError);
      await expect(other.insert(patient('p2'))).rejects.toThrow();
      expect(await store.forClinic('c1').patients.get('p1')).toBeDefined();
    });

    it('filters, sorts and limits', async () => {
      const { patients } = store.forClinic('c1');
      await patients.insert(patient('p1', { name: 'C', language: 'en' }));
      await patients.insert(patient('p2', { name: 'A', phone: '+911000000002' }));
      await patients.insert(patient('p3', { name: 'B' }));
      const names = async (options: Parameters<typeof patients.list>[0]) => (await patients.list(options)).map((p) => p.name);
      expect(await names({ orderBy: 'name' })).toEqual(['A', 'B', 'C']);
      expect(await names({ orderBy: 'name', descending: true, limit: 2 })).toEqual(['C', 'B']);
      expect(await names({ where: { phone: '+911000000002' } })).toEqual(['A']);
      expect(await names({ where: { language: 'hinglish' }, orderBy: 'name' })).toEqual(['A', 'B']);
    });

    it('returns copies, so callers cannot change stored data by accident', async () => {
      const { patients } = store.forClinic('c1');
      await patients.insert(patient('p1'));
      const copy = await patients.get('p1');
      copy!.name = 'changed';
      expect((await patients.get('p1'))?.name).toBe('Demo p1');
    });

    it('rejects invalid records', async () => {
      await expect(store.forClinic('c1').patients.insert(patient('p1', { phone: '12345' }))).rejects.toThrow();
      expect(await store.forClinic('c1').patients.list()).toEqual([]);
    });

    it('never books one doctor twice at the same time, even in parallel', async () => {
      const { appointments } = store.forClinic('c1');
      const results = await Promise.allSettled([appointments.insert(appointment('a1')), appointments.insert(appointment('a2'))]);
      expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
      const failed = results.find((result) => result.status === 'rejected');
      expect(failed?.reason).toBeInstanceOf(ConflictError);
      const [booked] = await appointments.list();
      await appointments.update(booked!.id, { status: 'cancelled' });
      await appointments.insert(appointment('a3'));
    });

    it('ignores the same incoming WhatsApp message the second time', async () => {
      const { messages } = store.forClinic('c1');
      const message: Message = { ...base('m1'), conversationId: 'v1', patientId: 'p1', direction: 'inbound', author: { kind: 'patient' }, text: 'Hi', status: 'received', sentAt: time, externalId: 'wamid.1' };
      await messages.insert(message);
      await expect(messages.insert({ ...message, id: 'm2' })).rejects.toThrow(ConflictError);
    });

    it('hands each due job to one worker, earliest first', async () => {
      await store.jobs.insert(job('late', { runAt: '2026-12-25T11:59:00.000Z' }));
      await store.jobs.insert(job('early', { runAt: '2026-12-25T11:00:00.000Z', clinicId: 'c2' }));
      await store.jobs.insert(job('future', { runAt: '2026-12-26T00:00:00.000Z' }));
      const now = new Date(time);
      const lock = new Date('2026-12-25T12:05:00.000Z');
      const claimed = await Promise.all([store.jobs.claim(now, lock), store.jobs.claim(now, lock), store.jobs.claim(now, lock)]);
      expect(claimed.map((j) => j?.id).filter(Boolean).sort()).toEqual(['early', 'late']);
      expect(await store.jobs.nextRunAt()).toEqual(new Date('2026-12-26T00:00:00.000Z'));
      expect((await store.jobs.claim(lock, new Date('2026-12-25T12:10:00.000Z')))?.id).toBe('early');
    });

    it('runs work with the same key one after another', async () => {
      const steps: string[] = [];
      const pause = () => new Promise((resolve) => setTimeout(resolve, 20));
      const work = (name: string) => async () => {
        steps.push(`${name} starts`);
        await pause();
        steps.push(`${name} ends`);
        if (name === 'a') throw new Error('failed');
        return name;
      };
      const results = await Promise.allSettled([store.exclusive('k', work('a')), store.exclusive('k', work('b')), store.exclusive('other', () => Promise.resolve('c'))]);
      expect(results.map((result) => (result.status === 'fulfilled' ? result.value : 'failed'))).toEqual(['failed', 'b', 'c']);
      expect(steps).toEqual(['a starts', 'a ends', 'b starts', 'b ends']);
    });

    it('keeps files apart by clinic', async () => {
      const content = new Uint8Array(Array.from({ length: 1000 }, (_, index) => index % 256));
      const key = await store.files.put('c1', content);
      expect(await store.files.get('c1', key)).toEqual(content);
      // A store may say that the file is not there, or refuse with an error.
      expect(await store.files.get('c2', key).catch(() => undefined)).toBeUndefined();
      await store.files.delete('c2', key).catch(() => undefined);
      expect(await store.files.get('c1', key)).toEqual(content);
      await store.files.delete('c1', key);
      expect(await store.files.get('c1', key)).toBeUndefined();
    });

    it('finds a waiting job by key within one clinic', async () => {
      await store.jobs.insert(job('j1', { key: 'reminder:a1' }));
      expect((await store.jobs.waitingByKey('c1', 'reminder:a1'))?.id).toBe('j1');
      expect(await store.jobs.waitingByKey('c2', 'reminder:a1')).toBeUndefined();
      await store.jobs.update(job('j1', { key: 'reminder:a1', status: 'done' }));
      expect(await store.jobs.waitingByKey('c1', 'reminder:a1')).toBeUndefined();
    });
  });
}
