import type { Invoice } from '@carecrew/core';
import type { Verdict } from '@carecrew/safety';
import { Desk, LATEST, OfficeProblem, type PatientSummary } from './desk';

export interface BillCard {
  id: string;
  patient: PatientSummary;
  description: string;
  amountPaise: number;
  status: Invoice['status'];
  claimStatus: Invoice['claimStatus'];
  dueAt: string;
  remindersSent: number;
}

export interface PriceRow {
  id: string;
  title: string;
  pricePaise: number;
}

/** Dues, payments and insurance claims. */
export class BillDesk extends Desk {
  /** Every bill that is due or waits for an insurer, and the latest settled ones. */
  async list(): Promise<BillCard[]> {
    await this.require('billing.manage', 'invoices');
    const newestFirst = { orderBy: 'dueAt', descending: true } as const;
    const [due, settled, claimed] = await Promise.all([
      this.store.invoices.list({ where: { status: 'due' }, ...newestFirst }),
      this.store.invoices.list({ oneOf: { status: ['paid', 'cancelled'] }, ...newestFirst, limit: LATEST }),
      this.store.invoices.list({ where: { claimStatus: 'submitted' }, ...newestFirst }),
    ]);
    const bills = [...new Map([...due, ...settled, ...claimed].map((bill) => [bill.id, bill])).values()];
    const patients = await this.visiblePatients(bills.map((bill) => bill.patientId));
    await this.audit('view', 'invoices');
    return bills.flatMap((bill) => {
      const patient = patients.get(bill.patientId);
      return patient
        ? [{ id: bill.id, patient: this.summary(patient), description: bill.description, amountPaise: bill.amountPaise, status: bill.status, claimStatus: bill.claimStatus, dueAt: bill.dueAt, remindersSent: bill.remindersSent ?? 0 }]
        : [];
    });
  }

  /** Fees and package prices, the same ones the Billing agent quotes. */
  async prices(): Promise<PriceRow[]> {
    await this.require('billing.manage', 'knowledge');
    const [entries, doctors] = await Promise.all([this.store.knowledge.list({ orderBy: 'title' }), this.store.doctors.list({ orderBy: 'name' })]);
    return [
      ...doctors.filter((doctor) => doctor.active).map((doctor) => ({ id: doctor.id, title: `${doctor.name}, ${doctor.speciality}`, pricePaise: doctor.feePaise })),
      ...entries.flatMap(({ id, title, pricePaise }) => (pricePaise === undefined ? [] : [{ id, title, pricePaise }])),
    ];
  }

  /** How many discount requests are waiting for a manager. */
  async discountsWaiting(): Promise<number> {
    await this.require('billing.manage', 'approvals');
    const pending = await this.store.approvals.list({ where: { status: 'pending' } });
    return pending.filter((approval) => approval.violations.some((violation) => violation.policy === 'discount_needs_staff')).length;
  }

  /** Adds a bill. The Billing agent reminds the patient the day after it is due. */
  async add(patientId: string, description: string, amountPaise: number, dueAt: string): Promise<void> {
    await this.require('billing.manage', 'invoices');
    const patient = await this.openPatient(patientId);
    if (amountPaise <= 0) throw new OfficeProblem('amount');
    const bill = await this.store.invoices.insert({ ...this.stamp(), patientId: patient.id, description: this.textOf(description), amountPaise, status: 'due', dueAt, claimStatus: 'none' });
    await this.pipeline.outreach.schedulePaymentReminder(bill);
    await this.audit('create', 'invoices', bill.id, patient.id);
  }

  async remind(billId: string): Promise<Verdict | undefined> {
    const bill = await this.#due(billId);
    await this.audit('message', 'invoices', billId, bill.patientId, 'Payment reminder');
    return this.pipeline.outreach.remindAboutPayment(this.staff.clinicId, billId);
  }

  /** Records a payment made at the desk. */
  async markPaid(billId: string): Promise<void> {
    const bill = await this.#due(billId);
    const paid = await this.store.invoices.update(billId, { status: 'paid', paidAt: this.now(), updatedAt: this.now() });
    await this.audit('update', 'invoices', billId, bill.patientId, 'Paid at the desk');
    await this.pipeline.outreach.paymentReceived(paid);
  }

  async setClaim(billId: string, claimStatus: Invoice['claimStatus']): Promise<void> {
    await this.require('billing.manage', 'invoices', billId);
    const bill = await this.store.invoices.update(billId, { claimStatus, updatedAt: this.now() });
    await this.audit('update', 'invoices', billId, bill.patientId, `Claim ${claimStatus}`);
  }

  async #due(billId: string): Promise<Invoice> {
    await this.require('billing.manage', 'invoices', billId);
    const bill = await this.store.invoices.get(billId);
    if (bill?.status !== 'due') throw new OfficeProblem('nothing_due');
    return bill;
  }
}
