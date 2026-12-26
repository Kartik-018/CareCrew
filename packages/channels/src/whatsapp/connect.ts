import { z } from 'zod';
import { WhatsAppApi, WhatsAppError, type WhatsAppApiOptions } from './api';

const doneSchema = z.object({ success: z.literal(true) });

export interface NumberConnection {
  /** Whether WhatsApp keeps the text and files of messages only in India, after at most an hour of handling. */
  isStoredInIndia: boolean;
  /** WhatsApp's reason if it does not. */
  reason?: string;
}

/**
 * Makes a clinic's own number ready, once. WhatsApp offers these steps only through its API. The place of storage comes
 * first, because WhatsApp accepts it only for a number that is not registered yet.
 */
export async function connectNumber({ phoneNumberId, businessAccountId, pin, ...options }: WhatsAppApiOptions & { phoneNumberId: string; businessAccountId: string; pin: string }): Promise<NumberConnection> {
  const api = new WhatsAppApi(options);
  let connection: NumberConnection = { isStoredInIndia: true };
  try {
    await api.call('POST', `${phoneNumberId}/settings`, doneSchema, { storage_configuration: { status: 'IN_COUNTRY_STORAGE_ENABLED', data_localization_region: 'IN' } });
  } catch (error) {
    // Registering anyway would make this hard to change later, so only a clear refusal counts as an answer.
    if (!(error instanceof WhatsAppError) || error.isTemporary) throw error;
    connection = { isStoredInIndia: false, reason: error.message };
  }
  await api.call('POST', `${phoneNumberId}/register`, doneSchema, { messaging_product: 'whatsapp', pin });
  // From now on, WhatsApp sends this account's messages to the webhook of the app that the token belongs to.
  await api.call('POST', `${businessAccountId}/subscribed_apps`, doneSchema);
  return connection;
}
