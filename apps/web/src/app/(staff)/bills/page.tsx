import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { formatRupees } from '@carecrew/agents';
import { istDateKey } from '@carecrew/core';
import { BillDesk } from '@carecrew/office';
import { ActionButton, ActionForm, ConfirmButton } from '@/components/actions';
import { Allowed, Badge, Empty, Field, Fold, LatestOnly, PageTitle } from '@/components/page-parts';
import { PatientPicker } from '@/components/patient-picker';
import { Time } from '@/components/time';
import { addBill, payBill, remindBill, setClaim } from '@/server/desk-actions';
import { getRuntime } from '@/server/runtime';
import { getDesk } from '@/server/staff';

const CLAIMS = ['none', 'submitted', 'approved', 'rejected'] as const;

export default async function BillsPage() {
  const [{ clock }, t] = await Promise.all([getRuntime(), getTranslations()]);
  const now = clock.now();
  return (
    <>
      <PageTitle title={t('nav.bills')} intro={t('bills.intro')} />
      <Allowed permission="billing.manage">
        {async () => {
          const desk = await getDesk(BillDesk);
          const [bills, prices, discounts] = await Promise.all([desk.list(), desk.prices(), desk.discountsWaiting()]);
          const due = bills.filter((bill) => bill.status === 'due');
          const settled = bills.filter((bill) => bill.status !== 'due');
          return (
            <>
              <dl className="mb-5 grid gap-3 sm:grid-cols-3">
                {[
                  { label: t('bills.total'), value: formatRupees(due.reduce((sum, bill) => sum + bill.amountPaise, 0)) },
                  { label: t('bills.open'), value: due.length },
                  { label: t('bills.discounts'), value: discounts },
                ].map((item) => (
                  <div key={item.label} className="card flex flex-col-reverse justify-end">
                    <dt className="text-muted mt-1 text-sm">{item.label}</dt>
                    <dd className="text-2xl font-semibold">{item.value}</dd>
                  </div>
                ))}
              </dl>
              <Fold title={t('bills.add')}>
                <ActionForm submit={t('bills.addSubmit')} run={addBill}>
                  <PatientPicker />
                  <Field label={t('bills.description')} hint={t('bills.descriptionHint')}>
                    <input name="description" className="field" required maxLength={200} />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={t('bills.amount')}>
                      <input name="amount" type="number" inputMode="decimal" className="field" required min={1} step="0.01" />
                    </Field>
                    <Field label={t('bills.due')}>
                      <input name="date" type="date" className="field" required defaultValue={istDateKey(now)} />
                    </Field>
                  </div>
                </ActionForm>
              </Fold>
              <Fold title={t('bills.prices')}>
                <dl className="divide-border divide-y text-sm">
                  {prices.map((price) => (
                    <div key={price.id} className="flex justify-between gap-4 py-2">
                      <dt>{price.title}</dt>
                      <dd className="font-medium">{formatRupees(price.pricePaise)}</dd>
                    </div>
                  ))}
                </dl>
              </Fold>
              {bills.length === 0 && <Empty>{t('bills.none')}</Empty>}
              {[
                { title: t('bills.open'), items: due },
                { title: t('bills.settled'), items: settled },
              ]
                .filter((group) => group.items.length > 0)
                .map((group) => (
                  <section key={group.title} className="mb-7">
                    <h2 className="mb-3 text-xl font-semibold">{group.title}</h2>
                    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {group.items.map((bill) => {
                        const isLate = bill.status === 'due' && bill.dueAt < now.toISOString();
                        return (
                          <li key={bill.id} className="card">
                            <div className="flex items-start justify-between gap-2">
                              <Link href={`/patients/${bill.patient.id}`} className="hover:text-primary font-medium">
                                {bill.patient.name}
                              </Link>
                              <span className="font-serif text-xl font-semibold">{formatRupees(bill.amountPaise)}</span>
                            </div>
                            <p className="text-sm">{bill.description}</p>
                            <p className="mt-1 flex flex-wrap items-center gap-2">
                              <Badge tone={bill.status === 'paid' ? 'good' : isLate ? 'wait' : 'plain'}>{t(isLate ? 'bills.late' : `bills.${bill.status}`)}</Badge>
                              <Time at={bill.dueAt} dateOnly />
                              {bill.remindersSent > 0 && <span className="text-muted text-xs">{t('bills.reminders', { count: bill.remindersSent })}</span>}
                            </p>
                            {bill.status === 'due' && (
                              <div className="mt-3 flex flex-wrap items-start gap-2">
                                <ActionButton label={t('bills.remind')} run={remindBill.bind(null, bill.id)} />
                                <ConfirmButton label={t('bills.markPaid')} question={t('bills.markPaidSure', { amount: formatRupees(bill.amountPaise) })} confirm={t('bills.markPaid')} run={payBill.bind(null, bill.id)} />
                              </div>
                            )}
                            <details className="mt-2">
                              <summary className="text-muted min-h-11 cursor-pointer py-3 text-sm">
                                {t('bills.claim')}: {t(`bills.claim_${bill.claimStatus}`)}
                              </summary>
                              <ActionForm submit={t('bills.claimSave')} run={setClaim.bind(null, bill.id)} keep>
                                <Field label={t('bills.claim')}>
                                  <select name="claim" className="field" defaultValue={bill.claimStatus}>
                                    {CLAIMS.map((claim) => (
                                      <option key={claim} value={claim}>
                                        {t(`bills.claim_${claim}`)}
                                      </option>
                                    ))}
                                  </select>
                                </Field>
                              </ActionForm>
                            </details>
                          </li>
                        );
                      })}
                    </ul>
                    {group.items === settled && <LatestOnly shown={settled.length} />}
                  </section>
                ))}
            </>
          );
        }}
      </Allowed>
    </>
  );
}
