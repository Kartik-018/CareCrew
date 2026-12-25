import { z } from 'zod';
import { WhatsAppApi, type WhatsAppApiOptions } from './api';
import { WhatsAppTemplates } from './templates';

const numberSchema = z.object({ display_phone_number: z.string(), verified_name: z.string().optional(), quality_rating: z.string().optional() });
const appsSchema = z.object({ data: z.array(z.unknown()) });

export interface WhatsAppStatus {
  number: string;
  name?: string;
  quality?: string;
  /** Without this, WhatsApp sends the app no messages. */
  hasWebhook: boolean;
  templates: { approved: number; total: number };
}

/** Reads the connected number and account. Sends no message. */
export async function checkWhatsApp({ phoneNumberId, businessAccountId, ...options }: WhatsAppApiOptions & { phoneNumberId: string; businessAccountId: string }): Promise<WhatsAppStatus> {
  const api = new WhatsAppApi(options);
  const [number, apps, templates] = await Promise.all([
    api.call('GET', `${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, numberSchema),
    api.call('GET', `${businessAccountId}/subscribed_apps`, appsSchema),
    new WhatsAppTemplates({ ...options, businessAccountId }).list(),
  ]);
  return {
    number: number.display_phone_number,
    name: number.verified_name,
    quality: number.quality_rating,
    hasWebhook: apps.data.length > 0,
    templates: { approved: templates.filter((item) => item.status === 'approved').length, total: templates.length },
  };
}
