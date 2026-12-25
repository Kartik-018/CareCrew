import { getTranslations } from 'next-intl/server';
import { toIst } from '@carecrew/core';
import { BreachPlan } from '@/components/breach-plan';
import { Allowed } from '@/components/page-parts';
import { getRuntime } from '@/server/runtime';

export default async function BreachPage() {
  const [{ clock }, t] = await Promise.all([getRuntime(), getTranslations('privacy')]);
  const now = toIst(clock.now());
  const two = (value: number) => String(value).padStart(2, '0');
  return (
    <Allowed permission="privacy.manage">
      {() =>
        Promise.resolve(
          <>
            <p className="mb-4">{t('breachIntro')}</p>
            <BreachPlan now={`${now.year}-${two(now.month)}-${two(now.day)}T${two(now.hour)}:${two(now.minute)}`} />
          </>,
        )
      }
    </Allowed>
  );
}
