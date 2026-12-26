import { EnvError, parseEnv } from '@carecrew/config';

/** Wrong settings stop the server when it starts, with a clear message, and not when the first patient opens a page. */
try {
  parseEnv(process.env);
} catch (error) {
  if (!(error instanceof EnvError)) throw error;
  console.error(error.message);
  process.exit(1);
}
