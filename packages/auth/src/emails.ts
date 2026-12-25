import { brand } from '@carecrew/config/brand';
import type { EmailMessage } from '@carecrew/notify';

/** Both languages in one email, because the app does not know which one a new person reads. */
export function passwordEmail(to: string, name: string, link: string, kind: 'invite' | 'reset'): EmailMessage {
  const en = kind === 'invite' ? `You have been added to ${brand.name}. Choose your password with this link. It works once, for 3 days.` : 'Choose a new password with this link. It works once, for 1 hour. If you did not ask for it, you can ignore this email.';
  const hi = kind === 'invite' ? `आपको ${brand.name} में जोड़ा गया है। इस लिंक से अपना पासवर्ड चुनें। यह 3 दिन तक, एक बार काम करता है।` : 'इस लिंक से नया पासवर्ड चुनें। यह 1 घंटे तक, एक बार काम करता है। अगर आपने इसे नहीं माँगा, तो इस ईमेल को अनदेखा करें।';
  return {
    to,
    subject: kind === 'invite' ? `Your ${brand.name} account | आपका ${brand.name} खाता` : `New ${brand.name} password | नया ${brand.name} पासवर्ड`,
    text: `${name},\n\n${en}\n\n${hi}\n\n${link}\n`,
  };
}
