'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/Icon';

const MAIN: { href: string; label: string; icon: IconName }[] = [
  { href: '/', label: 'لوحة التحكم', icon: 'dashboard' },
  { href: '/vehicles', label: 'المركبات', icon: 'truck' },
  { href: '/letters', label: 'الكتب', icon: 'mail' },
  { href: '/maintenance', label: 'الصيانة', icon: 'wrench' },
];
const DATA: { href: string; label: string; icon: IconName }[] = [
  { href: '/types', label: 'أنواع المركبات', icon: 'layers' },
  { href: '/stations', label: 'المراكز', icon: 'pin' },
];

export function Nav() {
  const path = usePathname();
  const on = (h: string) => (h === '/' ? path === '/' : path === h || path.startsWith(h + '/'));
  const item = (i: { href: string; label: string; icon: IconName }) => (
    <Link key={i.href} href={i.href} title={i.label} className={`nav-i${on(i.href) ? ' on' : ''}`} aria-current={on(i.href) ? 'page' : undefined}>
      <Icon name={i.icon} /><span className="nav-l">{i.label}</span>
    </Link>
  );
  return (
    <nav className="nav" aria-label="القائمة الرئيسية">
      <div className="nav-g">{MAIN.map(item)}</div>
      <div className="nav-g nav-sep">{DATA.map(item)}</div>
    </nav>
  );
}
