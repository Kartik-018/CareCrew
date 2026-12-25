import type { Role } from '@carecrew/core';

export type Permission =
  | 'patients.view'
  | 'patients.view_contact'
  | 'patients.edit'
  | 'conversations.reply'
  | 'appointments.view'
  | 'appointments.manage'
  /** Record that a visit happened or was missed. */
  | 'visits.finish'
  | 'clinical.view'
  | 'clinical.reply'
  | 'care_plans.write'
  | 'reports.view_status'
  | 'reports.view_contents'
  | 'reports.upload'
  | 'approvals.decide'
  | 'billing.manage'
  | 'discounts.approve'
  | 'emergencies.handle'
  | 'feedback.view'
  | 'metrics.view'
  | 'agents.manage'
  | 'knowledge.manage'
  /** Clinic details, doctors, opening hours and message rates. */
  | 'clinic.manage'
  | 'staff.manage'
  | 'privacy.manage'
  | 'logs.view';

/** Emergencies are open to every role, because whoever sees one first must be able to act. */
const PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  receptionist: ['patients.view', 'patients.view_contact', 'patients.edit', 'conversations.reply', 'appointments.view', 'appointments.manage', 'visits.finish', 'reports.view_status', 'approvals.decide', 'emergencies.handle'],
  nurse: ['patients.view', 'patients.view_contact', 'appointments.view', 'appointments.manage', 'visits.finish', 'clinical.view', 'clinical.reply', 'reports.view_status', 'reports.view_contents', 'reports.upload', 'emergencies.handle'],
  doctor: ['patients.view', 'patients.view_contact', 'appointments.view', 'visits.finish', 'clinical.view', 'clinical.reply', 'care_plans.write', 'reports.view_status', 'reports.view_contents', 'reports.upload', 'emergencies.handle'],
  billing: ['patients.view', 'patients.view_contact', 'billing.manage', 'emergencies.handle'],
  manager: ['metrics.view', 'appointments.view', 'feedback.view', 'approvals.decide', 'discounts.approve', 'agents.manage', 'knowledge.manage', 'clinic.manage', 'emergencies.handle'],
  admin: ['metrics.view', 'agents.manage', 'knowledge.manage', 'clinic.manage', 'staff.manage', 'privacy.manage', 'logs.view', 'emergencies.handle'],
};

export interface StaffIdentity {
  staffId: string;
  clinicId: string;
  role: Role;
  /** Set for doctors. They see only their own patients. */
  doctorId?: string;
}

export class AccessDenied extends Error {
  constructor(permission: Permission) {
    super(`This role does not have access: ${permission}`);
    this.name = 'AccessDenied';
  }
}

export function can(staff: StaffIdentity, permission: Permission): boolean {
  return PERMISSIONS[staff.role].includes(permission);
}

export function assertCan(staff: StaffIdentity, permission: Permission): void {
  if (!can(staff, permission)) throw new AccessDenied(permission);
}

/** `patientDoctorIds` are the doctors the patient has booked with or been referred to. */
export function canSeePatient(staff: StaffIdentity, patient: { clinicId: string }, patientDoctorIds: readonly string[]): boolean {
  if (staff.clinicId !== patient.clinicId || !can(staff, 'patients.view')) return false;
  return staff.role !== 'doctor' || (staff.doctorId !== undefined && patientDoctorIds.includes(staff.doctorId));
}
