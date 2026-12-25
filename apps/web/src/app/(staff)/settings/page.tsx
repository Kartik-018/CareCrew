import { Allowed } from '@/components/page-parts';
import { ClinicSection } from '@/components/sections/clinic';

export default function ClinicSettingsPage() {
  return <Allowed permission="clinic.manage">{() => Promise.resolve(<ClinicSection />)}</Allowed>;
}
