import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** AES-256-GCM encryption for patient data. */
export class Cipher {
  readonly #dataKey: Buffer;
  readonly #indexKey: Buffer;

  /** `keyBase64` is ENCRYPTION_KEY: 32 random bytes in base64. */
  constructor(keyBase64: string) {
    const master = Buffer.from(keyBase64, 'base64');
    if (master.length !== 32) throw new Error('The encryption key must be 32 bytes in base64');
    const derive = (purpose: string) => Buffer.from(hkdfSync('sha256', master, '', `carecrew:${purpose}`, 32));
    this.#dataKey = derive('data');
    this.#indexKey = derive('index');
  }

  /** `context` says where the value belongs. Decryption fails if the value is moved to another record. */
  encrypt(plain: string, context: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.#dataKey, iv).setAAD(Buffer.from(context));
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')}`;
  }

  decrypt(value: string, context: string): string {
    const [version, encoded] = value.split('.');
    const data = Buffer.from(encoded ?? '', 'base64url');
    if (version !== VERSION || data.length < IV_BYTES + TAG_BYTES) throw new Error('This is not an encrypted CareCrew value');
    const decipher = createDecipheriv('aes-256-gcm', this.#dataKey, data.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES })
      .setAAD(Buffer.from(context))
      .setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([decipher.update(data.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
  }

  /** A keyed fingerprint, so an encrypted phone number can be looked up without decrypting every row. */
  fingerprint(value: string, context: string): string {
    return createHmac('sha256', this.#indexKey).update(`${context}\n${value}`).digest('base64url');
  }
}
