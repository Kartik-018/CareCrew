import { CircleCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { formatRupees } from '@carecrew/agents';
import { LinkEnded } from '@/components/link-ended';
import { PayButton } from '@/components/pay-button';
import { getRuntime } from '@/server/runtime';

export default async function PaymentPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, { links }, t] = await Promise.all([params, getRuntime(), getTranslations('pay')]);
  const bill = await links.payment(token);
  if (!bill || bill.status === 'cancelled') return <LinkEnded />;
  return (
    <div className="card py-10 text-center">
      <p className="text-muted">{bill.clinic}</p>
      <h1 className="mt-2 text-4xl font-semibold">{formatRupees(bill.amountPaise)}</h1>
      {bill.status === 'paid' ? (
        <p className="text-success mt-6 flex items-center justify-center gap-2 font-medium">
          <CircleCheck aria-hidden className="size-5" />
          {t('done')}
        </p>
      ) : bill.canPay ? (
        <PayButton token={token} />
      ) : (
        <p className="mt-6">
          {t('atClinic')}{' '}
          <a href={`tel:${bill.phone}`} className="text-link inline-flex min-h-11 items-center underline underline-offset-2">
            {bill.phone}
          </a>
        </p>
      )}
    </div>
  );
}
