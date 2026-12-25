import { createHmac, timingSafeEqual } from 'node:crypto';
import type { MediaKind } from '@carecrew/core';
import { z } from 'zod';

/** Something that happened on WhatsApp. */
export type WhatsAppEvent =
  | { kind: 'message'; externalId: string; from?: string; userId?: string; text: string; media?: MediaKind; profileName?: string; sentAt: string }
  | { kind: 'status'; externalId: string; status: 'sent' | 'delivered' | 'read' | 'failed'; code?: number }
  /** The person pressed WhatsApp's button to share their own number. */
  | { kind: 'phone_shared'; userId: string; phone: string }
  | { kind: 'number_changed'; from?: string; previousUserId?: string; userId?: string }
  | { kind: 'templates_changed' };

/** WhatsApp signs each request with the app secret, so nobody else can pretend to be a patient. */
export function isFromWhatsApp(body: Uint8Array, signature: string | null, appSecret: string): boolean {
  const expected = Buffer.from(`sha256=${createHmac('sha256', appSecret).update(body).digest('hex')}`);
  const given = Buffer.from(signature ?? '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const text = z.string().optional().catch(undefined);
const withTitle = z.object({ title: text }).optional().catch(undefined);
const withCaption = z.object({ caption: text }).optional().catch(undefined);
/** Only the parts CareCrew uses. An unknown shape in one part never loses the whole message. */
const messageSchema = z.object({
  id: z.string().min(1),
  from: text,
  from_user_id: text,
  timestamp: z.coerce.number().catch(0),
  type: z.string().catch('unsupported'),
  text: z.object({ body: text }).optional().catch(undefined),
  button: z.object({ text }).optional().catch(undefined),
  interactive: z.object({ button_reply: withTitle, list_reply: withTitle }).optional().catch(undefined),
  image: withCaption,
  video: withCaption,
  document: withCaption,
  contacts: z.array(z.object({ origin: text, phones: z.array(z.object({ phone: text, wa_id: text })).optional().catch(undefined) })).optional().catch(undefined),
  system: z.object({ user_id: text, previous_user_id: text }).optional().catch(undefined),
});
const statusSchema = z.object({ id: z.string().min(1), status: z.enum(['sent', 'delivered', 'read', 'failed']), errors: z.array(z.object({ code: z.number() })).optional().catch(undefined) });
const valueSchema = z.object({
  metadata: z.object({ phone_number_id: z.string() }).optional(),
  contacts: z.array(z.object({ wa_id: text, user_id: text, profile: z.object({ name: text }).optional().catch(undefined) })).optional().catch(undefined),
  messages: z.array(z.unknown()).optional(),
  statuses: z.array(z.unknown()).optional(),
});
const webhookSchema = z.object({ entry: z.array(z.object({ changes: z.array(z.object({ field: z.string(), value: z.unknown() })) })) });

const MEDIA: Readonly<Record<string, MediaKind>> = { audio: 'audio', image: 'image', video: 'video', document: 'document', location: 'location', contacts: 'contact' };
/** A thumbs-up or a sticker needs no answer. */
const SILENT = ['reaction', 'sticker'];

const asPhone = (digits: string | undefined) => (digits !== undefined && /^\+?[1-9]\d{7,14}$/.test(digits) ? `+${digits.replace('+', '')}` : undefined);

/** Reads what WhatsApp sent. Messages to other numbers of the same business are left out. */
export function readWebhook(body: unknown, phoneNumberId: string): WhatsAppEvent[] {
  const webhook = webhookSchema.parse(body);
  return webhook.entry
    .flatMap((entry) => entry.changes)
    .flatMap(({ field, value }): WhatsAppEvent[] => {
      if (field === 'message_template_status_update' || field === 'template_category_update') return [{ kind: 'templates_changed' }];
      const { success, data } = valueSchema.safeParse(value);
      if (field !== 'messages' || !success || data.metadata?.phone_number_id !== phoneNumberId) return [];
      return [
        ...(data.messages ?? []).flatMap((item) => readMessage(item, data.contacts ?? [])),
        ...(data.statuses ?? []).flatMap((item): WhatsAppEvent[] => {
          const status = statusSchema.safeParse(item);
          return status.success ? [{ kind: 'status', externalId: status.data.id, status: status.data.status, code: status.data.errors?.[0]?.code }] : [];
        }),
      ];
    });
}

function readMessage(item: unknown, contacts: NonNullable<z.infer<typeof valueSchema>['contacts']>): WhatsAppEvent[] {
  const { success, data: message } = messageSchema.safeParse(item);
  if (!success || SILENT.includes(message.type)) return [];
  const [from, userId] = [asPhone(message.from), message.from_user_id];
  if (message.type === 'system') return message.system ? [{ kind: 'number_changed', from, previousUserId: message.system.previous_user_id, userId: message.system.user_id }] : [];
  // Any other shared contact can belong to someone else.
  const own = message.contacts?.find((contact) => contact.origin === 'contact_request')?.phones?.[0];
  const phone = asPhone(own?.wa_id) ?? asPhone(own?.phone?.replace(/[^\d+]/g, ''));
  if (phone && userId) return [{ kind: 'phone_shared', userId, phone }];
  if (from === undefined && userId === undefined) return [];
  const contact = contacts.find((item) => (userId !== undefined && item.user_id === userId) || asPhone(item.wa_id) === from);
  const words = message.text?.body ?? message.button?.text ?? message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? message.image?.caption ?? message.video?.caption ?? message.document?.caption ?? '';
  // A type that WhatsApp adds later is treated like a file nobody can open yet, so a person looks at it.
  const media = MEDIA[message.type] ?? (words === '' ? 'other' : undefined);
  const sentAt = new Date(message.timestamp > 0 ? message.timestamp * 1000 : Date.now()).toISOString();
  return [{ kind: 'message', externalId: message.id, from, userId, text: words, media, profileName: contact?.profile?.name, sentAt }];
}
