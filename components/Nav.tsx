'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/Icon';

const GROUPS: { title: string; items: { href: string; label: string; icon: IconName }[] }[] = [
  { title: 'نظرة عامة', items: [{ href: '/', label: 'لوحة التحكم', icon: 'dashboard' }, { href: '/reports', label: 'التقارير', icon: 'report' }] },
  {
    title: 'الأسطول',
    items: [
      { href: '/vehicles', label: 'المركبات', icon: 'truck' },
      { href: '/vehicles/new', label: 'إضافة مركبة', icon: 'plus' },
    ],
  },
  {
    title: 'المراسلات',
    items: [
      { href: '/letters', label: 'الكتب والمراسلات', icon: 'mail' },
      { href: '/letters/new', label: 'كتاب جديد', icon: 'plus' },
    ],
  },
  {
    title: 'الصيانة',
    items: [
      { href: '/maintenance', label: 'الصيانة الجارية', icon: 'wrench' },
      { href: '/maintenance/new', label: 'إرسال للصيانة', icon: 'out' },
    ],
  },
  {
    title: 'البيانات الأساسية',
    items: [
      { href: '/types', label: 'أنواع المركبات', icon: 'layers' },
      { href: '/stations', label: 'المراكز', icon: 'pin' },
    ],
  },
];

export function Nav() {
  const path = usePathname();
  const all = GROUPS.flatMap(g => g.items.map(i => i.href));
  // Longest matching href wins so /vehicles/new does not also light up /vehicles.
  const active = all.filter(h => (h === '/' ? path === '/' : path === h || path.startsWith(h + '/'))).sort((a, b) => b.length - a.length)[0];
  return (
    <nav className="nav" aria-label="القائمة الرئيسية">
      {GROUPS.map(g => (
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
