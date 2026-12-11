'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from '@/components/Icon';

const SECTION: Record<string, string> = { types: 'أنواع المركبات', stations: 'الوحدات والمراكز', workshops: 'الورشات', audit: 'سجل التدقيق', users: 'المستخدمون والصلاحيات' };

/** Settings is one hub page; each section links back to it (no tab strip to scroll on phones). */
export function SettingsTabs() {
  const path = usePathname();
  if (path === '/settings') return null;
  // A detail page (/workshops/<id>, /users/<id>) goes back to its section; a section goes back to the hub.
  const seg = path.split('/').filter(Boolean);
  const [href, label] = seg.length > 1 ? [`/${seg[0]}`, SECTION[seg[0]] ?? 'رجوع'] : ['/settings', 'الإعدادات'];
  return <Link href={href} className="set-back"><Icon name="chevron" size={16} />{label}</Link>;
}
