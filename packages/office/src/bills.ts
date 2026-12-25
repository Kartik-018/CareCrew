import type { Invoice } from '@carecrew/core';
import type { Verdict } from '@carecrew/safety';
import { Desk, type PatientSummary } from './desk';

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

/** Dues, payments and insurance claims. */
export class BillDesk extends Desk {
  async list(): Promise<BillCard[]> {
    await this.require('billing.manage', 'invoices');
    const [bills, patients] = await Promise.all([this.store.invoices.list({ orderBy: 'dueAt', descending: true }), this.visiblePatients()]);
    await this.audit('view', 'invoices');
    return bills.flatMap((bill) => {
      const patient = patients.get(bill.patientId);
      return patient
        ? [{ id: bill.id, patient: this.summary(patient), description: bill.description, amountPaise: bill.amountPaise, status: bill.status, claimStatus: bill.claimStatus, dueAt: bill.dueAt, remindersSent: bill.remindersSent ?? 0 }]
        : [];
    });
  }

  /** Adds a bill. The Billing agent reminds the patient the day after it is due. */
  async add(patientId: string, description: string, amountPaise: number, dueAt: string): Promise<void> {
    await this.require('billing.manage', 'invoices');
    const patient = await this.openPatient(patientId);
    if (amountPaise <= 0) throw new Error('Enter an amount above zero');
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
    if (bill?.status !== 'due') throw new Error('There is nothing to pay on this bill');
    return bill;
  }
}
