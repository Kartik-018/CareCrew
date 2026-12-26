import type { CarePlan } from '@carecrew/core';
import { Desk, LATEST, OfficeProblem, type PatientSummary } from './desk';

export interface CareCard {
  id: string;
  patient: PatientSummary;
  doctorName: string;
  kind: CarePlan['kind'];
  /** Missing for staff who may not see clinical information. */
  text?: string;
  dueAt: string;
  repeatDays?: number;
  status: CarePlan['status'];
  /** It should have gone out already, but could not be sent. */
  overdue: boolean;
}
export interface NewCarePlan {
  patientId: string;
  kind: CarePlan['kind'];
  text: string;
  dueAt: string;
  repeatDays?: number;
}

/** Follow-ups, vaccinations and care reminders. Only a doctor can write them, and agents repeat them word for word. */
export class CareDesk extends Desk {
  /** Everything planned, the next one first, and then the latest finished ones. */
  async list(): Promise<CareCard[]> {
    // Billing staff see patients but not who needs a follow-up or a vaccination.
    await this.require('appointments.view', 'carePlans');
    const [planned, finished, doctors] = await Promise.all([
      this.store.carePlans.list({ where: { status: 'scheduled' }, orderBy: 'dueAt' }),
      this.store.carePlans.list({ oneOf: { status: ['sent', 'done', 'stopped'] }, orderBy: 'dueAt', descending: true, limit: LATEST }),
      this.store.doctors.list(),
    ]);
    const plans = [...planned, ...finished];
    const patients = await this.visiblePatients(plans.map((plan) => plan.patientId));
    await this.audit('view', 'carePlans');
    return plans.flatMap((plan) => {
      const patient = patients.get(plan.patientId);
      if (!patient) return [];
      return [
        {
          id: plan.id,
          patient: this.summary(patient),
          doctorName: doctors.find((doctor) => doctor.id === plan.doctorId)?.name ?? '',
          kind: plan.kind,
          text: this.allows('clinical.view') ? plan.text : undefined,
          dueAt: plan.dueAt,
          repeatDays: plan.repeatDays,
          status: plan.status,
          overdue: plan.status === 'scheduled' && plan.dueAt < this.now(),
        },
      ];
    });
  }

  async add(input: NewCarePlan): Promise<void> {
    await this.require('care_plans.write', 'carePlans');
    const patient = await this.openPatient(input.patientId);
    if (!this.staff.doctorId) throw new OfficeProblem('doctor_only');
    if (input.dueAt <= this.now()) throw new OfficeProblem('past_time');
    const plan = await this.store.carePlans.insert({ ...this.stamp(), patientId: patient.id, doctorId: this.staff.doctorId, kind: input.kind, text: this.textOf(input.text), dueAt: input.dueAt, repeatDays: input.repeatDays, status: 'scheduled' });
    await this.pipeline.outreach.scheduleCarePlan(plan);
    await this.audit('create', 'carePlans', plan.id, patient.id);
  }

  async stop(planId: string): Promise<void> {
    await this.require('appointments.view', 'carePlans', planId);
    const plan = await this.store.carePlans.get(planId);
    if (!plan) throw new OfficeProblem('not_yours');
    await this.openPatient(plan.patientId);
    await this.store.carePlans.update(planId, { status: 'stopped', updatedAt: this.now() });
    await this.pipeline.outreach.stopCarePlan(plan);
    await this.audit('update', 'carePlans', planId, plan.patientId, 'Stopped');
  }
}
