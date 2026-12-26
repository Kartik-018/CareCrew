import { Desk, EVER, LATEST, type PatientSummary } from './desk';

export interface OpinionCard {
  id: string;
  patient: PatientSummary;
  doctorName: string;
  rating: number;
  comment?: string;
  state: 'open' | 'resolved' | 'review_requested' | 'noted';
  resolutionNote?: string;
  at: string;
}

/** Feedback from patients. Poor ratings wait here for a manager. */
export class FeedbackDesk extends Desk {
  /** The latest ratings first, then older ones that still wait for a manager. */
  async list(): Promise<OpinionCard[]> {
    await this.require('feedback.view', 'feedback');
    const [latest, escalated] = await Promise.all([this.store.feedback.list({ descending: true, limit: LATEST }), this.store.feedback.list({ from: { escalatedAt: EVER }, descending: true })]);
    const entries = [...latest, ...escalated.filter((entry) => entry.resolvedAt === undefined && !latest.some((other) => other.id === entry.id))];
    const [patients, visits, doctors] = await Promise.all([
      this.patientsWith(entries.map((entry) => entry.patientId)),
      this.store.appointments.list({ oneOf: { id: entries.map((entry) => entry.appointmentId) } }),
      this.store.doctors.list(),
    ]);
    await this.audit('view', 'feedback');
    return entries.flatMap((entry) => {
      const patient = patients.get(entry.patientId);
      if (!patient) return [];
      const doctorId = visits.find((visit) => visit.id === entry.appointmentId)?.doctorId;
      const isOpen = entry.escalatedAt !== undefined && entry.resolvedAt === undefined;
      return [
        {
          id: entry.id,
          // A manager needs to call an unhappy patient, so the number is shown until the case is closed.
          patient: isOpen ? { id: patient.id, name: patient.name, phone: patient.phone } : this.summary(patient),
          doctorName: doctors.find((doctor) => doctor.id === doctorId)?.name ?? '',
          rating: entry.rating,
          comment: entry.comment,
          state: isOpen ? 'open' : entry.resolvedAt ? 'resolved' : entry.reviewRequestedAt ? 'review_requested' : 'noted',
          resolutionNote: entry.resolutionNote,
          at: entry.createdAt,
        },
      ];
    });
  }

  async resolve(feedbackId: string, note: string): Promise<void> {
    await this.require('feedback.view', 'feedback', feedbackId);
    const entry = await this.store.feedback.update(feedbackId, { resolvedAt: this.now(), resolvedBy: this.staff.staffId, resolutionNote: this.textOf(note), updatedAt: this.now() });
    await this.audit('update', 'feedback', feedbackId, entry.patientId, 'Resolved');
  }
}
