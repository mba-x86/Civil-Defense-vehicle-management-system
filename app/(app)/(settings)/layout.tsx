import { SettingsTabs } from '@/components/SettingsTabs';
import { requireAdmin } from '@/lib/auth';

/** Reference data and accounts: system admin only, grouped under one «الإعدادات» page with tabs. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <><SettingsTabs />{children}</>;
}
