'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/Icon';

// Destinations only; «new …» actions live on their pages and in the dashboard header.
export const GROUPS: { title: string; items: { href: string; label: string; icon: IconName; admin?: true; also?: string[] }[] }[] = [
  { title: 'الرئيسية', items: [
    { href: '/', label: 'لوحة التحكم', icon: 'dashboard' },
    { href: '/reports', label: 'التقارير', icon: 'report' },
  ] },
  { title: 'العمليات', items: [
    { href: '/vehicles', label: 'المركبات', icon: 'truck' },
    { href: '/maintenance', label: 'الصيانة', icon: 'wrench', admin: true },
    { href: '/letters', label: 'الكتب والمراسلات', icon: 'mail', admin: true },
  ] },
  { title: '', items: [
    { href: '/settings', label: 'الإعدادات', icon: 'settings', admin: true, also: ['/types', '/stations', '/workshops', '/users'] },
  ] },
];

export function Nav({ admin }: { admin: boolean }) {
  const path = usePathname();
  const groups = GROUPS.map(g => ({ ...g, items: g.items.filter(i => admin || !i.admin) })).filter(g => g.items.length > 0);
  const all = groups.flatMap(g => g.items.flatMap(i => [i.href, ...(i.also ?? [])]));
  const owner = (h: string) => groups.flatMap(g => g.items).find(i => i.href === h || i.also?.includes(h))?.href;
  // Longest matching href wins so /vehicles/new does not also light up /vehicles.
  const active = all.filter(h => (h === '/' ? path === '/' : path === h || path.startsWith(h + '/'))).sort((a, b) => b.length - a.length)[0];
  const activeItem = active ? owner(active) : undefined;
  return (
    <nav className="nav" aria-label="القائمة الرئيسية">
      {groups.map(g => (
        <div key={g.title} className="nav-g">
          {g.title && <span className="nav-t">{g.title}</span>}
          {g.items.map(i => (
            <Link key={i.href} href={i.href} title={i.label} className={`nav-i${i.href === activeItem ? ' on' : ''}`} aria-current={i.href === activeItem ? 'page' : undefined}>
              <Icon name={i.icon} /><span className="nav-l">{i.label}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
