import { istDayAt, toIst } from '@carecrew/core';
import { EVER, type PatientSummary } from './desk';
import { Office } from './office';

export type TaskName = 'emergencies' | 'clinical' | 'front_desk' | 'approvals' | 'to_mark' | 'unhappy' | 'not_sent' | 'reports_to_add' | 'overdue_bills';

export interface DayBrief {
  /** The clinic can turn the summary off. The list of waiting work always stays. */
  isOn: boolean;
  name: string;
  part: 'morning' | 'afternoon' | 'evening';
  /** Work that is waiting for this person, most urgent first. */
  tasks: { name: TaskName; count: number }[];
  /** Missing for staff who do not see the calendar. */
  visits?: { total: number; left: number; newPatients: number; done: number; toMark: number; missed: PatientSummary[]; nextAt?: string };
  /** Missing for staff who do not see money. */
  money?: { collectedPaise: number; duePaise: number; dueCount: number };
}

const NOON = 12;
const EVENING = 17;

/** The Staff assistant: the morning summary, the task list and the end-of-day report, always up to date. */
export class StaffAssistant extends Office {
  async brief(): Promise<DayBrief> {
    const [[setting], person, waiting, visits, tasks, money] = await Promise.all([this.store.agentSettings.list({ where: { agent: 'staff_assistant' }, limit: 1 }), this.store.staff.get(this.staff.staffId), this.waiting(), this.#visits(), this.#otherTasks(), this.#money()]);
    const { hour } = toIst(this.clock.now());
    const all: DayBrief['tasks'] = [
      { name: 'emergencies', count: waiting.emergencies },
      { name: 'clinical', count: waiting.clinical },
      { name: 'front_desk', count: waiting.frontDesk },
      { name: 'approvals', count: waiting.approvals },
      { name: 'to_mark', count: this.allows('visits.finish') ? (visits?.toMark ?? 0) : 0 },
      ...tasks,
    ];
    return { isOn: setting?.enabled ?? true, name: person?.name ?? '', part: hour < NOON ? 'morning' : hour < EVENING ? 'afternoon' : 'evening', tasks: all.filter((task) => task.count > 0), visits, money };
  }

  async #visits(): Promise<DayBrief['visits']> {
    if (!this.allows('appointments.view')) return undefined;
    const now = this.clock.now();
    const [from, until] = [istDayAt(now, 0).toISOString(), istDayAt(now, 1).toISOString()];
    const all = await this.store.appointments.list({ from: { startsAt: from }, until: { startsAt: until }, orderBy: 'startsAt' });
    const today = all.filter((visit) => visit.status !== 'cancelled' && (this.staff.role !== 'doctor' || visit.doctorId === this.staff.doctorId));
    const ahead = today.filter((visit) => visit.status === 'booked' && visit.startsAt > this.now());
    const missed = await this.patientsWith(today.filter((visit) => visit.status === 'no_show').map((visit) => visit.patientId));
    return {
      total: today.length,
      left: ahead.length,
      newPatients: today.filter((visit) => visit.visitType === 'new').length,
      done: today.filter((visit) => visit.status === 'completed').length,
      toMark: today.filter((visit) => visit.status === 'booked' && visit.endsAt <= this.now()).length,
      missed: [...missed.values()].map((patient) => this.summary(patient)),
      nextAt: ahead[0]?.startsAt,
    };
  }

  async #otherTasks(): Promise<DayBrief['tasks']> {
    const count = async (isMine: boolean, work: () => Promise<number>) => (isMine ? work() : 0);
    const [unhappy, notSent, reports, bills] = await Promise.all([
      count(this.allows('feedback.view'), async () => (await this.store.feedback.list({ from: { escalatedAt: EVER } })).filter((entry) => entry.resolvedAt === undefined).length),
      count(this.allows('patients.view') && this.allows('appointments.view'), async () => {
        const plans = await this.store.carePlans.list({ where: { status: 'scheduled' }, until: { dueAt: this.now() } });
        const patients = await this.visiblePatients(plans.map((plan) => plan.patientId));
        return plans.filter((plan) => patients.has(plan.patientId)).length;
      }),
      count(this.allows('reports.upload'), async () => {
        const waiting = await this.store.reports.list({ where: { status: 'processing' } });
        const patients = await this.visiblePatients(waiting.map((report) => report.patientId));
        return waiting.filter((report) => patients.has(report.patientId)).length;
      }),
      count(this.allows('billing.manage'), async () => (await this.store.invoices.list({ where: { status: 'due' }, until: { dueAt: this.now() } })).length),
    ]);
    return [
      { name: 'unhappy', count: unhappy },
      { name: 'not_sent', count: notSent },
      { name: 'reports_to_add', count: reports },
      { name: 'overdue_bills', count: bills },
    ];
  }

  async #money(): Promise<DayBrief['money']> {
    if (!this.allows('billing.manage') && !this.allows('metrics.view')) return undefined;
    const today = istDayAt(this.clock.now(), 0).toISOString();
    const [due, paid] = await Promise.all([this.store.invoices.list({ where: { status: 'due' } }), this.store.invoices.list({ where: { status: 'paid' }, from: { paidAt: today } })]);
    const sum = (list: typeof due) => list.reduce((total, bill) => total + bill.amountPaise, 0);
    return { collectedPaise: sum(paid), duePaise: sum(due), dueCount: due.length };
  }
}
