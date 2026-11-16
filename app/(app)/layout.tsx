import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { Nav } from '@/components/Nav';
import { NavToggle } from '@/components/NavToggle';
import { TabBar } from '@/components/TabBar';
import { signOut } from '@/lib/actions';
import { buildAlerts, groupAlerts, todayISO } from '@/lib/domain';
import { getFleet, getStations } from '@/lib/queries';
import { ROLE_LABEL, getMe } from '@/lib/auth';
import { BRAND } from '@/lib/brand';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [fleet, me, stations] = await Promise.all([getFleet(), getMe(), getStations()]);
  const alerts = groupAlerts(buildAlerts(fleet, todayISO()));
  const unit = me?.role === 'unit_manager' ? stations.find(s => s.id === me.stationId)?.name : null;
  const critical = alerts.filter(a => a.level === 'expired').length;
  return (
    <div className="app">
      <aside className="sb" id="sidebar">
        <div className="brand">
          <img className="brand-logo" src="/logo.png" alt="" width={40} height={43} />
          <div className="brand-t"><b>{BRAND.title}</b><span>{BRAND.subtitle}</span></div>
        </div>
        <Nav admin={me?.role === 'admin'} />
        <form action={signOut} className="sb-f">
          {me && <p className="sb-me">{me.name ?? me.email}<span>{ROLE_LABEL[me.role]}{unit ? ` · ${unit}` : ''}</span></p>}
          <p className="credit nav-t"><span>{BRAND.credit.ar}</span><span dir="ltr" lang="en">{BRAND.credit.en}</span></p><button className="btn btn-s" type="submit" title="تسجيل الخروج"><Icon name="out" /><span className="nav-l">تسجيل الخروج</span></button></form>
      </aside>
      <div className="main">
        <div className="topbar">
          <NavToggle />
          <span className="mbrand"><img className="brand-logo" src="/logo.png" alt="" width={32} height={35} />{BRAND.title}</span>
          <span className="grow" />
          <Link className="btn btn-s" href="/#alerts" aria-label={`مركبات تحتاج انتباه: ${alerts.length}، منها ${critical} حرجة`}>
            <Icon name="bell" /><span>{alerts.length}</span>
            {critical > 0 && <Badge cls="b-bad">{critical} حرجة</Badge>}
          </Link>
          <form action={signOut} className="logout"><button className="btn btn-s btn-i" type="submit" aria-label="تسجيل الخروج"><Icon name="out" /></button></form>
        </div>
        <main className="content">{children}</main>
        <TabBar admin={me?.role === 'admin'} />
      </div>
    </div>
  );
}
