import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { entitySchemas, type EntityName } from '@carecrew/core';
import { Cipher } from '@carecrew/security';
import { PostgresStore, type ClinicRecords, type Store } from '../src/index';
import { connect, isUpToDate, migrate, type Connection } from '../src/postgres/connect';
import { entityTables, lookups, SEALED_TYPE } from '../src/postgres/schema';
import { patient, repositorySuite } from './repository-suite';

const migrationsFolder = join(import.meta.dirname, '../migrations');
const cipher = new Cipher(randomBytes(32).toString('base64'));
const names = Object.keys(entitySchemas) as EntityName[];
const empty = Object.fromEntries(names.map((name) => [name, []])) as unknown as ClinicRecords;

/** Always PGlite. Also a real server if TEST_DATABASE_URL is set, as it is on GitHub. Use an empty database made for tests. */
const targets = [['PGlite', 'pglite:'], ...(process.env['TEST_DATABASE_URL'] ? [['PostgreSQL server', process.env['TEST_DATABASE_URL']]] : [])] as [string, string][];

describe.each(targets)('%s', (name, url) => {
  let connection: Connection;
  beforeAll(async () => {
    connection = await connect(url);
    await migrate(connection, url, migrationsFolder);
  }, 60_000);
  afterAll(() => connection.close());

  // Starting a database takes a second, so all tests share one and each starts with empty clinics.
  const open = async (): Promise<Store> => {
    const store = new PostgresStore(connection, cipher);
    for (const clinicId of ['c1', 'c2']) await store.replaceClinic(clinicId, empty);
    store.close = () => Promise.resolve();
    return store;
  };
  repositorySuite(name, open);

  const rows = async (query: ReturnType<typeof sql>) => (await connection.db.execute<Record<string, unknown>>(query)).rows;
  const asApp = <T>(clinicId: string | undefined, query: ReturnType<typeof sql>) =>
    connection.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('role', 'carecrew_app', true)`);
      if (clinicId !== undefined) await tx.execute(sql`select set_config('app.clinic_id', ${clinicId}, true)`);
      return (await tx.execute(query)).rows as T[];
    });

  it('applies every migration to an empty database, and again without harm', async () => {
    expect(await isUpToDate(connection)).toBe(true);
    await migrate(connection, url, migrationsFolder);
    expect(await isUpToDate(connection)).toBe(true);
  });

  it('shows one clinic at a time even when a query forgets the clinic', async () => {
    const store = await open();
    await store.forClinic('c1').patients.insert(patient('p1'));
    await store.forClinic('c2').patients.insert({ ...patient('p2'), clinicId: 'c2' });
    expect(await asApp('c1', sql`select id from patients`)).toEqual([{ id: 'p1' }]);
    expect(await asApp(undefined, sql`select id from patients`)).toEqual([]);
    await expect(asApp('c1', sql`update patients set clinic_id = 'c2' where id = 'p1'`)).rejects.toThrow();
    expect(await asApp('c1', sql`delete from patients where id = 'p2' returning id`)).toEqual([]);
  });

  it('protects every table that holds clinic data', async () => {
    const tables = await rows(sql`select relname, relrowsecurity, has_table_privilege('carecrew_app', oid, 'select, insert, delete') as usable from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace`);
    const byName = new Map(tables.map((table) => [table['relname'], table]));
    for (const table of [...names.map((entity) => getTableConfig(entityTables[entity]).name), 'files']) expect(byName.get(table), table).toMatchObject({ relrowsecurity: true, usable: true });
    await expect(asApp('c1', sql`update audit_log set action = 'view'`)).rejects.toThrow();
    await expect(asApp('c1', sql`select * from leases`)).rejects.toThrow();
  });

  it('stores nothing about a patient that can be read in the database', async () => {
    const store = await open();
    const clinic = store.forClinic('c1');
    await clinic.patients.insert(patient('p1', { insurer: 'Demo Insurance', dateOfBirth: '1990-01-31' }));
    await clinic.reports.insert({ id: 'r1', clinicId: 'c1', createdAt: '2026-12-25T12:00:00.000Z', updatedAt: '2026-12-25T12:00:00.000Z', patientId: 'p1', title: 'Skin biopsy', status: 'ready' });
    await store.files.put('c1', Buffer.from('Skin biopsy result'));
    const text = JSON.stringify([await rows(sql`select * from patients`), await rows(sql`select * from reports`), await rows(sql`select encode(content, 'escape') from files`)]);
    expect(text).toContain('p1');
    expect(text).not.toMatch(/Demo Insurance|9000000001|1990-01-31|Skin biopsy/i);
    await expect(rows(sql`update patients set name = 'Plain name'`)).rejects.toThrow();
  });

  it('refuses a value that was copied from another record', async () => {
    const store = await open();
    const { patients } = store.forClinic('c1');
    await patients.insert(patient('p1'));
    await patients.insert(patient('p2'));
    await rows(sql`update patients set name = (select name from patients where id = 'p1') where id = 'p2'`);
    await expect(patients.get('p2')).rejects.toThrow();
  });

  it('takes turns with another copy of the app', async () => {
    const [first, second] = [new PostgresStore(connection, cipher), new PostgresStore(connection, cipher)];
    const steps: string[] = [];
    const work = (step: string) => async () => {
      steps.push(`${step} starts`);
      await new Promise((resolve) => setTimeout(resolve, 60));
      steps.push(`${step} ends`);
    };
    const running = first.exclusive('k', work('first'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    await Promise.all([running, second.exclusive('k', work('second'))]);
    expect(steps).toEqual(['first starts', 'first ends', 'second starts', 'second ends']);
    // A copy that stopped in the middle does not block the others for ever.
    await rows(sql`insert into leases (key, holder, until) values ('k', 'crashed', now() - interval '1 second')`);
    await second.exclusive('k', work('third'));
    expect(await rows(sql`select * from leases`)).toEqual([]);
  });
});

describe('PostgresStore', () => {
  it.each(names)('has a column for every field of %s', (name) => {
    const { columns } = getTableConfig(entityTables[name]);
    const hidden = Object.values(lookups[name] ?? {}).map((lookup) => (lookup as { column: string }).column);
    // The schema check sits around the fields for some types.
    const { shape } = entitySchemas[name] as unknown as { shape: Record<string, { isOptional(): boolean }> };
    const fromSchema = Object.fromEntries(Object.entries(shape).map(([field, type]) => [field, type.isOptional() ? 'optional' : 'needed']));
    const inTable = Object.fromEntries(columns.filter((column) => !hidden.includes(column.name)).map((column) => [column.name, column.notNull ? 'needed' : 'optional']));
    expect(inTable).toEqual(fromSchema);
    for (const field of Object.keys(lookups[name] ?? {})) expect(columns.find((column) => column.name === field)?.getSQLType()).toBe(SEALED_TYPE);
  });

  it('keeps data after a restart, and says what to do when the tables are missing', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'carecrew-pg-'));
    const options = { url: `pglite:${join(folder, 'db')}`, cipher, migrationsFolder };
    try {
      const first = await PostgresStore.open(options);
      await first.forClinic('c1').patients.insert(patient('p1'));
      await first.close();
      const second = await PostgresStore.open(options);
      expect((await second.forClinic('c1').patients.get('p1'))?.name).toBe('Demo p1');
      await second.close();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
    const bare = await connect('pglite:');
    expect(await isUpToDate(bare)).toBe(false);
    await bare.close();
  }, 30_000);
});
