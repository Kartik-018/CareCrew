import type { BetterAuthOptions } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { memoryAdapter } from 'better-auth/adapters/memory';
import type { AccountStorage } from '@carecrew/store';

const CHANGES = ['create', 'update', 'updateMany', 'delete', 'deleteMany', 'consumeOne', 'incrementOne', 'transaction'] as const;

/** Lets Better Auth keep its records in the same place as the clinic's data: PostgreSQL, or the encrypted demo file. */
export function adapterFor(storage: AccountStorage): ReturnType<typeof drizzleAdapter> {
  // No transactions: a new session looks up the person in the staff list, which needs a second connection. Waiting for one
  // while holding another can stop everybody.
  if (storage.kind === 'postgres') return drizzleAdapter(storage.db, { provider: 'pg', schema: storage.tables, transaction: false });
  const open = memoryAdapter(storage.tables);
  return (options: BetterAuthOptions) => {
    const adapter = open(options);
    const changes = Object.fromEntries(
      CHANGES.map((name) => {
        const change = adapter[name] as (...values: unknown[]) => Promise<unknown>;
        return [
          name,
          async (...values: unknown[]) => {
            const result = await change(...values);
            await storage.save();
            return result;
          },
        ];
      }),
    );
    return { ...adapter, ...changes };
  };
}
