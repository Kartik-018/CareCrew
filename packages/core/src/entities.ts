import { clinicEmergencyNumbersSchema } from '@carecrew/config';
import { z } from 'zod';

export const ROLES = ['receptionist', 'nurse', 'doctor', 'billing', 'manager', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const AGENT_IDS = [
  'safety',
  'front_desk',
  'scheduler',
  'pre_visit',
  'reports',
  'follow_up',
  'billing',
  'feedback',
  'supervisor',
  'staff_assistant',
] as const;
export type AgentId = (typeof AGENT_IDS)[number];
/** No setting can switch these off or limit them. */
export const ALWAYS_ON: readonly AgentId[] = ['safety', 'supervisor'];

const id = z.string().min(1);
/** UTC in ISO format, so text order is also time order. */
const at = z.iso.datetime();
const day = z.iso.date();
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30');
const weekday = z.number().int().min(0).max(6);
const phone = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use the full number with country code');
const paise = z.number().int().nonnegative();
const language = z.enum(['en', 'hi', 'hinglish']);
const agentId = z.enum(AGENT_IDS);

/** Every record belongs to one clinic. */
const record = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object({ id, clinicId: id, createdAt: at, updatedAt: at, ...shape });

const timeRange = z
  .object({ start: clockTime, end: clockTime })
  .refine((range) => range.start < range.end, 'The end must be after the start');

/** The same text in each language a patient can use. Agreeing to a text you cannot read is not consent. */
const localText = z.object({ en: z.string().min(1), hi: z.string().min(1), hinglish: z.string().min(1) });

/** A year, from rule 8(3) of the Digital Personal Data Protection Rules, 2025. */
export const MIN_RETENTION_DAYS = 365;

/** What WhatsApp charges per delivered message, in paise. Used only for estimates. */
export const messageRatesSchema = z.object({
  template: z.number().nonnegative(),
  marketing: z.number().nonnegative(),
  reply: z.number().nonnegative(),
  freeReplies: z.number().int().nonnegative(),
});
export type MessageRates = z.infer<typeof messageRatesSchema>;
/** Reported rates for India from October 2026, before tax. Clinics can change them in Settings. */
export const DEFAULT_RATES: MessageRates = { template: 11.5, marketing: 86.31, reply: 11.5, freeReplies: 1_000 };

export const clinicSchema = record({
  name: z.string().min(1),
  kind: z.enum(['clinic', 'lab']),
  city: z.string(),
  address: z.string(),
  phone,
  emergencyNumbers: clinicEmergencyNumbersSchema,
  hours: z.array(z.object({ weekday, open: clockTime, close: clockTime })),
  consentTexts: z.object({ care: localText, marketing: localText, guardian: localText }),
  /** The data protection rules need at least a year. */
  retentionDays: z.number().int().min(MIN_RETENTION_DAYS),
  rates: messageRatesSchema.optional(),
  reviewLink: z.url().optional(),
});

export const agentSettingSchema = record({
  agent: agentId,
  enabled: z.boolean(),
  autonomy: z.enum(['draft_only', 'auto_safe', 'full_auto']),
  tone: z.enum(['warm', 'formal']),
  /** When it answers patients, in India time. Without hours it answers all day. */
  hours: timeRange.optional(),
  /** Languages it answers in. Without a list it uses all of them. */
  languages: z.array(language).min(1).optional(),
}).refine((setting) => !ALWAYS_ON.includes(setting.agent) || (setting.enabled && !setting.hours && !setting.languages), {
  message: 'The Safety and Supervisor agents are always on',
  path: ['enabled'],
});

export const staffSchema = record({
  name: z.string().min(1),
  email: z.email(),
  role: z.enum(ROLES),
  doctorId: id.optional(),
  onDuty: z.boolean(),
  active: z.boolean(),
});

export const doctorSchema = record({
  name: z.string().min(1),
  speciality: z.string().min(1),
  consultMinutes: z.number().int().min(5).max(120),
  feePaise: paise,
  sessions: z.array(z.object({ weekday, hours: timeRange, breaks: z.array(timeRange) })),
  leaveDays: z.array(day),
  active: z.boolean(),
});

export const patientSchema = record({
  name: z.string().min(1),
  /** Missing when someone hides their number on WhatsApp and has not shared it yet. */
  phone: phone.optional(),
  /** Who this is on WhatsApp, such as "IN.1349120865530274". Reaches people who hide their number. */
  whatsappId: z.string().min(1).optional(),
  dateOfBirth: day.optional(),
  language,
  guardian: z.object({ name: z.string().min(1), phone: phone.optional() }).optional(),
  insurer: z.string().optional(),
  /** When the person on this number last proved who they are with an SMS code and date of birth. */
  phoneVerifiedAt: at.optional(),
  optedOutAt: at.optional(),
  /** The patient asked for erasure, but the law requires the record to be kept until this day. Nothing is sent meanwhile. */
  hold: z.object({ until: day, reason: z.string().min(1) }).optional(),
  /** Set when everything personal was removed. Only bills and proof of consent stay, without a name. */
  erasedAt: at.optional(),
}).refine((patient) => patient.phone !== undefined || patient.whatsappId !== undefined, { message: 'A patient needs a phone number', path: ['phone'] });

export const consentSchema = record({
  patientId: id,
  purpose: z.enum(['care', 'marketing', 'guardian']),
  granted: z.boolean(),
  channel: z.enum(['whatsapp', 'front_desk', 'form']),
  /** Exactly what the person agreed to or withdrew from. */
  text: z.string().min(1),
  recordedAt: at,
});

/** A question an agent has asked and is waiting for. The kind decides which agent gets the answer. */
export const pendingSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('slot_choice'),
    doctorId: id,
    slots: z.array(at).min(1),
    /** Set when the new time replaces an existing appointment. */
    replacesAppointmentId: id.optional(),
    /** The time the patient first asked for. Used if they join the waitlist. */
    asked: z.object({ from: at, until: at }).optional(),
    expiresAt: at,
  }),
  /** "Which doctor would you like to see?" The list is empty after "Would you like to book one?" */
  z.object({ kind: z.literal('which_doctor'), doctorIds: z.array(id), asked: z.object({ from: at, until: at, exact: z.boolean() }).optional(), expiresAt: at }),
  z.object({ kind: z.literal('waitlist_offer'), waitlistId: id, doctorId: id, slot: at, expiresAt: at }),
  z.object({
    kind: z.literal('identity'),
    step: z.enum(['code', 'birth_date']),
    codeHash: z.string(),
    /** What to share once the person is confirmed. */
    goal: z.enum(['report', 'care_plan']),
    targetId: id,
    expiresAt: at,
  }),
  z.object({ kind: z.literal('child_details'), doctorId: id.optional(), expiresAt: at }),
  z.object({ kind: z.literal('guardian_code'), codeHash: z.string(), doctorId: id.optional(), expiresAt: at }),
  z.object({ kind: z.literal('rating'), appointmentId: id, expiresAt: at }),
  z.object({ kind: z.literal('feedback_comment'), feedbackId: id, expiresAt: at }),
]);

/** An approved WhatsApp template with the values that fill it. */
const templateUse = z.object({ name: z.string(), values: z.array(z.string()) });

export const conversationSchema = record({
  patientId: id,
  status: z.enum(['new', 'open', 'booked', 'needs_staff', 'emergency']),
  /** While set, no agent except Safety may act on this conversation. */
  agentsPausedAt: at.optional(),
  lastInboundAt: at.optional(),
  identityVerifiedUntil: at.optional(),
  /** Wrong codes or dates of birth since the last success. */
  identityFailures: z.number().int().nonnegative().optional(),
  /** Until then, only staff can help this person prove who they are. */
  identityLockedUntil: at.optional(),
  pending: pendingSchema.optional(),
});

/** What a patient can send besides text. */
export const MEDIA_KINDS = ['audio', 'image', 'video', 'document', 'location', 'contact', 'other'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const messageSchema = record({
  conversationId: id,
  patientId: id,
  direction: z.enum(['inbound', 'outbound']),
  author: z.union([z.object({ kind: z.literal('patient') }), z.object({ kind: z.literal('staff'), staffId: id }), z.object({ kind: z.literal('agent'), agent: agentId })]),
  /** Empty when a file came without any words. */
  text: z.string(),
  media: z.enum(MEDIA_KINDS).optional(),
  templateId: id.optional(),
  /** A message from a patient is "queued" until it has been answered or given to a person. */
  status: z.enum(['received', 'queued', 'sent', 'delivered', 'read', 'failed']),
  sentAt: at,
  /** The channel's own id. Used to ignore repeated deliveries. */
  externalId: z.string().optional(),
  /** A medical question or answer. Hidden from staff who may not see clinical information. */
  clinical: z.boolean().optional(),
});

export const appointmentSchema = record({
  patientId: id,
  doctorId: id,
  startsAt: at,
  endsAt: at,
  token: z.number().int().positive(),
  status: z.enum(['booked', 'completed', 'no_show', 'cancelled']),
  visitType: z.enum(['new', 'follow_up']),
}).refine((appointment) => appointment.startsAt < appointment.endsAt, 'The end must be after the start');

export const waitlistSchema = record({
  patientId: id,
  doctorId: id,
  from: at,
  until: at,
  status: z.enum(['waiting', 'offered', 'booked', 'expired']),
  offeredSlotAt: at.optional(),
});

const violation = z.object({ policy: z.string(), reason: z.string() });

export const approvalSchema = record({
  conversationId: id,
  patientId: id,
  agent: agentId,
  draft: z.string().min(1),
  purpose: z.enum(['care', 'marketing']),
  reason: z.string(),
  violations: z.array(violation),
  /** Used if the draft is approved more than 24 hours after the patient wrote. */
  template: templateUse.optional(),
  /** The question this draft asks. It starts waiting for an answer once the draft is sent. */
  asks: pendingSchema.optional(),
  status: z.enum(['pending', 'approved', 'edited', 'rejected']),
  decidedBy: id.optional(),
  note: z.string().optional(),
});

/** Something a person must deal with. Clinical items are visible to doctors and nurses only. */
export const handoffSchema = record({
  conversationId: id,
  patientId: id,
  /** Missing when an agent could not send something of its own, such as a reminder. */
  messageId: id.optional(),
  queue: z.enum(['clinical', 'front_desk']),
  /** Why an agent's reply was held back. */
  blockedReason: z.string().optional(),
  topics: z.array(z.string()),
  unexplainedWords: z.array(z.string()),
  status: z.enum(['open', 'answered', 'closed']),
  handledBy: id.optional(),
});

export const emergencyAlertSchema = record({
  conversationId: id,
  patientId: id,
  messageId: id,
  level: z.enum(['emergency', 'gentle']),
  categories: z.array(z.string()).min(1),
  /** The rules raise most alerts. The AI second opinion can add one that they missed. */
  raisedBy: z.enum(['rules', 'ai']).optional(),
  status: z.enum(['active', 'acknowledged', 'closed']),
  acknowledgedBy: id.optional(),
  acknowledgedAt: at.optional(),
  closedBy: id.optional(),
  closingNote: z.string().min(1).optional(),
}).refine((alert) => alert.status !== 'closed' || (alert.closedBy !== undefined && alert.closingNote !== undefined), {
  message: 'Closing an alert needs a name and a note',
  path: ['closingNote'],
});

export const reportSchema = record({
  patientId: id,
  title: z.string().min(1),
  status: z.enum(['processing', 'ready', 'shared', 'viewed']),
  fileKey: z.string().optional(),
  sharedAt: at.optional(),
  viewedAt: at.optional(),
});

/** A file kept with a patient. Agents store these and never read them. */
export const documentSchema = record({
  patientId: id,
  title: z.string().min(1),
  kind: z.enum(['previous_report', 'insurance', 'other']),
  fileKey: z.string(),
  contentType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
  addedBy: z.enum(['patient', 'staff']),
});

/** A private web link sent to a patient. Only a fingerprint of the secret part is kept. */
export const linkSchema = record({
  patientId: id,
  purpose: z.enum(['report', 'registration', 'payment']),
  targetId: id.optional(),
  tokenHash: z.string(),
  expiresAt: at,
  usedAt: at.optional(),
});

/** Text entered by a doctor. Agents repeat it word for word and never change it. */
export const carePlanSchema = record({
  patientId: id,
  doctorId: id,
  kind: z.enum(['follow_up', 'vaccination', 'care_reminder']),
  /** One line, because WhatsApp templates do not allow line breaks and the text may not be changed. */
  text: z.string().min(1).max(500).regex(/^[^\r\n]*$/, 'Write the text on one line'),
  dueAt: at,
  lastSentAt: at.optional(),
  repeatDays: z.number().int().positive().optional(),
  status: z.enum(['scheduled', 'sent', 'done', 'stopped']),
});

export const invoiceSchema = record({
  patientId: id,
  description: z.string().min(1),
  amountPaise: paise,
  status: z.enum(['due', 'paid', 'cancelled']),
  dueAt: at,
  paidAt: at.optional(),
  remindersSent: z.number().int().nonnegative().optional(),
  claimStatus: z.enum(['none', 'submitted', 'approved', 'rejected']),
});

export const feedbackSchema = record({
  patientId: id,
  appointmentId: id,
  rating: z.number().int().min(1).max(5),
  comment: z.string().optional(),
  escalatedAt: at.optional(),
  reviewRequestedAt: at.optional(),
  /** Set when a manager has dealt with a poor rating. */
  resolvedAt: at.optional(),
  resolvedBy: id.optional(),
  resolutionNote: z.string().optional(),
});

export const templateSchema = record({
  name: z.string().regex(/^[a-z0-9_]+$/),
  language,
  category: z.enum(['utility', 'marketing']),
  /** The wording in use. */
  body: z.string().min(1),
  approval: z.enum(['draft', 'pending', 'approved', 'rejected']),
  /** What this wording is called at WhatsApp, such as "appointment_reminder_v2". */
  whatsappName: z.string().min(1).optional(),
  /** New wording that WhatsApp has not approved yet. The old wording stays in use until then. */
  proposed: z.object({ body: z.string().min(1), status: z.enum(['pending', 'rejected']), submittedAt: at, whatsappName: z.string().min(1).optional() }).optional(),
});

export const knowledgeSchema = record({
  kind: z.enum(['service', 'package', 'insurance', 'preparation', 'faq', 'policy']),
  title: z.string().min(1),
  /** Written by the clinic and repeated as it is. */
  body: z.string().min(1),
  pricePaise: paise.optional(),
});

/** Something a patient asked for under the data protection law. */
export const privacyRequestSchema = record({
  patientId: id,
  kind: z.enum(['export', 'erase', 'correct']),
  /** What the patient said, in the words of the person who took the request. */
  note: z.string().max(1000).optional(),
  status: z.enum(['open', 'done', 'on_hold', 'refused']),
  outcome: z.string().max(1000).optional(),
  handledBy: id.optional(),
  closedAt: at.optional(),
});

/** One agent decision. Text fields are masked before they are stored. */
export const agentRunSchema = record({
  conversationId: id.optional(),
  agent: agentId,
  trigger: z.string(),
  input: z.string(),
  tools: z.array(z.object({ name: z.string(), ok: z.boolean() })),
  output: z.string().optional(),
  violations: z.array(violation),
  decision: z.string(),
  costPaise: z.number().nonnegative(),
});

export const auditEntrySchema = record({
  actor: z.union([z.object({ kind: z.literal('staff'), staffId: id }), z.object({ kind: z.literal('agent'), agent: agentId }), z.object({ kind: z.literal('system') })]),
  action: z.enum(['view', 'create', 'update', 'delete', 'export', 'message', 'sign_in', 'denied']),
  entity: z.string(),
  entityId: id.optional(),
  patientId: id.optional(),
  detail: z.string().optional(),
});

export const jobSchema = record({
  type: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  runAt: at,
  attempts: z.number().int().nonnegative(),
  status: z.enum(['waiting', 'running', 'done', 'cancelled', 'dead']),
  /** A running job whose lock has expired is picked up again, for example after a crash. */
  lockedUntil: at.optional(),
  /** Only one waiting job can exist per key. */
  key: z.string().optional(),
  lastError: z.string().optional(),
});

export const entitySchemas = {
  clinics: clinicSchema,
  agentSettings: agentSettingSchema,
  staff: staffSchema,
  doctors: doctorSchema,
  patients: patientSchema,
  consents: consentSchema,
  conversations: conversationSchema,
  messages: messageSchema,
  appointments: appointmentSchema,
  waitlist: waitlistSchema,
  approvals: approvalSchema,
  handoffs: handoffSchema,
  emergencyAlerts: emergencyAlertSchema,
  reports: reportSchema,
  documents: documentSchema,
  links: linkSchema,
  carePlans: carePlanSchema,
  invoices: invoiceSchema,
  feedback: feedbackSchema,
  templates: templateSchema,
  knowledge: knowledgeSchema,
  privacyRequests: privacyRequestSchema,
  agentRuns: agentRunSchema,
  auditLog: auditEntrySchema,
  jobs: jobSchema,
} as const;
export type EntityName = keyof typeof entitySchemas;
export type Entities = { [Name in EntityName]: z.infer<(typeof entitySchemas)[Name]> };

/** The fields every new record needs. */
export type ClinicRecordStamp = Pick<Entities['patients'], 'id' | 'clinicId' | 'createdAt' | 'updatedAt'>;
export type Clinic = Entities['clinics'];
export type Doctor = Entities['doctors'];
export type Patient = Entities['patients'];
export type Consent = Entities['consents'];
export type Conversation = Entities['conversations'];
export type Message = Entities['messages'];
export type Appointment = Entities['appointments'];
export type Job = Entities['jobs'];
export type Approval = Entities['approvals'];
export type Handoff = Entities['handoffs'];
export type EmergencyAlert = Entities['emergencyAlerts'];
export type AgentRun = Entities['agentRuns'];
export type Staff = Entities['staff'];
export type Report = Entities['reports'];
export type CarePlan = Entities['carePlans'];
export type Invoice = Entities['invoices'];
export type Feedback = Entities['feedback'];
export type SecureLink = Entities['links'];
export type Pending = z.infer<typeof pendingSchema>;
export type TemplateUse = z.infer<typeof templateUse>;
export type Language = Patient['language'];

let lastTime = 0;
let sequence = 0;

/**
 * A UUID (version 7) that sorts in the order it was created, even within one millisecond.
 * Stores use the id to order records that have the same time, so a reply never shows above its question.
 */
export function newId(): string {
  const now = Date.now();
  if (now > lastTime) [lastTime, sequence] = [now, 0];
  else if (++sequence > 0xfff) [lastTime, sequence] = [lastTime + 1, 0];
  const time = lastTime.toString(16).padStart(12, '0');
  const random = crypto.randomUUID();
  return `${time.slice(0, 8)}-${time.slice(8)}-7${sequence.toString(16).padStart(3, '0')}-${random.slice(19)}`;
}
