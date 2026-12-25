import { freeSlots, istDayAt, type Appointment, type Doctor } from '@carecrew/core';
import type { Verdict } from '@carecrew/safety';
import { ConflictError } from '@carecrew/store';
import { Desk, type PatientSummary } from './desk';

export interface VisitCard {
  id: string;
  patient: PatientSummary;
  startsAt: string;
  endsAt: string;
  token: number;
  status: Appointment['status'];
  visitType: Appointment['visitType'];
}
export interface DoctorDay {
  id: string;
  name: string;
  speciality: string;
  visits: VisitCard[];
  /** Times that can still be booked. */
  free: string[];
}
export interface WaitingPatient {
  id: string;
  patient: PatientSummary;
  doctorName: string;
  from: string;
  until: string;
  offered: boolean;
}

/** The calendar, today's queue and the waitlist. */
export class VisitDesk extends Desk {
  /** One day for every doctor. A doctor sees only their own column. */
  async day(date: Date): Promise<DoctorDay[]> {
    await this.require('appointments.view', 'appointments');
    const [from, until] = [istDayAt(date, 0), istDayAt(date, 1)];
    const [doctors, visits, patients] = await Promise.all([this.store.doctors.list({ orderBy: 'name' }), this.store.appointments.list({ orderBy: 'startsAt' }), this.allPatients()]);
    await this.audit('view', 'appointments');
    return doctors
      .filter((doctor) => doctor.active && (this.staff.role !== 'doctor' || doctor.id === this.staff.doctorId))
      .map((doctor) => ({
        id: doctor.id,
        name: doctor.name,
        speciality: doctor.speciality,
        visits: visits
          .filter((visit) => visit.doctorId === doctor.id && visit.startsAt >= from.toISOString() && visit.startsAt < until.toISOString() && visit.status !== 'cancelled')
          .flatMap((visit) => {
            const patient = patients.get(visit.patientId);
            return patient ? [{ id: visit.id, patient: this.summary(patient), startsAt: visit.startsAt, endsAt: visit.endsAt, token: visit.token, status: visit.status, visitType: visit.visitType }] : [];
          }),
        free: freeSlots(doctor, visits, from, until, this.clock.now()).map((slot) => slot.startsAt.toISOString()),
      }));
  }

  async waitlist(): Promise<WaitingPatient[]> {
    await this.require('appointments.manage', 'waitlist');
    const [entries, doctors, patients] = await Promise.all([this.store.waitlist.list(), this.store.doctors.list(), this.allPatients()]);
    await this.audit('view', 'waitlist');
    return entries
      .filter((entry) => (entry.status === 'waiting' || entry.status === 'offered') && entry.until > this.now())
      .flatMap((entry) => {
        const patient = patients.get(entry.patientId);
        const doctor = doctors.find((item) => item.id === entry.doctorId);
        return patient && doctor ? [{ id: entry.id, patient: this.summary(patient), doctorName: doctor.name, from: entry.from, until: entry.until, offered: entry.status === 'offered' }] : [];
      });
  }

  /** Books a visit for a patient who called or walked in. */
  async book(patientId: string, doctorId: string, startsAt: string): Promise<{ id: string } | { taken: true }> {
    await this.require('appointments.manage', 'appointments');
    const patient = await this.openPatient(patientId);
    const { endsAt } = await this.#freeTime(doctorId, startsAt);
    if (!endsAt) return { taken: true };
    const earlier = await this.store.appointments.list({ where: { patientId, status: 'completed' }, limit: 1 });
    const visit: Appointment = { ...this.stamp(), patientId, doctorId, startsAt, endsAt, token: await this.pipeline.outreach.nextToken(this.store, doctorId, new Date(startsAt)), status: 'booked', visitType: earlier.length > 0 ? 'follow_up' : 'new' };
    if (!(await this.#save(() => this.store.appointments.insert(visit)))) return { taken: true };
    await this.pipeline.outreach.scheduleBooked(visit);
    await this.audit('create', 'appointments', visit.id, patient.id);
    return { id: visit.id };
  }

  /** Moves a visit. The Scheduler agent tells the patient. */
  async move(visitId: string, doctorId: string, startsAt: string): Promise<{ taken: true } | { verdict: Verdict | undefined }> {
    await this.require('appointments.manage', 'appointments', visitId);
    const before = await this.#booked(visitId);
    const { endsAt } = await this.#freeTime(doctorId, startsAt, visitId);
    if (!endsAt) return { taken: true };
    const token = await this.pipeline.outreach.nextToken(this.store, doctorId, new Date(startsAt));
    const after = await this.#save(() => this.store.appointments.update(visitId, { doctorId, startsAt, endsAt, token, updatedAt: this.now() }));
    if (!after) return { taken: true };
    await this.audit('update', 'appointments', visitId, before.patientId, 'Moved');
    return { verdict: await this.pipeline.outreach.visitMoved(before, after) };
  }

  async cancel(visitId: string): Promise<void> {
    await this.require('appointments.manage', 'appointments', visitId);
    const visit = await this.#booked(visitId);
    await this.store.appointments.update(visitId, { status: 'cancelled', updatedAt: this.now() });
    await this.pipeline.outreach.visitCancelled(visit);
    await this.audit('update', 'appointments', visitId, visit.patientId, 'Cancelled');
  }

  /** Marks a visit as done. The Feedback agent asks how it went a few hours later. */
  async complete(visitId: string): Promise<void> {
    const visit = await this.#finish(visitId, 'completed');
    await this.pipeline.outreach.visitCompleted(visit);
  }

  /** Marks a visit as missed. The Scheduler agent offers another time. */
  async missed(visitId: string): Promise<Verdict | undefined> {
    return this.pipeline.outreach.visitMissed(await this.#finish(visitId, 'no_show'));
  }

  async #finish(visitId: string, status: 'completed' | 'no_show'): Promise<Appointment> {
    await this.require('visits.finish', 'appointments', visitId);
    const visit = await this.#booked(visitId);
    if (this.staff.role === 'doctor' && visit.doctorId !== this.staff.doctorId) throw new Error('This visit is with another doctor');
    if (visit.startsAt > this.now()) throw new Error('This visit has not started yet');
    const updated = await this.store.appointments.update(visitId, { status, updatedAt: this.now() });
    await this.audit('update', 'appointments', visitId, visit.patientId, status);
    return updated;
  }

  async #booked(visitId: string): Promise<Appointment> {
    const visit = await this.store.appointments.get(visitId);
    if (visit?.status !== 'booked') throw new Error('This visit is not booked any more');
    return visit;
  }

  async #freeTime(doctorId: string, startsAt: string, ignoreVisitId?: string): Promise<{ doctor: Doctor; endsAt?: string }> {
    const doctor = await this.store.doctors.get(doctorId);
    if (!doctor?.active) throw new Error('This doctor is not available');
    const booked = (await this.store.appointments.list({ where: { doctorId, status: 'booked' } })).filter((visit) => visit.id !== ignoreVisitId);
    const start = new Date(startsAt);
    const [slot] = freeSlots(doctor, booked, start, new Date(start.getTime() + 1), this.clock.now());
    return { doctor, endsAt: slot?.endsAt.toISOString() };
  }

  /** Two people can choose the same time at once. The store lets only one of them have it. */
  async #save(write: () => Promise<Appointment>): Promise<Appointment | undefined> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof ConflictError) return undefined;
      throw error;
    }
  }
}
