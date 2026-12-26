import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import journal from '../../migrations/meta/_journal.json' with { type: 'json' };
import { takeLock } from '../lock';

/** PGlite is used through the same type. It behaves the same for everything the store does. */
export type Db = NodePgDatabase;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface Connection {
  db: Db;
  close(): Promise<void>;
}

/** PostgreSQL inside this program, for trying it out and for tests. "pglite:" keeps it in memory, "pglite:folder" on disk. */
const LOCAL = 'pglite:';
export const isLocal = (url: string): boolean => url.startsWith(LOCAL);
/** Any number, as long as every copy of CareCrew uses the same one. */
const MIGRATION_LOCK = 7_227_301;

export interface ConnectOptions {
  onError?: (error: unknown) => void;
  /** Small, because the smallest hosted databases allow about 20 and a new version runs beside the old one for a moment. */
  connections?: number;
  /** The certificate of a database host that signs its own. */
  ca?: string;
}

/** Names without a dot exist only inside one computer or one Docker network. */
const isNearby = (host: string) => host === 'localhost' || host === '[::1]' || /^127(\.\d+){3}$/.test(host) || !/[.:]/.test(host);
const TLS_SETTINGS = ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'sslnegotiation', 'uselibpqcompat'];

/**
 * Patient data only travels over an encrypted connection to a server with a valid certificate, whatever the address
 * asks for. The driver would accept weaker settings, such as "sslmode=no-verify".
 */
export function addressOf(url: string, ca?: string): { connectionString: string; ssl?: { rejectUnauthorized: true; ca?: string } } {
  const address = new URL(url);
  if (isNearby(address.hostname)) return { connectionString: url };
  for (const name of TLS_SETTINGS) address.searchParams.delete(name);
  return { connectionString: address.href, ssl: { rejectUnauthorized: true, ...(ca !== undefined && { ca }) } };
}

export async function connect(url: string, { onError = () => undefined, connections = 5, ca }: ConnectOptions = {}): Promise<Connection> {
  if (isLocal(url)) {
    const [{ PGlite }, { drizzle }] = await Promise.all([import('@electric-sql/pglite'), import('drizzle-orm/pglite')]);
    const folder = url.slice(LOCAL.length);
    if (folder) await mkdir(dirname(folder), { recursive: true });
    // Two programs that write to the same folder would damage it.
    const release = folder ? await takeLock(`${folder}.lock`) : () => Promise.resolve();
    try {
      const client = await PGlite.create(folder || undefined);
      return { db: drizzle(client, { casing: 'snake_case' }) as unknown as Db, close: () => client.close().finally(release) };
    } catch (error) {
      await release();
      throw error;
    }
  }
  const [{ default: pg }, { drizzle }] = await Promise.all([import('pg'), import('drizzle-orm/node-postgres')]);
  const pool = new pg.Pool({ ...addressOf(url, ca), max: connections, connectionTimeoutMillis: 10_000 });
  // A dropped idle connection is replaced by itself. Without a listener it would stop the app.
  pool.on('error', onError);
  return { db: drizzle(pool, { casing: 'snake_case' }), close: () => pool.end() };
}

/** Brings the tables up to date. Safe to run again, and by several servers at once. */
export async function migrate(connection: Connection, url: string, migrationsFolder: string): Promise<void> {
  if (isLocal(url)) {
    const { migrate: run } = await import('drizzle-orm/pglite/migrator');
    await run(connection.db as never, { migrationsFolder });
    return;
  }
  const { migrate: run } = await import('drizzle-orm/node-postgres/migrator');
  await connection.db.execute(sql`select pg_advisory_lock(${MIGRATION_LOCK})`);
  try {
    await run(connection.db, { migrationsFolder });
  } finally {
    await connection.db.execute(sql`select pg_advisory_unlock(${MIGRATION_LOCK})`);
  }
}

/** Whether every migration in this version of the app has been applied. */
export async function isUpToDate({ db }: Connection): Promise<boolean> {
  const newest = Math.max(...journal.entries.map((entry) => entry.when));
  const { rows: [table] } = await db.execute<{ name: string | null }>(sql`select to_regclass('drizzle.__drizzle_migrations')::text as name`);
  if (!table?.name) return false;
  const { rows: [last] } = await db.execute<{ applied: string | null }>(sql`select max(created_at)::text as applied from drizzle.__drizzle_migrations`);
  return Number(last?.applied ?? 0) >= newest;
}
