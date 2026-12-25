import { Phone } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

/** Calls the patient. Someone who hides their number on WhatsApp has to be asked for it in the chat. */
export async function CallLink({ phone, className }: { phone?: string; className: string }) {
  const t = await getTranslations();
  if (!phone) return <p className="text-muted self-center text-sm">{t('staff.noPhone')}</p>;
  return (
    <a href={`tel:${phone}`} className={className}>
      <Phone aria-hidden className="size-4" />
      {t('emergencies.call', { phone })}
    </a>
  );
}
