// Prints new secrets for a server. They are shown once and saved nowhere.
import { randomBytes } from 'node:crypto';

for (const name of ['ENCRYPTION_KEY', 'AUTH_SECRET']) console.log(`${name}=${randomBytes(32).toString('base64')}`);
console.log(`WHATSAPP_VERIFY_TOKEN=${randomBytes(24).toString('base64url')}`);
console.log('\nKeep a copy of ENCRYPTION_KEY in a safe place, such as a password manager. Without it, the data cannot be read.');
