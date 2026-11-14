import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { Nav } from '@/components/Nav';
import { signOut } from '@/lib/actions';
import { buildAlerts, todayISO } from '@/lib/domain';
import { getFleet } from '@/lib/queries';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const alerts = buildAlerts(await getFleet(), todayISO());
  const critical = alerts.filter(a => a.level === 'expired').length;
  return (
    <div className="app">
      <aside className="sb">
        <div className="brand">
          <span className="brand-m" aria-hidden="true"><Icon name="shield" size={20} /></span>
          <div><b>الدفاع المدني الفلسطيني</b><span>إدارة صيانة المركبات</span></div>
        </div>
        <Nav />
        <form action={signOut} className="sb-f"><button className="btn btn-s" type="submit">تسجيل الخروج</button></form>
      </aside>
      <div className="main">
        <div className="topbar">
          <span className="grow" />
          <Link className="btn btn-s" href="/#alerts" aria-label={`التنبيهات: ${alerts.length} مفتوحة، منها ${critical} حرجة`}>
            <Icon name="bell" /><span>{alerts.length}</span>
            {critical > 0 && <Badge cls="b-bad">{critical} حرجة</Badge>}
          </Link>
        </div>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
