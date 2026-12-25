import { z } from 'zod';
import { ChannelError, type ChannelAdapter, type OutgoingText } from '../channel';
import { WhatsAppApi, type WhatsAppApiOptions } from './api';
import { WHATSAPP_LANGUAGE } from './templates';

const MAX_TEXT = 4_096;
const answerSchema = z.object({ messages: z.array(z.object({ id: z.string().min(1) })).min(1) });

/** WhatsApp refuses values with line breaks, tabs or more than four spaces in a row. */
const inOneLine = (value: string) => value.trim().replace(/[,\s]*\n\s*/g, ', ').replace(/\s+/g, ' ');

/** Sends messages through WhatsApp's Cloud API. */
export class WhatsAppCloudChannel implements ChannelAdapter {
  readonly name = 'whatsapp';
  readonly #api: WhatsAppApi;
  readonly #phoneNumberId: string;

  constructor({ phoneNumberId, ...options }: WhatsAppApiOptions & { phoneNumberId: string }) {
    this.#api = new WhatsAppApi(options);
    this.#phoneNumberId = phoneNumberId;
  }

  async send(message: OutgoingText): Promise<{ externalId: string }> {
    // People who hide their number are reached with their WhatsApp user id, such as "IN.1349120865530274".
    const receiver = /^\+\d+$/.test(message.to) ? { to: message.to } : { recipient: message.to };
    const { messages } = await this.#api.call('POST', `${this.#phoneNumberId}/messages`, answerSchema, { messaging_product: 'whatsapp', recipient_type: 'individual', ...receiver, ...contentOf(message) });
    return { externalId: messages[0]?.id ?? '' };
  }
}

function contentOf({ text, template, asksPhone }: OutgoingText): Record<string, unknown> {
  if (template) {
    if (!template.whatsappName) throw new ChannelError(`The template ${template.name} has not been sent to WhatsApp yet`, { isTemporary: false });
    const parameters = template.values.map((value) => ({ type: 'text', text: inOneLine(value) }));
    return {
      type: 'template',
      template: { name: template.whatsappName, language: { code: WHATSAPP_LANGUAGE[template.language] }, ...(parameters.length > 0 && { components: [{ type: 'body', parameters }] }) },
    };
  }
  if (text.length > MAX_TEXT) throw new ChannelError('This message is too long for WhatsApp', { isTemporary: false });
  if (asksPhone) return { type: 'interactive', interactive: { type: 'request_contact_info', body: { text }, action: { name: 'request_contact_info' } } };
  return { type: 'text', text: { body: text, preview_url: false } };
}
