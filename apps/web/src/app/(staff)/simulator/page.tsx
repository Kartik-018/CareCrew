import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Simulator } from '@/components/simulator';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('simulator'))('title') };
}

export default function SimulatorPage() {
  return <Simulator />;
}
