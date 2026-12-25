import { Allowed } from '@/components/page-parts';
import { StaffSection } from '@/components/sections/staff';

export default function StaffSettingsPage() {
  return <Allowed permission="staff.manage">{() => Promise.resolve(<StaffSection />)}</Allowed>;
}
