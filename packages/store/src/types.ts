import type { Entities, EntityName, JobStore } from '@carecrew/core';

export interface ListOptions<T> {
  /** Fields that must be equal. */
  where?: Partial<T>;
  /** Fields that must be one of these values. Like the two below, only for ids, statuses and times, because the database cannot compare what is encrypted. */
  oneOf?: { readonly [Key in keyof T]?: readonly T[Key][] };
  /** Fields that must have this value or a later one. A field without a value never fits. */
  from?: Partial<T>;
  /** Fields that must come before this value. */
  until?: Partial<T>;
  orderBy?: keyof T & string;
  descending?: boolean;
  limit?: number;
}

/** Records of one type in one clinic. Values passed in and out are copies. */
export interface Repository<T extends { id: string; clinicId: string }> {
  get(id: string): Promise<T | undefined>;
  list(options?: ListOptions<T>): Promise<T[]>;
  /** Fails with `ConflictError` if the id or a unique value is taken. */
  insert(value: T): Promise<T>;
  /** Changes some fields. A field set to `undefined` is removed. Fails if the record does not exist. */
  update(id: string, changes: Partial<Omit<T, 'id' | 'clinicId' | 'createdAt'>>): Promise<T>;
  delete(id: string): Promise<boolean>;
}

/** All records of one clinic. */
export type ClinicRecords = { [Name in EntityName]: Entities[Name][] };

export type ClinicStore = { readonly [Name in EntityName]: Repository<Entities[Name]> };

/** Encrypted files, such as reports. Kept apart from records because they are large. */
export interface FileStore {
  /** Saves a file and returns the key that finds it again. */
  put(clinicId: string, content: Uint8Array): Promise<string>;
  get(clinicId: string, key: string): Promise<Uint8Array | undefined>;
  delete(clinicId: string, key: string): Promise<void>;
}

/**
 * Where staff sign-in keeps passwords and sessions. This is apart from clinic data, because it is read before anyone is
 * signed in. `packages/auth` is the only code that uses it.
 */
export type AccountStorage =
  | { readonly kind: 'memory'; readonly tables: AccountRows; /** Must be called after every change. */ save(): Promise<void> }
  | { readonly kind: 'postgres'; readonly db: object; readonly tables: Record<AccountTable, object> };
export const ACCOUNT_TABLES = ['user', 'session', 'account', 'verification'] as const;
type AccountTable = (typeof ACCOUNT_TABLES)[number];
export type AccountRows = Record<AccountTable, Record<string, unknown>[]>;

export interface Store {
  /** The only way to reach clinic data, so a query without a clinic is not possible. */
  forClinic(clinicId: string): ClinicStore;
  clinicIds(): Promise<string[]>;
  /** Swaps every record of one clinic in a single step. If any record is not valid, nothing changes. */
  replaceClinic(clinicId: string, records: ClinicRecords): Promise<void>;
  readonly jobs: JobStore;
  readonly files: FileStore;
  readonly accounts: AccountStorage;
  /** Runs work with the same key one after another, also when several copies of the app share the database. */
  exclusive<T>(key: string, work: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export class ConflictError extends Error {
  constructor(entity: string) {
    super(`This conflicts with an existing record in ${entity}`);
    this.name = 'ConflictError';
  }
}

export class NotFoundError extends Error {
  constructor(entity: string) {
    super(`No such record in ${entity}`);
    this.name = 'NotFoundError';
  }
}

/** Values that must be unique within a clinic. Every store enforces the same rules. */
export const uniqueKeys: { readonly [Name in EntityName]?: (value: Entities[Name]) => string | undefined } = {
  appointments: (value) => (value.status === 'booked' ? `${value.doctorId}|${value.startsAt}` : undefined),
  messages: (value) => value.externalId,
  agentSettings: (value) => value.agent,
  staff: (value) => value.email.toLowerCase(),
  jobs: (value) => (value.status === 'waiting' ? value.key : undefined),
  links: (value) => value.tokenHash,
};
