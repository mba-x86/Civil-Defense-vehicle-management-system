'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from '@/components/Icon';

/** Settings is one hub page; each section links back to it (no tab strip to scroll on phones). */
export function SettingsTabs() {
  const path = usePathname();
  if (path === '/settings') return null;
  return <Link href="/settings" className="set-back"><Icon name="chevron" size={16} />الإعدادات</Link>;
}
