import { randomUUID } from 'node:crypto';
import { and, asc, eq, gte, inArray, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { entitySchemas, type EntityName, type Job, type JobStore } from '@carecrew/core';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Cipher } from '@carecrew/security';
import { byField, ENTITY_NAMES, fieldOf, type AnyRecord } from '../records';
import { Turns } from '../turns';
import { ConflictError, NotFoundError, type AccountStorage, type ClinicRecords, type ClinicStore, type FileStore, type ListOptions, type Repository, type Store } from '../types';
import { Codec, type Row } from './codec';
import { connect, isLocal, isUpToDate, migrate, type Connection, type Db, type Tx } from './connect';
import { accountTables, appRole, clinics, files, jobs, leases } from './schema';

export interface PostgresOptions {
  /** A PostgreSQL address, or "pglite:folder" for a database inside this program. */
  url: string;
  cipher: Cipher;
  /** Where the SQL files are. Only used for "pglite:", which has no separate migration step. */
  migrationsFolder: string;
  /** The certificate of a database host that signs its own. */
  ca?: string;
  onError?: (error: unknown) => void;
}

/** One statement can hold 65,535 values, and the widest table has 17 columns. */
const ROWS_PER_INSERT = 1_000;
const LEASE_MS = 60_000;
const LEASE_CHECK_MS = 100;

/** The app's error for "this value is taken", or the error itself. */
function explain(error: unknown, entity: EntityName): unknown {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if ((cause as Error & { code?: string }).code === '23505') return new ConflictError(entity);
  }
  return error;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class OldTablesError extends Error {
  constructor() {
    super('The database tables are missing or old. Run "pnpm db:migrate"');
    this.name = 'OldTablesError';
  }
}

export class PostgresStore implements Store {
  readonly files: FileStore;
  readonly jobs: JobStore;
  readonly accounts: AccountStorage;
  readonly #connection: Connection;
  readonly #codecs: ReadonlyMap<EntityName, Codec>;
  readonly #turns = new Turns();

  /** The tables must be up to date already. `open` checks that. */
  constructor(connection: Connection, cipher: Cipher) {
    this.#connection = connection;
    this.#codecs = new Map(ENTITY_NAMES.map((name) => [name, new Codec(name, cipher)]));
    this.files = this.#fileStore(cipher);
    this.jobs = this.#jobStore();
    this.accounts = { kind: 'postgres', db: connection.db, tables: accountTables };
  }

  static async open({ url, cipher, migrationsFolder, ca, onError }: PostgresOptions): Promise<PostgresStore> {
    const connection = await connect(url, { onError, ca });
    try {
      if (isLocal(url)) await migrate(connection, url, migrationsFolder);
      if (!(await isUpToDate(connection))) throw new OldTablesError();
      return new PostgresStore(connection, cipher);
    } catch (error) {
      await connection.close();
      throw error;
    }
  }

  forClinic(clinicId: string): ClinicStore {
    return Object.fromEntries(ENTITY_NAMES.map((name) => [name, this.#repository(name, clinicId)])) as unknown as ClinicStore;
  }

  async clinicIds(): Promise<string[]> {
    return (await this.#db.select({ id: clinics.clinicId }).from(clinics).orderBy(clinics.clinicId)).map((row) => row.id);
  }

  async replaceClinic(clinicId: string, records: ClinicRecords): Promise<void> {
    const next = ENTITY_NAMES.map((name) => {
      const rows = records[name].map((value) => entitySchemas[name].parse(value) as AnyRecord);
      if (rows.some((row) => row.clinicId !== clinicId)) throw new Error('This record belongs to another clinic');
      return { name, codec: this.#codec(name), rows };
    });
    await this.#inClinic(clinicId, async (tx) => {
      for (const { name, codec, rows } of next) {
        await tx.delete(codec.table).where(eq(codec.column('clinicId'), clinicId));
        for (let start = 0; start < rows.length; start += ROWS_PER_INSERT) {
          const part = rows.slice(start, start + ROWS_PER_INSERT).map((row) => codec.toRow(row));
          await tx.insert(codec.table).values(part).catch((error: unknown) => Promise.reject(explain(error, name) as Error));
        }
      }
    });
  }

  /** Takes turns inside this program first, and then with any other program that uses the database. */
  exclusive<T>(key: string, work: () => Promise<T>): Promise<T> {
    return this.#turns.run(key, async () => {
      const holder = randomUUID();
      while (!(await this.#takeLease(key, holder))) await wait(LEASE_CHECK_MS);
      const renewal = setInterval(() => void this.#takeLease(key, holder).catch(() => undefined), LEASE_MS / 3);
      try {
        return await work();
      } finally {
        clearInterval(renewal);
        await this.#db.delete(leases).where(and(eq(leases.key, key), eq(leases.holder, holder)));
      }
    });
  }

  close(): Promise<void> {
    return this.#connection.close();
  }

  get #db(): Db {
    return this.#connection.db;
  }

  #codec(name: EntityName): Codec {
    const codec = this.#codecs.get(name);
    if (!codec) throw new Error(`Unknown record type: ${name}`);
    return codec;
  }

  /** Works as a role that can only see this clinic, so a missing filter cannot show another clinic's data. */
  #inClinic<T>(clinicId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('role', ${appRole.name}, true), set_config('app.clinic_id', ${clinicId}, true)`);
      return work(tx);
    });
  }

  async #takeLease(key: string, holder: string): Promise<boolean> {
    // The database's clock decides, because two servers can disagree about the time.
    const until = sql`now() + ${`${LEASE_MS} milliseconds`}::interval`;
    const taken = await this.#db
      .insert(leases)
      .values({ key, holder, until })
      .onConflictDoUpdate({ target: leases.key, set: { holder, until }, setWhere: sql`${leases.holder} = ${holder} or ${leases.until} <= now()` })
      .returning({ key: leases.key });
    return taken.length > 0;
  }

  #repository(name: EntityName, clinicId: string): Repository<AnyRecord> {
    const codec = this.#codec(name);
    const { table } = codec;
    const [idColumn, clinicColumn] = [codec.column('id'), codec.column('clinicId')];
    const byId = (id: string) => and(eq(idColumn, id), eq(clinicColumn, clinicId));
    const query = <T>(work: (tx: Tx) => Promise<T>): Promise<T> => this.#inClinic(clinicId, work).catch((error: unknown) => Promise.reject(explain(error, name) as Error));
    return {
      get: (id) =>
        query(async (tx) => {
          const [row] = await tx.select().from(table).where(byId(id));
          return row && codec.fromRow(row);
        }),
      list: async ({ where = {}, oneOf = {}, from = {}, until = {}, orderBy = 'createdAt', descending = false, limit }: ListOptions<AnyRecord> = {}) => {
        const conditions: SQL[] = [eq(clinicColumn, clinicId)];
        const compare = <T>(rules: object, condition: (column: PgColumn, rule: T) => SQL) => {
          for (const [field, rule] of Object.entries(rules) as [string, T | undefined][]) {
            if (rule === undefined) continue;
            if (!codec.isPlain(field)) throw new Error(`The database cannot compare ${name}.${field}, because it is encrypted`);
            conditions.push(condition(codec.column(field), rule));
          }
        };
        compare<unknown[]>(oneOf, (column, values) => inArray(column, values));
        compare(from, gte);
        compare(until, lt);
        // What the database cannot compare, because it is encrypted, is compared here.
        const left: [string, unknown][] = [];
        for (const [field, value] of Object.entries(where)) {
          if (value === undefined) continue;
          if (codec.isPlain(field)) {
            conditions.push(eq(codec.column(field), value));
            continue;
          }
          const lookup = codec.lookup(clinicId, field, value);
          if (lookup) conditions.push(eq(lookup.column, lookup.fingerprint));
          left.push([field, value]);
        }
        const isSorted = codec.isPlain(orderBy);
        const isLimited = isSorted && left.length === 0 && limit !== undefined;
        const direction = descending ? sql`desc nulls last` : sql`asc nulls first`;
        const rows = await query((tx) => {
          const select = tx.select().from(table).where(and(...conditions)).$dynamic();
          if (isSorted) select.orderBy(sql`${codec.column(orderBy)} ${direction}`, sql`${idColumn} ${direction}`);
          return isLimited ? select.limit(limit) : select;
        });
        const found = rows.map((row) => codec.fromRow(row)).filter((record) => left.every(([field, value]) => fieldOf(record, field) === value));
        if (!isSorted) found.sort(byField(orderBy, descending));
        return limit === undefined ? found : found.slice(0, limit);
      },
      insert: async (value) => {
        if (value.clinicId !== clinicId) throw new Error('This record belongs to another clinic');
        const record = entitySchemas[name].parse(value) as AnyRecord;
        await query((tx) => tx.insert(table).values(codec.toRow(record)));
        return structuredClone(record);
      },
      update: (id, changes) =>
        query(async (tx) => {
          const [row] = await tx.select().from(table).where(byId(id)).for('update');
          if (!row) throw new NotFoundError(name);
          const current = codec.fromRow(row);
          const record = entitySchemas[name].parse({ ...current, ...changes, id, clinicId, createdAt: current.createdAt }) as AnyRecord;
          await tx.update(table).set(codec.toRow(record)).where(byId(id));
          return structuredClone(record);
        }),
      delete: (id) => query(async (tx) => (await tx.delete(table).where(byId(id)).returning({ id: idColumn })).length > 0),
    };
  }

  /** The queue works for every clinic at once, so it does not use the role that sees one clinic. */
  #jobStore(): JobStore {
    const codec = this.#codec('jobs');
    const toRow = (job: Job) => codec.toRow(entitySchemas.jobs.parse(job)) as typeof jobs.$inferInsert;
    const toJob = (row: Row | undefined) => row && (codec.fromRow(row) as Job);
    const failed = (error: unknown) => Promise.reject(explain(error, 'jobs') as Error);
    return {
      insert: async (job) => {
        await this.#db.insert(jobs).values(toRow(job)).catch(failed);
      },
      update: async (job) => {
        await this.#db.update(jobs).set(toRow(job)).where(and(eq(jobs.id, job.id), eq(jobs.clinicId, job.clinicId))).catch(failed);
      },
      claim: (now, lockedUntil) =>
        this.#db.transaction(async (tx) => {
          const time = now.toISOString();
          const isDue = or(and(eq(jobs.status, 'waiting'), lte(jobs.runAt, time)), and(eq(jobs.status, 'running'), or(isNull(jobs.lockedUntil), lte(jobs.lockedUntil, time))));
          // A job that another worker is taking at this moment is skipped.
          const [due] = await tx.select({ id: jobs.id }).from(jobs).where(isDue).orderBy(asc(jobs.runAt), asc(jobs.id)).limit(1).for('update', { skipLocked: true });
          if (!due) return undefined;
          const [row] = await tx.update(jobs).set({ status: 'running', lockedUntil: lockedUntil.toISOString() }).where(eq(jobs.id, due.id)).returning();
          return toJob(row);
        }),
      nextRunAt: async () => {
        const [next] = await this.#db.select({ runAt: jobs.runAt }).from(jobs).where(eq(jobs.status, 'waiting')).orderBy(asc(jobs.runAt)).limit(1);
        return next && new Date(next.runAt);
      },
      waitingByKey: async (clinicId, key) => toJob((await this.#db.select().from(jobs).where(and(eq(jobs.clinicId, clinicId), eq(jobs.status, 'waiting'), eq(jobs.key, key))))[0]),
    };
  }

  #fileStore(cipher: Cipher): FileStore {
    const contextOf = (clinicId: string, key: string) => `file:${clinicId}:${key}`;
    return {
      put: async (clinicId, content) => {
        const key = randomUUID();
        await this.#inClinic(clinicId, (tx) => tx.insert(files).values({ clinicId, key, content: cipher.encryptBytes(content, contextOf(clinicId, key)) }));
        return key;
      },
      get: async (clinicId, key) => {
        const [file] = await this.#inClinic(clinicId, (tx) => tx.select({ content: files.content }).from(files).where(and(eq(files.clinicId, clinicId), eq(files.key, key))));
        return file && new Uint8Array(cipher.decryptBytes(file.content, contextOf(clinicId, key)));
      },
      delete: async (clinicId, key) => {
        await this.#inClinic(clinicId, (tx) => tx.delete(files).where(and(eq(files.clinicId, clinicId), eq(files.key, key))));
      },
    };
  }
}

/** The step that `pnpm db:migrate` runs before a new version starts. */
export async function migrateDatabase({ url, migrationsFolder, ca }: Pick<PostgresOptions, 'url' | 'migrationsFolder' | 'ca'>): Promise<void> {
  // One connection, because the lock belongs to the connection that took it.
  const connection = await connect(url, { connections: 1, ca });
  try {
    await migrate(connection, url, migrationsFolder);
  } finally {
    await connection.close();
  }
}

