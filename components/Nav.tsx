'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/Icon';

// Destinations only; «new …» actions live on their pages and in the dashboard header.
export const GROUPS: { title: string; items: { href: string; label: string; icon: IconName; admin?: true }[] }[] = [
  { title: 'الرئيسية', items: [
    { href: '/', label: 'لوحة التحكم', icon: 'dashboard' },
    { href: '/reports', label: 'التقارير', icon: 'report' },
  ] },
  { title: 'العمليات', items: [
    { href: '/vehicles', label: 'المركبات', icon: 'truck' },
    { href: '/maintenance', label: 'الصيانة', icon: 'wrench', admin: true },
    { href: '/letters', label: 'الكتب والمراسلات', icon: 'mail', admin: true },
  ] },
  { title: 'الإعدادات', items: [
    { href: '/types', label: 'أنواع المركبات', icon: 'layers', admin: true },
    { href: '/stations', label: 'الوحدات والمراكز', icon: 'pin', admin: true },
    { href: '/workshops', label: 'الورشات', icon: 'wrench', admin: true },
    { href: '/users', label: 'المستخدمون والصلاحيات', icon: 'users', admin: true },
  ] },
];

export function Nav({ admin }: { admin: boolean }) {
  const path = usePathname();
  const groups = GROUPS.map(g => ({ ...g, items: g.items.filter(i => admin || !i.admin) })).filter(g => g.items.length > 0);
  const all = groups.flatMap(g => g.items.map(i => i.href));
  // Longest matching href wins so /vehicles/new does not also light up /vehicles.
  const active = all.filter(h => (h === '/' ? path === '/' : path === h || path.startsWith(h + '/'))).sort((a, b) => b.length - a.length)[0];
  return (
    <nav className="nav" aria-label="القائمة الرئيسية">
      {groups.map(g => (
        <div key={g.title} className="nav-g">
          <span className="nav-t">{g.title}</span>
          {g.items.map(i => (
            <Link key={i.href} href={i.href} title={i.label} className={`nav-i${i.href === active ? ' on' : ''}`} aria-current={i.href === active ? 'page' : undefined}>
              <Icon name={i.icon} /><span className="nav-l">{i.label}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
