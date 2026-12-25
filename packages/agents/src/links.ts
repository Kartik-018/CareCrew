import { randomBytes } from 'node:crypto';
import { newId, type Clock, type SecureLink } from '@carecrew/core';
import type { Cipher } from '@carecrew/security';
import type { ClinicStore, Store } from '@carecrew/store';

/** Hex, so the secret can never look like a word or a dose to the Supervisor. */
const newToken = () => randomBytes(24).toString('hex');
const TOKEN = /^([a-z0-9-]{1,64})\.([0-9a-f]{48})$/;
const PATHS: Readonly<Record<SecureLink['purpose'], string>> = { report: 'r', registration: 'f', payment: 'pay' };
const CONTEXT = 'link';

export interface NewLink {
  patientId: string;
  purpose: SecureLink['purpose'];
  targetId?: string;
  validMs: number;
}

/** Creates a private link and returns its address. Only a fingerprint is stored, so a leaked database opens nothing. */
export async function createLink(services: { store: ClinicStore; clock: Clock; cipher: Cipher; appUrl: string; clinicId: string }, link: NewLink): Promise<string> {
  const now = services.clock.now();
  const token = newToken();
  await services.store.links.insert({
    id: newId(),
    clinicId: services.clinicId,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    patientId: link.patientId,
    purpose: link.purpose,
    targetId: link.targetId,
    tokenHash: services.cipher.fingerprint(token, CONTEXT),
    expiresAt: new Date(now.getTime() + link.validMs).toISOString(),
  });
  return `${services.appUrl.replace(/\/+$/, '')}/${PATHS[link.purpose]}/${services.clinicId}.${token}`;
}

/** Finds a link that is still valid. Unknown, expired and wrong-purpose links all look the same to the caller. */
export async function findLink(
  services: { store: Store; clock: Clock; cipher: Cipher },
  token: string,
  purpose: SecureLink['purpose'],
): Promise<{ link: SecureLink; store: ClinicStore } | undefined> {
  const [, clinicId, secret] = TOKEN.exec(token) ?? [];
  if (clinicId === undefined || secret === undefined) return undefined;
  const store = services.store.forClinic(clinicId);
  const [link] = await store.links.list({ where: { tokenHash: services.cipher.fingerprint(secret, CONTEXT) }, limit: 1 });
  if (link?.purpose !== purpose || link.expiresAt <= services.clock.now().toISOString()) return undefined;
  return { link, store };
}
