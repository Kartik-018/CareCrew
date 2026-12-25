import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Simulator } from '@/components/simulator';
import { getRuntime } from '@/server/runtime';
import { currentStaff } from '@/server/staff';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('simulator'))('title') };
}

export default async function SimulatorPage() {
  await currentStaff();
  if (!(await getRuntime()).env.DEMO_MODE) notFound();
  return <Simulator />;
}
