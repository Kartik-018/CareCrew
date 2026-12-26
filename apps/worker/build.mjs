// Makes two files that run with Node.js alone, so a server needs no installed packages for the worker.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/worker.ts', 'src/cli.ts'],
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // Node.js then needs no package.json next to the files to know that these are modules.
  outExtension: { '.js': '.mjs' },
  // PGlite is for trying things out on one computer, never for the worker.
  external: ['@electric-sql/pglite', 'drizzle-orm/pglite', 'drizzle-orm/pglite/migrator', 'pg-native'],
  // Some packages still use the older `require`.
  banner: { js: "import { createRequire as makeRequire } from 'node:module';\nconst require = makeRequire(import.meta.url);" },
  logLevel: 'warning',
});
