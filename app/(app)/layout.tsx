import Link from 'next/link';
import { AlertsMenu } from '@/components/AlertsMenu';
import { Icon } from '@/components/Icon';
import { Nav } from '@/components/Nav';
import { NavToggle } from '@/components/NavToggle';
import { TabBar } from '@/components/TabBar';
import { signOut } from '@/lib/actions';
import { buildAlerts, groupAlerts, todayISO } from '@/lib/domain';
import { getFleet, getStations } from '@/lib/queries';
import { getMe, roleLabel } from '@/lib/auth';
import { BRAND } from '@/lib/brand';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [fleet, me, stations] = await Promise.all([getFleet(), getMe(), getStations()]);
  const alerts = groupAlerts(buildAlerts(fleet, todayISO()));
  const unit = me?.role === 'unit_manager' ? stations.find(s => s.id === me.stationId)?.name : null;
  return (
    <div className="app">
      <aside className="sb" id="sidebar">
        <div className="brand">
          <img className="brand-logo" src="/logo.png" alt="" width={40} height={43} />
          <div className="brand-t"><b>{BRAND.title}</b><span>{BRAND.subtitle}</span></div>
        </div>
        <Nav admin={me?.role === 'admin'} />
        <form action={signOut} className="sb-f">
          {me && <p className="sb-me">{me.name ?? me.email}<span>{roleLabel(me)}{unit ? ` · ${unit}` : ''}</span>{me.isMain && <Link href="/account" className="sb-pw">تغيير كلمة المرور</Link>}</p>}
          <p className="credit nav-t"><span>{BRAND.credit.ar}</span><span dir="ltr" lang="en">{BRAND.credit.en}</span></p><button className="btn btn-s" type="submit" title="تسجيل الخروج"><Icon name="out" /><span className="nav-l">تسجيل الخروج</span></button></form>
      </aside>
      <div className="main">
        <div className="topbar">
          <NavToggle />
          <Link href="/" className="mbrand" aria-label="الرئيسية">
            <img src="/logo.png" alt="" width={34} height={37} />
            <span><b>{unit ?? BRAND.title}</b><span>{BRAND.subtitle}</span></span>
          </Link>
          <span className="grow" />
          <AlertsMenu groups={alerts} />
        </div>
        <main className="content">{children}</main>
        <TabBar admin={me?.role === 'admin'} user={me?.name ?? me?.email ?? ''} role={me ? `${roleLabel(me)}${unit ? ` · ${unit}` : ''}` : ''} />
      </div>
    </div>
  );
}
