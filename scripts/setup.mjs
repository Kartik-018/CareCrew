// Creates .env with fresh secrets. Safe to run again: it never changes values that are already there.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const path = join(root, '.env');
let text = readFileSync(existsSync(path) ? path : join(root, '.env.example'), 'utf8');
const created = [];
for (const name of ['ENCRYPTION_KEY', 'AUTH_SECRET']) {
  const line = new RegExp(`^${name}=(.*)$`, 'm');
  if (line.exec(text)?.[1]?.trim()) continue;
  const entry = `${name}=${randomBytes(32).toString('base64')}`;
  text = line.test(text) ? text.replace(line, () => entry) : `${text.trimEnd()}\n${entry}\n`;
  created.push(name);
}
if (created.length > 0) writeFileSync(path, text, { mode: 0o600 });
console.log(created.length > 0 ? `Created ${created.join(' and ')} in .env. Keep a safe copy: without ENCRYPTION_KEY the data cannot be read.` : 'The .env file is ready. Nothing was changed.');
console.log('Next: pnpm dev, then open http://localhost:3000');
