'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export const SETTINGS = [
  { href: '/settings', label: 'نظرة عامة' },
  { href: '/types', label: 'أنواع المركبات' },
  { href: '/stations', label: 'الوحدات والمراكز' },
  { href: '/workshops', label: 'الورشات' },
  { href: '/users', label: 'المستخدمون والصلاحيات' },
] as const;

/** One «الإعدادات» destination; its sections are tabs instead of a sidebar category. */
export function SettingsTabs() {
  const path = usePathname();
  return (
    <div className="set-h">
      <span className="set-t">الإعدادات</span>
      <nav className="vtabs set-tabs" aria-label="أقسام الإعدادات">
        {SETTINGS.map(t => {
          const on = path === t.href || path.startsWith(t.href + '/');
          return <Link key={t.href} href={t.href} className={`vtab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>{t.label}</Link>;
        })}
      </nav>
    </div>
  );
}
