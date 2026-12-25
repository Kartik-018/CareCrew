import { getTableColumns } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { EntityName } from '@carecrew/core';
import type { Cipher } from '@carecrew/security';
import { fieldOf, type AnyRecord } from '../records';
import { entityTables, lookups, SEALED_TYPE } from './schema';

export type Row = Record<string, unknown>;
type Lookup = { column: string; of: (value: string) => string };

/** Turns records of one type into table rows and back, encrypting what must not be readable in the database. */
export class Codec {
  readonly table: PgTable;
  readonly columns: Record<string, PgColumn>;
  readonly #name: EntityName;
  readonly #cipher: Cipher;
  readonly #lookups: Record<string, Lookup>;

  constructor(name: EntityName, cipher: Cipher) {
    this.#name = name;
    this.#cipher = cipher;
    this.table = entityTables[name];
    this.columns = getTableColumns(this.table);
    this.#lookups = lookups[name] ?? {};
  }

  column(field: string): PgColumn {
    const column = this.columns[field];
    if (!column) throw new Error(`${this.#name} has no field called ${field}`);
    return column;
  }

  /** Plain columns can be compared and sorted by the database. Encrypted and structured ones cannot. */
  isPlain(field: string): boolean {
    const type = this.column(field).getSQLType();
    return type !== SEALED_TYPE && type !== 'jsonb';
  }

  /** The fingerprint column that finds an encrypted value. */
  lookup(clinicId: string, field: string, value: unknown): { column: PgColumn; fingerprint: string } | undefined {
    const lookup = this.#lookups[field];
    if (!lookup || typeof value !== 'string') return undefined;
    return { column: this.column(lookup.column), fingerprint: this.#cipher.fingerprint(lookup.of(value), `lookup:${this.#name}.${field}:${clinicId}`) };
  }

  toRow(record: AnyRecord): Row {
    const row: Row = {};
    for (const [field, column] of Object.entries(this.columns)) {
      const value = fieldOf(record, field);
      row[field] = value === undefined ? null : column.getSQLType() === SEALED_TYPE ? this.#cipher.encrypt(JSON.stringify(value), this.#context(record, field)) : value;
    }
    for (const [field, { column }] of Object.entries(this.#lookups)) row[column] = this.lookup(record.clinicId, field, fieldOf(record, field))?.fingerprint ?? null;
    return row;
  }

  fromRow(row: Row): AnyRecord {
    const record: Row = {};
    const hidden = new Set(Object.values(this.#lookups).map((lookup) => lookup.column));
    for (const [field, column] of Object.entries(this.columns)) {
      const value = row[field];
      if (value === null || value === undefined || hidden.has(field)) continue;
      record[field] = column.getSQLType() === SEALED_TYPE ? JSON.parse(this.#cipher.decrypt(value as string, this.#context(row as AnyRecord, field))) : value;
    }
    return record as AnyRecord;
  }

  /** A value copied to another record or field cannot be opened there. */
  #context({ id, clinicId }: Pick<AnyRecord, 'id' | 'clinicId'>, field: string): string {
    return `${this.#name}.${field}:${clinicId}:${id}`;
  }
}
