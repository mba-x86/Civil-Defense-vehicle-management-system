'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/Icon';

const TABS: { href: string; label: string; icon: IconName; admin?: true }[] = [
  { href: '/', label: 'الرئيسية', icon: 'dashboard' },
  { href: '/vehicles', label: 'المركبات', icon: 'truck' },
  { href: '/letters', label: 'المراسلات', icon: 'mail', admin: true },
  { href: '/maintenance', label: 'الصيانة', icon: 'wrench', admin: true },
  { href: '/reports', label: 'التقارير', icon: 'report' },
  { href: '/stations', label: 'المراكز', icon: 'pin', admin: true },
];

/** Phone-only bottom navigation; the sidebar is hidden below 900px. */
export function TabBar({ admin }: { admin: boolean }) {
  const path = usePathname();
  const tabs = TABS.filter(t => admin || !t.admin);
  const active = tabs.find(t => (t.href === '/' ? path === '/' : path === t.href || path.startsWith(t.href + '/')))?.href;
  // /maintenance/new belongs to the maintenance tab, /vehicles/new to vehicles.
  return (
    <nav className="tabbar" aria-label="التنقل السريع">
      {tabs.map(t => (
        <Link key={t.href} href={t.href} className={`tab${t.href === active ? ' on' : ''}`} aria-current={t.href === active ? 'page' : undefined}>
          <Icon name={t.icon} size={22} /><span>{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}
