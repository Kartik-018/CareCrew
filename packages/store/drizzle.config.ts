import { defineConfig } from 'drizzle-kit';

/** Used by `pnpm db:generate`. Migrations are applied by `pnpm db:migrate`. */
export default defineConfig({ dialect: 'postgresql', schema: './src/postgres/schema.ts', out: './migrations', casing: 'snake_case' });
