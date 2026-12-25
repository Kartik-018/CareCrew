import { Allowed } from '@/components/page-parts';
import { DoctorsSection } from '@/components/sections/doctors';

export default function DoctorSettingsPage() {
  return <Allowed permission="clinic.manage">{() => Promise.resolve(<DoctorsSection />)}</Allowed>;
}
