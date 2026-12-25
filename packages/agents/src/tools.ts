import { freeSlots, HOUR_MS, istDayAt, newId, type AgentId, type Appointment, type Clock, type Doctor, type JobQueue } from '@carecrew/core';
import { ConflictError, type ClinicStore } from '@carecrew/store';
import { z } from 'zod';

export interface ToolContext {
  clinicId: string;
  patientId: string;
  store: ClinicStore;
  clock: Clock;
  queue: JobQueue;
}

interface Tool<Input extends z.ZodType, Output extends z.ZodType> {
  input: Input;
  output: Output;
  run(input: z.output<Input>, context: ToolContext): Promise<z.input<Output>>;
}
const tool = <Input extends z.ZodType, Output extends z.ZodType>(definition: Tool<Input, Output>) => definition;

const iso = z.iso.datetime();
const booking = z.object({ appointmentId: z.string(), startsAt: iso, token: z.number() });

async function doctorById(store: ClinicStore, doctorId: string): Promise<Doctor> {
  const doctor = await store.doctors.get(doctorId);
  if (!doctor?.active) throw new Error('This doctor is not available');
  return doctor;
}

const reminderKeys = (appointmentId: string) => [`reminder_day:${appointmentId}`, `reminder_soon:${appointmentId}`] as const;

async function cancelReminders(appointmentId: string, { queue, clinicId }: ToolContext): Promise<void> {
  for (const key of reminderKeys(appointmentId)) await queue.cancel(clinicId, key);
}

async function ownAppointment(appointmentId: string, { store, patientId }: ToolContext): Promise<Appointment> {
  const appointment = await store.appointments.get(appointmentId);
  if (appointment?.patientId !== patientId) throw new Error('This appointment belongs to another patient');
  return appointment;
}

export const tools = {
  findSlots: tool({
    input: z.object({ doctorId: z.string(), from: iso, until: iso, limit: z.number().int().min(1).max(10) }),
    output: z.array(iso),
    async run({ doctorId, from, until, limit }, { store, clock }) {
      const doctor = await doctorById(store, doctorId);
      const booked = await store.appointments.list({ where: { doctorId, status: 'booked' } });
      return freeSlots(doctor, booked, new Date(from), new Date(until), clock.now())
        .slice(0, limit)
        .map((slot) => slot.startsAt.toISOString());
    },
  }),

  /** Books a time, or reports `taken` if someone else booked it first. */
  bookAppointment: tool({
    input: z.object({ doctorId: z.string(), startsAt: iso }),
    output: z.union([booking, z.object({ taken: z.literal(true) })]),
    async run({ doctorId, startsAt }, { clinicId, patientId, store, clock, queue }) {
      const doctor = await doctorById(store, doctorId);
      const start = new Date(startsAt);
      const doctorVisits = await store.appointments.list({ where: { doctorId } });
      const free = freeSlots(doctor, doctorVisits, start, new Date(start.getTime() + 1), clock.now());
      if (!free[0]) return { taken: true as const };
      const day = [istDayAt(start, 0).toISOString(), istDayAt(start, 1).toISOString()] as const;
      const tokens = doctorVisits.filter((visit) => visit.startsAt >= day[0] && visit.startsAt < day[1]).map((visit) => visit.token);
      const earlier = await store.appointments.list({ where: { patientId, status: 'completed' }, limit: 1 });
      const now = clock.now().toISOString();
      const appointment: Appointment = {
        id: newId(),
        clinicId,
        createdAt: now,
        updatedAt: now,
        patientId,
        doctorId,
        startsAt,
        endsAt: free[0].endsAt.toISOString(),
        token: Math.max(0, ...tokens) + 1,
        status: 'booked',
        visitType: earlier.length > 0 ? 'follow_up' : 'new',
      };
      try {
        await store.appointments.insert(appointment);
      } catch (error) {
        if (error instanceof ConflictError) return { taken: true as const };
        throw error;
      }
      const [dayKey, soonKey] = reminderKeys(appointment.id);
      const reminders = [
        { key: dayKey, runAt: istDayAt(start, -1, 18) },
        { key: soonKey, runAt: new Date(start.getTime() - 2 * HOUR_MS) },
      ].filter((reminder) => reminder.runAt > clock.now());
      for (const { key, runAt } of reminders) {
        await queue.add({ clinicId, type: 'appointment_reminder', payload: { appointmentId: appointment.id }, runAt, key });
      }
      return { appointmentId: appointment.id, startsAt, token: appointment.token };
    },
  }),

  nextAppointment: tool({
    input: z.object({}),
    output: z.object({ appointmentId: z.string(), doctorId: z.string(), startsAt: iso }).optional(),
    async run(_input, { store, patientId, clock }) {
      const now = clock.now().toISOString();
      const visits = await store.appointments.list({ where: { patientId, status: 'booked' }, orderBy: 'startsAt' });
      const next = visits.find((visit) => visit.startsAt > now);
      return next && { appointmentId: next.id, doctorId: next.doctorId, startsAt: next.startsAt };
    },
  }),

  cancelAppointment: tool({
    input: z.object({ appointmentId: z.string() }),
    output: z.object({ doctorId: z.string(), startsAt: iso }),
    async run({ appointmentId }, context) {
      const appointment = await ownAppointment(appointmentId, context);
      await context.store.appointments.update(appointmentId, { status: 'cancelled', updatedAt: context.clock.now().toISOString() });
      await cancelReminders(appointmentId, context);
      return { doctorId: appointment.doctorId, startsAt: appointment.startsAt };
    },
  }),

  /** Clinic facts for the front desk. Nothing here is about a patient. */
  lookupClinic: tool({
    input: z.object({}),
    output: z.object({ name: z.string(), address: z.string(), hours: z.array(z.object({ weekday: z.number(), open: z.string(), close: z.string() })) }),
    async run(_input, { store }) {
      const [clinic] = await store.clinics.list({ limit: 1 });
      if (!clinic) throw new Error('This clinic is not set up');
      return clinic;
    },
  }),
} as const;

export type ToolName = keyof typeof tools;
export type ToolInput<Name extends ToolName> = z.input<(typeof tools)[Name]['input']>;
export type ToolOutput<Name extends ToolName> = z.output<(typeof tools)[Name]['output']>;

/** Tools each agent may use. Anything not listed is refused. */
export const ALLOWED_TOOLS: Readonly<Partial<Record<AgentId, readonly ToolName[]>>> = {
  front_desk: ['lookupClinic'],
  scheduler: ['findSlots', 'bookAppointment', 'nextAppointment', 'cancelAppointment'],
};

export class ToolRunner {
  readonly calls: { name: string; ok: boolean }[] = [];
  readonly #agent: AgentId;
  readonly #context: ToolContext;

  constructor(agent: AgentId, context: ToolContext) {
    this.#agent = agent;
    this.#context = context;
  }

  async use<Name extends ToolName>(name: Name, input: ToolInput<Name>): Promise<ToolOutput<Name>> {
    const call = { name, ok: false };
    this.calls.push(call);
    if (!ALLOWED_TOOLS[this.#agent]?.includes(name)) throw new Error(`The ${this.#agent} agent may not use ${name}`);
    const definition = tools[name] as unknown as Tool<z.ZodType, z.ZodType>;
    const output = definition.output.parse(await definition.run(definition.input.parse(input), this.#context));
    call.ok = true;
    return output as ToolOutput<Name>;
  }
}
