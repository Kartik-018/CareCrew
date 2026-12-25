import { sql } from 'drizzle-orm';
import { bigint, boolean, customType, doublePrecision, index, integer, jsonb, pgPolicy, pgRole, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import type { Entities, EntityName } from '@carecrew/core';

/**
 * The PostgreSQL tables. After a change, run `pnpm db:generate` to write the next migration, and give
 * `carecrew_app` access to any new table in it.
 */

/** Clinic data is only read and changed as this role, which sees one clinic at a time. Made by the first migration. */
export const appRole = pgRole('carecrew_app').existing();

/** Text that sorts in the same order as JavaScript does, whatever the language of the database. */
const word = customType<{ data: string }>({ dataType: () => 'text COLLATE "C"' });
/** Encrypted JSON. The database refuses anything else here, so a mistake cannot store patient details in plain text. */
export const SEALED_TYPE = 'sealed';
const sealed = customType<{ data: string }>({ dataType: () => SEALED_TYPE });
const bytes = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => 'bytea' });
/** A moment. Read and written as the same UTC text that the rest of the code uses. */
const at = customType<{ data: string; driverData: string }>({ dataType: () => 'timestamp (3) with time zone', fromDriver: (value) => new Date(value).toISOString() });
const paise = () => bigint({ mode: 'number' });

const record = () => ({ id: word().primaryKey(), clinicId: word().notNull(), createdAt: at().notNull(), updatedAt: at().notNull() });

const mine = sql`clinic_id = current_setting('app.clinic_id', true)`;
const oneClinic = () => pgPolicy('one_clinic', { for: 'all', to: appRole, using: mine, withCheck: mine });

export const clinics = pgTable(
  'clinics',
  {
    ...record(),
    name: word().notNull(),
    kind: word().notNull(),
    city: text().notNull(),
    address: text().notNull(),
    phone: text().notNull(),
    emergencyNumbers: jsonb().notNull(),
    hours: jsonb().notNull(),
    consentTexts: jsonb().notNull(),
    retentionDays: integer().notNull(),
    rates: jsonb(),
    reviewLink: text(),
  },
  (t) => [index().on(t.clinicId), oneClinic()],
);

export const agentSettings = pgTable(
  'agent_settings',
  { ...record(), agent: word().notNull(), enabled: boolean().notNull(), autonomy: word().notNull(), tone: word().notNull(), hours: jsonb(), languages: jsonb() },
  (t) => [uniqueIndex('agent_settings_agent').on(t.clinicId, t.agent), oneClinic()],
);

export const staff = pgTable(
  'staff',
  { ...record(), name: sealed().notNull(), email: sealed().notNull(), emailLookup: text().notNull(), role: word().notNull(), doctorId: word(), onDuty: boolean().notNull(), active: boolean().notNull() },
  (t) => [uniqueIndex('staff_email').on(t.clinicId, t.emailLookup), oneClinic()],
);

export const doctors = pgTable(
  'doctors',
  {
    ...record(),
    name: word().notNull(),
    speciality: word().notNull(),
    consultMinutes: integer().notNull(),
    feePaise: paise().notNull(),
    sessions: jsonb().notNull(),
    leaveDays: jsonb().notNull(),
    active: boolean().notNull(),
  },
  (t) => [index().on(t.clinicId), oneClinic()],
);

export const patients = pgTable(
  'patients',
  {
    ...record(),
    name: sealed().notNull(),
    phone: sealed(),
    phoneLookup: text(),
    whatsappId: sealed(),
    whatsappIdLookup: text(),
    dateOfBirth: sealed(),
    language: word().notNull(),
    guardian: sealed(),
    insurer: sealed(),
    phoneVerifiedAt: at(),
    optedOutAt: at(),
    hold: sealed(),
    erasedAt: at(),
  },
  // Not unique: a parent and a child can share one phone.
  (t) => [index().on(t.clinicId, t.phoneLookup), index().on(t.clinicId, t.whatsappIdLookup), index().on(t.clinicId, t.createdAt), oneClinic()],
);

export const consents = pgTable(
  'consents',
  { ...record(), patientId: word().notNull(), purpose: word().notNull(), granted: boolean().notNull(), channel: word().notNull(), text: sealed().notNull(), recordedAt: at().notNull() },
  (t) => [index().on(t.clinicId, t.patientId, t.recordedAt), oneClinic()],
);

export const conversations = pgTable(
  'conversations',
  {
    ...record(),
    patientId: word().notNull(),
    status: word().notNull(),
    agentsPausedAt: at(),
    lastInboundAt: at(),
    identityVerifiedUntil: at(),
    identityFailures: integer(),
    identityLockedUntil: at(),
    pending: sealed(),
  },
  (t) => [index().on(t.clinicId, t.patientId), index().on(t.clinicId, t.status, t.updatedAt), oneClinic()],
);

export const messages = pgTable(
  'messages',
  {
    ...record(),
    conversationId: word().notNull(),
    patientId: word().notNull(),
    direction: word().notNull(),
    author: jsonb().notNull(),
    text: sealed().notNull(),
    media: word(),
    templateId: word(),
    status: word().notNull(),
    sentAt: at().notNull(),
    /** A WhatsApp message id contains the phone number, so it is encrypted too. */
    externalId: sealed(),
    externalIdLookup: text(),
    clinical: boolean(),
  },
  (t) => [
    index().on(t.clinicId, t.conversationId, t.sentAt),
    index().on(t.clinicId, t.patientId, t.sentAt),
    index().on(t.clinicId, t.sentAt),
    uniqueIndex('messages_external_id').on(t.clinicId, t.externalIdLookup),
    oneClinic(),
  ],
);

export const appointments = pgTable(
  'appointments',
  {
    ...record(),
    patientId: word().notNull(),
    doctorId: word().notNull(),
    startsAt: at().notNull(),
    endsAt: at().notNull(),
    token: integer().notNull(),
    status: word().notNull(),
    visitType: word().notNull(),
  },
  (t) => [
    index().on(t.clinicId, t.doctorId, t.startsAt),
    index().on(t.clinicId, t.patientId, t.startsAt),
    index().on(t.clinicId, t.status, t.startsAt),
    uniqueIndex('appointments_one_per_slot').on(t.clinicId, t.doctorId, t.startsAt).where(sql`status = 'booked'`),
    oneClinic(),
  ],
);

export const waitlist = pgTable(
  'waitlist',
  { ...record(), patientId: word().notNull(), doctorId: word().notNull(), from: at().notNull(), until: at().notNull(), status: word().notNull(), offeredSlotAt: at() },
  (t) => [index().on(t.clinicId, t.doctorId, t.status), index().on(t.clinicId, t.patientId), oneClinic()],
);

export const approvals = pgTable(
  'approvals',
  {
    ...record(),
    conversationId: word().notNull(),
    patientId: word().notNull(),
    agent: word().notNull(),
    draft: sealed().notNull(),
    purpose: word().notNull(),
    reason: sealed().notNull(),
    violations: sealed().notNull(),
    template: sealed(),
    asks: sealed(),
    status: word().notNull(),
    decidedBy: word(),
    note: sealed(),
  },
  (t) => [index().on(t.clinicId, t.status), index().on(t.clinicId, t.conversationId), index().on(t.clinicId, t.patientId), oneClinic()],
);

export const handoffs = pgTable(
  'handoffs',
  {
    ...record(),
    conversationId: word().notNull(),
    patientId: word().notNull(),
    messageId: word(),
    queue: word().notNull(),
    blockedReason: sealed(),
    topics: sealed().notNull(),
    unexplainedWords: sealed().notNull(),
    status: word().notNull(),
    handledBy: word(),
  },
  (t) => [index().on(t.clinicId, t.status, t.queue), index().on(t.clinicId, t.conversationId), index().on(t.clinicId, t.patientId), oneClinic()],
);

export const emergencyAlerts = pgTable(
  'emergency_alerts',
  {
    ...record(),
    conversationId: word().notNull(),
    patientId: word().notNull(),
    messageId: word().notNull(),
    level: word().notNull(),
    categories: sealed().notNull(),
    raisedBy: word(),
    status: word().notNull(),
    acknowledgedBy: word(),
    acknowledgedAt: at(),
    closedBy: word(),
    closingNote: sealed(),
  },
  (t) => [index().on(t.clinicId, t.status), index().on(t.clinicId, t.conversationId), index().on(t.clinicId, t.patientId), oneClinic()],
);

export const reports = pgTable(
  'reports',
  { ...record(), patientId: word().notNull(), title: sealed().notNull(), status: word().notNull(), fileKey: word(), sharedAt: at(), viewedAt: at() },
  (t) => [index().on(t.clinicId, t.patientId), index().on(t.clinicId, t.status), oneClinic()],
);

export const documents = pgTable(
  'documents',
  { ...record(), patientId: word().notNull(), title: sealed().notNull(), kind: word().notNull(), fileKey: word().notNull(), contentType: word().notNull(), addedBy: word().notNull() },
  (t) => [index().on(t.clinicId, t.patientId), oneClinic()],
);

export const links = pgTable(
  'links',
  { ...record(), patientId: word().notNull(), purpose: word().notNull(), targetId: word(), tokenHash: word().notNull(), expiresAt: at().notNull(), usedAt: at() },
  (t) => [uniqueIndex('links_token').on(t.clinicId, t.tokenHash), index().on(t.clinicId, t.patientId), oneClinic()],
);

export const carePlans = pgTable(
  'care_plans',
  {
    ...record(),
    patientId: word().notNull(),
    doctorId: word().notNull(),
    kind: word().notNull(),
    text: sealed().notNull(),
    dueAt: at().notNull(),
    lastSentAt: at(),
    repeatDays: integer(),
    status: word().notNull(),
  },
  (t) => [index().on(t.clinicId, t.patientId), index().on(t.clinicId, t.status, t.dueAt), oneClinic()],
);

export const invoices = pgTable(
  'invoices',
  {
    ...record(),
    patientId: word().notNull(),
    description: sealed().notNull(),
    amountPaise: paise().notNull(),
    status: word().notNull(),
    dueAt: at().notNull(),
    paidAt: at(),
    remindersSent: integer(),
    claimStatus: word().notNull(),
  },
  (t) => [index().on(t.clinicId, t.patientId), index().on(t.clinicId, t.status, t.dueAt), oneClinic()],
);

export const feedback = pgTable(
  'feedback',
  {
    ...record(),
    patientId: word().notNull(),
    appointmentId: word().notNull(),
    rating: integer().notNull(),
    comment: sealed(),
    escalatedAt: at(),
    reviewRequestedAt: at(),
    resolvedAt: at(),
    resolvedBy: word(),
    resolutionNote: sealed(),
  },
  (t) => [index().on(t.clinicId, t.patientId), index().on(t.clinicId, t.appointmentId), oneClinic()],
);

export const templates = pgTable(
  'templates',
  { ...record(), name: word().notNull(), language: word().notNull(), category: word().notNull(), body: text().notNull(), approval: word().notNull(), whatsappName: word(), proposed: jsonb() },
  (t) => [index().on(t.clinicId, t.name, t.language), oneClinic()],
);

export const knowledge = pgTable(
  'knowledge',
  { ...record(), kind: word().notNull(), title: word().notNull(), body: text().notNull(), pricePaise: paise() },
  (t) => [index().on(t.clinicId, t.kind, t.title), oneClinic()],
);

export const privacyRequests = pgTable(
  'privacy_requests',
  { ...record(), patientId: word().notNull(), kind: word().notNull(), note: sealed(), status: word().notNull(), outcome: sealed(), handledBy: word(), closedAt: at() },
  (t) => [index().on(t.clinicId, t.patientId), index().on(t.clinicId, t.status), oneClinic()],
);

export const agentRuns = pgTable(
  'agent_runs',
  {
    ...record(),
    conversationId: word(),
    agent: word().notNull(),
    trigger: text().notNull(),
    input: sealed().notNull(),
    tools: jsonb().notNull(),
    output: sealed(),
    violations: sealed().notNull(),
    decision: text().notNull(),
    costPaise: doublePrecision().notNull(),
  },
  (t) => [index().on(t.clinicId, t.createdAt), index().on(t.clinicId, t.conversationId), index().on(t.clinicId, t.agent, t.createdAt), oneClinic()],
);

export const auditLog = pgTable(
  'audit_log',
  { ...record(), actor: jsonb().notNull(), action: word().notNull(), entity: word().notNull(), entityId: word(), patientId: word(), detail: sealed() },
  (t) => [index().on(t.clinicId, t.createdAt), index().on(t.clinicId, t.action, t.createdAt), oneClinic()],
);

export const jobs = pgTable(
  'jobs',
  {
    ...record(),
    type: word().notNull(),
    payload: sealed().notNull(),
    runAt: at().notNull(),
    attempts: integer().notNull(),
    status: word().notNull(),
    lockedUntil: at(),
    key: word(),
    lastError: sealed(),
  },
  (t) => [index().on(t.status, t.runAt), index().on(t.clinicId, t.status, t.runAt), uniqueIndex('jobs_one_waiting_per_key').on(t.clinicId, t.key).where(sql`status = 'waiting'`), oneClinic()],
);

/** Encrypted reports and other files. */
export const files = pgTable('files', { clinicId: word().notNull(), key: word().notNull(), content: bytes().notNull(), createdAt: at().notNull().default(sql`now()`) }, (t) => [
  primaryKey({ columns: [t.clinicId, t.key] }),
  oneClinic(),
]);

/** Who is working on something that must not happen twice at the same time, such as answering one conversation. */
export const leases = pgTable('leases', { key: word().primaryKey(), holder: word().notNull(), until: at().notNull() }).enableRLS();

/**
 * Staff sign-in, with the fields that Better Auth uses. Row-level security without a policy keeps these tables closed
 * to every role except the owner, because they are read before anyone is signed in.
 */
const moment = () => timestamp({ withTimezone: true, precision: 3 });
const authStamp = () => ({ id: word().primaryKey(), createdAt: moment().notNull().defaultNow(), updatedAt: moment().notNull().defaultNow() });

export const accountTables = {
  user: pgTable(
    'auth_users',
    { ...authStamp(), name: text().notNull(), email: text().notNull(), emailVerified: boolean().notNull().default(false), image: text(), clinicId: word().notNull(), staffId: word().notNull() },
    (t) => [uniqueIndex('auth_users_email').on(t.email), uniqueIndex('auth_users_staff').on(t.clinicId, t.staffId)],
  ).enableRLS(),
  session: pgTable(
    'auth_sessions',
    { ...authStamp(), userId: word().notNull(), token: text().notNull(), expiresAt: moment().notNull(), ipAddress: text(), userAgent: text() },
    (t) => [uniqueIndex('auth_sessions_token').on(t.token), index().on(t.userId), index().on(t.expiresAt)],
  ).enableRLS(),
  account: pgTable(
    'auth_accounts',
    {
      ...authStamp(),
      userId: word().notNull(),
      accountId: text().notNull(),
      providerId: text().notNull(),
      accessToken: text(),
      refreshToken: text(),
      idToken: text(),
      accessTokenExpiresAt: moment(),
      refreshTokenExpiresAt: moment(),
      scope: text(),
      password: text(),
    },
    (t) => [index().on(t.userId), uniqueIndex('auth_accounts_provider').on(t.providerId, t.accountId)],
  ).enableRLS(),
  verification: pgTable('auth_verifications', { ...authStamp(), identifier: text().notNull(), value: text().notNull(), expiresAt: moment().notNull() }, (t) => [index().on(t.identifier), index().on(t.expiresAt)]).enableRLS(),
};
/** Drizzle's tools only find tables that are exported by name. */
export const { user: authUsers, session: authSessions, account: authAccounts, verification: authVerifications } = accountTables;

export const entityTables = {
  clinics,
  agentSettings,
  staff,
  doctors,
  patients,
  consents,
  conversations,
  messages,
  appointments,
  waitlist,
  approvals,
  handoffs,
  emergencyAlerts,
  reports,
  documents,
  links,
  carePlans,
  invoices,
  feedback,
  templates,
  knowledge,
  privacyRequests,
  agentRuns,
  auditLog,
  jobs,
} satisfies Record<EntityName, unknown>;

type Lookups = { [Name in EntityName]?: { [Field in keyof Entities[Name]]?: { column: string; of: (value: string) => string } } };
/** Encrypted fields that are searched for. Each has a keyed fingerprint beside it. */
export const lookups: Lookups = {
  staff: { email: { column: 'emailLookup', of: (value) => value.toLowerCase() } },
  patients: { phone: { column: 'phoneLookup', of: (value) => value }, whatsappId: { column: 'whatsappIdLookup', of: (value) => value } },
  messages: { externalId: { column: 'externalIdLookup', of: (value) => value } },
};
