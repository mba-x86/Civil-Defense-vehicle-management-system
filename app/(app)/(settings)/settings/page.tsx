import Link from 'next/link';
import { Icon, type IconName } from '@/components/Icon';
import { getAudit, getStations, getTypes, getWorkshops, listUsers } from '@/lib/queries';

export const metadata = { title: 'الإعدادات' };

export default async function SettingsPage() {
  const [types, stations, workshops, list, audit] = await Promise.all([getTypes(), getStations(), getWorkshops(), listUsers(), getAudit({ page: 1 })]);
  const managed = new Set(list.filter(u => u.role === 'unit_manager').map(u => u.station_id));
  const cards: { href: string; icon: IconName; title: string; n: number; unit: string; desc: string; warn?: string }[] = [
    { href: '/types', icon: 'layers', title: 'أنواع المركبات', n: types.length, unit: 'نوع', desc: 'تصنيفات الأسطول المستخدمة في الإضافة والتقارير.' },
    { href: '/stations', icon: 'pin', title: 'الوحدات والمراكز', n: stations.length, unit: 'وحدة', desc: 'الوحدات التي تتبع لها المركبات ومدراؤها.' },
    { href: '/workshops', icon: 'wrench', title: 'الورشات', n: workshops.length, unit: 'ورشة', desc: 'دليل الورشات بأرقام الهواتف والعناوين.' },
    { href: '/users', icon: 'users', title: 'المستخدمون والصلاحيات', n: list.length, unit: 'حساب', desc: 'مدير النظام ومدراء الوحدات.',
      warn: stations.some(s => !managed.has(s.id)) ? `${stations.filter(s => !managed.has(s.id)).length} وحدات بلا مدير` : undefined },
    { href: '/audit', icon: 'report', title: 'سجل التدقيق', n: audit.total, unit: 'حدث', desc: 'من فعل ماذا ومتى، مع القيمة السابقة والجديدة. للقراءة فقط.' },
  ];
  return (
    <>
    <div className="ph"><div><h1>الإعدادات</h1><p className="sub">البيانات المرجعية والحسابات. متاحة لمدير النظام فقط.</p></div></div>
    <ul className="set-grid">
      {cards.map(c => (
        <li key={c.href}>
          <Link href={c.href} className="card set-c">
            <span className="set-ic"><Icon name={c.icon} size={20} /></span>
            <span className="set-b">
              <strong>{c.title}</strong>
              <span className="sub">{c.desc}</span>
              <span className="xs"><b>{c.n}</b> {c.unit}{c.warn && <span className="dt-warn"> · {c.warn}</span>}</span>
            </span>
            <Icon name="chevron" size={18} />
          </Link>
        </li>
      ))}
    </ul>
    </>
  );
}
