import { ChannelError, type ChannelAdapter } from './channel';

/** Places for channels that CareCrew does not have yet. A real one replaces `send` and nothing else has to change. */
abstract class LaterChannel implements ChannelAdapter {
  abstract readonly name: string;

  send(): Promise<{ externalId: string }> {
    return Promise.reject(new ChannelError(`The ${this.name} channel is not built yet`, { isTemporary: false }));
  }
}

export class SmsChannel extends LaterChannel {
  readonly name = 'sms';
}
export class WebsiteChatChannel extends LaterChannel {
  readonly name = 'website_chat';
}
