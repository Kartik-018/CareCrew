import { entitySchemas, type EntityName, type Job, type JobStore } from '@carecrew/core';
import { MemoryFileStore } from './files';
import { byField, ENTITY_NAMES, fieldOf, fits, type AnyRecord } from './records';
import { Turns } from './turns';
import { ConflictError, NotFoundError, uniqueKeys, type AccountRows, type AccountStorage, type ClinicRecords, type ClinicStore, type FileStore, type ListOptions, type Repository, type Store } from './types';

export type Snapshot = ClinicRecords & { accounts: AccountRows };

/** Keeps everything in memory. Used in tests, and as the base of the JSON file store. */
export class InMemoryStore implements Store {
  readonly files: FileStore;
  readonly accounts: AccountStorage & { kind: 'memory' } = { kind: 'memory', tables: { user: [], session: [], account: [], verification: [] }, save: () => this.changed() };
  readonly #turns = new Turns();
  readonly #tables = new Map<EntityName, Map<string, AnyRecord>>(ENTITY_NAMES.map((name) => [name, new Map<string, AnyRecord>()]));

  constructor(files: FileStore = new MemoryFileStore()) {
    this.files = files;
  }

  forClinic(clinicId: string): ClinicStore {
    return Object.fromEntries(ENTITY_NAMES.map((name) => [name, this.#repository(name, clinicId)])) as unknown as ClinicStore;
  }

  clinicIds(): Promise<string[]> {
    return Promise.resolve([...this.#table('clinics').values()].map((clinic) => clinic.clinicId).sort());
  }

  readonly jobs: JobStore = {
    insert: async (job) => {
      this.#put('jobs', job, true);
      await this.changed();
    },
    update: async (job) => {
      if (!this.#table('jobs').has(job.id)) return;
      this.#put('jobs', job, false);
      await this.changed();
    },
    claim: async (now, lockedUntil) => {
      const time = now.toISOString();
      const [due] = this.#jobs()
        .filter((job) => (job.status === 'waiting' ? job.runAt <= time : job.status === 'running' && (job.lockedUntil ?? '') <= time))
        .sort(byField('runAt', false));
      if (!due) return undefined;
      const claimed: Job = { ...due, status: 'running', lockedUntil: lockedUntil.toISOString() };
      this.#put('jobs', claimed, false);
      await this.changed();
      return structuredClone(claimed);
    },
    nextRunAt: () => {
      const [next] = this.#jobs().filter((job) => job.status === 'waiting').map((job) => job.runAt).sort();
      return Promise.resolve(next === undefined ? undefined : new Date(next));
    },
    waitingByKey: (clinicId, key) =>
      Promise.resolve(structuredClone(this.#jobs().find((job) => job.clinicId === clinicId && job.status === 'waiting' && job.key === key))),
  };

  exclusive<T>(key: string, work: () => Promise<T>): Promise<T> {
    return this.#turns.run(key, work);
  }

  close(): Promise<void> {
    return Promise.resolve();
  }

  async replaceClinic(clinicId: string, records: ClinicRecords): Promise<void> {
    const next = new Map<EntityName, AnyRecord[]>();
    for (const name of ENTITY_NAMES) {
      const rows = records[name].map((value) => structuredClone(entitySchemas[name].parse(value)) as AnyRecord);
      const keyOf = uniqueKeys[name] as ((record: AnyRecord) => string | undefined) | undefined;
      const keys = rows.map((row) => keyOf?.(row)).filter((key) => key !== undefined);
      const isTaken = rows.some((row) => (this.#table(name).get(row.id)?.clinicId ?? clinicId) !== clinicId);
      if (isTaken || new Set(rows.map((row) => row.id)).size < rows.length || new Set(keys).size < keys.length) throw new ConflictError(name);
      if (rows.some((row) => row.clinicId !== clinicId)) throw new Error('This record belongs to another clinic');
      next.set(name, rows);
    }
    for (const [name, rows] of next) {
      const table = this.#table(name);
      for (const row of [...table.values()]) if (row.clinicId === clinicId) table.delete(row.id);
      for (const row of rows) table.set(row.id, row);
    }
    await this.changed();
  }

  /** Called after every change. The JSON store uses it to save the file. */
  protected changed(): Promise<void> {
    return Promise.resolve();
  }

  protected snapshot(): Snapshot {
    return { ...(Object.fromEntries(ENTITY_NAMES.map((name) => [name, [...this.#table(name).values()]])) as unknown as ClinicRecords), accounts: this.accounts.tables };
  }

  protected restore(snapshot: Partial<Snapshot>): void {
    for (const name of ENTITY_NAMES) {
      const table = this.#table(name);
      table.clear();
      for (const value of snapshot[name] ?? []) table.set(value.id, entitySchemas[name].parse(value));
    }
    Object.assign(this.accounts.tables, snapshot.accounts);
  }

  #table(name: EntityName): Map<string, AnyRecord> {
    const table = this.#tables.get(name);
    if (!table) throw new Error(`Unknown record type: ${name}`);
    return table;
  }

  #jobs(): Job[] {
    return [...this.#table('jobs').values()] as Job[];
  }

  #put(name: EntityName, value: AnyRecord, isNew: boolean): AnyRecord {
    const table = this.#table(name);
    const parsed = structuredClone(entitySchemas[name].parse(value)) as AnyRecord;
    if (isNew && table.has(parsed.id)) throw new ConflictError(name);
    const keyOf = uniqueKeys[name] as ((record: AnyRecord) => string | undefined) | undefined;
    const key = keyOf?.(parsed);
    if (key !== undefined) {
      for (const other of table.values()) {
        if (other.id !== parsed.id && other.clinicId === parsed.clinicId && keyOf?.(other) === key) throw new ConflictError(name);
      }
    }
    table.set(parsed.id, parsed);
    return parsed;
  }

  #repository(name: EntityName, clinicId: string): Repository<AnyRecord> {
    const table = this.#table(name);
    const find = (id: string) => {
      const value = table.get(id);
      return value?.clinicId === clinicId ? value : undefined;
    };
    return {
      get: (id) => Promise.resolve(structuredClone(find(id))),
      list: ({ where = {}, orderBy = 'createdAt', descending = false, limit, ...ranges }: ListOptions<AnyRecord> = {}) => {
        const wanted = Object.entries(where).filter(([, value]) => value !== undefined);
        const found = [...table.values()]
          .filter((value) => value.clinicId === clinicId && wanted.every(([key, expected]) => fieldOf(value, key) === expected) && fits(value, ranges))
          .sort(byField(orderBy, descending));
        return Promise.resolve(structuredClone(limit === undefined ? found : found.slice(0, limit)));
      },
      insert: async (value) => {
        if (value.clinicId !== clinicId) throw new Error('This record belongs to another clinic');
        const saved = this.#put(name, value, true);
        await this.changed();
        return structuredClone(saved);
      },
      update: async (id, changes) => {
        const current = find(id);
        if (!current) throw new NotFoundError(name);
        const saved = this.#put(name, { ...current, ...changes, id, clinicId, createdAt: current.createdAt }, false);
        await this.changed();
        return structuredClone(saved);
      },
      delete: async (id) => {
        if (!find(id)) return false;
        table.delete(id);
        await this.changed();
        return true;
      },
    };
  }
}
