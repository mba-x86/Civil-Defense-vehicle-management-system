import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { STAGES, buildAlerts, daysInWorkshop, formatDate, plural, todayISO } from '@/lib/domain';
import { getFleet, getOpenOrders, getStations } from '@/lib/queries';

export const metadata = { title: 'لوحة التحكم' };

export default async function Dashboard() {
  const [fleet, orders, stations] = await Promise.all([getFleet(), getOpenOrders(), getStations()]);
  const today = todayISO();
  const alerts = buildAlerts(fleet, today);
  const n = (s: string) => fleet.filter(v => v.status === s).length;
  const total = fleet.length;
  const ready = n('ready'), maint = n('maintenance'), out = n('out_of_service');
  const pct = (x: number) => (total ? Math.round((x / total) * 100) : 0);

  const kpis = [
    { label: 'إجمالي المركبات', v: total, href: '/vehicles', icon: 'truck' as const, bg: '#E4ECFD', fg: 'var(--info)' },
    { label: 'جاهزة للخدمة', v: ready, href: '/vehicles?status=ready', icon: 'check' as const, bg: '#E3F5EC', fg: 'var(--ok)' },
    { label: 'في الصيانة', v: maint, href: '/maintenance', icon: 'wrench' as const, bg: '#FBF0D5', fg: 'var(--warn)' },
    { label: 'خارج الخدمة', v: out, href: '/vehicles?status=out_of_service', icon: 'ban' as const, bg: '#FBE6E8', fg: 'var(--bad)' },
    { label: 'تنبيهات مفتوحة', v: alerts.length, href: '#alerts', icon: 'bell' as const, bg: '#FBE6E8', fg: 'var(--bad)' },
  ];

  return (
    <>
      <div className="ph">
        <div>
          <h1>لوحة التحكم</h1>
          <p className="sub">جاهزية الأسطول وتنبيهات الوثائق والصيانة · <bdi>{formatDate(today)}</bdi></p>
        </div>
        <div className="acts">
          <Link className="btn btn-s" href="/vehicles/new"><Icon name="plus" />إضافة مركبة</Link>
          <Link className="btn btn-p" href="/maintenance/new"><Icon name="wrench" />إرسال مركبة للصيانة</Link>
        </div>
      </div>

      <section className="kpis" aria-label="مؤشرات الأسطول">
        {kpis.map(k => (
          <Link key={k.label} href={k.href} className="card kpi">
            <span className="kpi-l"><span className="kpi-ic" style={{ background: k.bg, color: k.fg }}><Icon name={k.icon} size={16} /></span>{k.label}</span>
            <span className="kpi-v">{k.v}</span>
          </Link>
        ))}
      </section>

      {total > 0 && (
        <section className="card pad stack" aria-label="جاهزية الأسطول">
          <div className="acts" style={{ justifyContent: 'space-between' }}>
            <h2>جاهزية الأسطول</h2><strong>{pct(ready)}%</strong>
          </div>
          <div className="segbar" role="img" aria-label={`${ready} جاهزة، ${maint} في الصيانة، ${out} خارج الخدمة`}>
            {ready > 0 && <span style={{ flex: ready, background: 'var(--ok)' }} />}
            {maint > 0 && <span style={{ flex: maint, background: '#BF8300' }} />}
            {out > 0 && <span style={{ flex: out, background: 'var(--bad)' }} />}
          </div>
          <ul className="legend">
            <li><span className="sw" style={{ background: 'var(--ok)' }} />جاهزة <strong>{ready}</strong></li>
            <li><span className="sw" style={{ background: '#BF8300' }} />في الصيانة <strong>{maint}</strong></li>
            <li><span className="sw" style={{ background: 'var(--bad)' }} />خارج الخدمة <strong>{out}</strong></li>
          </ul>
        </section>
      )}

      <div className="row">
        <section id="alerts" className="card" style={{ flex: '1 1 420px' }} aria-labelledby="h-alerts">
          <div className="card-h"><h2 id="h-alerts">التنبيهات</h2><Badge cls={alerts.length ? 'b-bad' : 'b-ok'}>{alerts.length} مفتوحة</Badge></div>
          {alerts.length === 0 ? (
            <div className="empty"><Icon name="check" size={28} /><strong>لا توجد تنبيهات</strong><span className="xs">الوثائق سارية ولا صيانة متأخرة.</span></div>
          ) : (
            <ul className="list">
              {alerts.slice(0, 10).map(a => (
                <li key={a.vehicleId + a.kind} className="li">
                  <div className="li-m">
                    <Link className="li-t" href={`/vehicles/${a.vehicleId}`}><bdi>{a.code}</bdi></Link>
                    <span className="sub">{a.text}</span>
                  </div>
                  <Badge cls={a.level === 'expired' ? 'b-bad' : 'b-warn'} icon={a.level === 'expired' ? 'ban' : 'clock'}>{a.level === 'expired' ? 'حرج' : 'قريباً'}</Badge>
                </li>
              ))}
            </ul>
          )}
          {alerts.length > 10 && <div className="pager"><span className="sub">يُعرض 10 من {alerts.length}</span></div>}
        </section>

        <section className="card" style={{ flex: '1 1 420px' }} aria-labelledby="h-maint">
          <div className="card-h"><h2 id="h-maint">قيد الصيانة</h2><Link href="/maintenance">عرض الكل</Link></div>
          {orders.length === 0 ? (
            <div className="empty"><Icon name="wrench" size={28} /><strong>لا مركبات في الصيانة</strong></div>
          ) : (
            <ul className="list">
              {orders.slice(0, 8).map(o => {
                const late = !!o.expected_date && o.expected_date < today;
                return (
                  <li key={o.id} className="li">
                    <div className="li-m">
                      <Link className="li-t" href={`/vehicles/${o.vehicle_id}`}><bdi>{o.vehicles?.code}</bdi></Link>
                      <span className="sub">{STAGES[o.stage - 1]} · منذ {plural(daysInWorkshop(o.started_at))}</span>
                      <div className="mini">
                        <span className="segs" role="img" aria-label={`المرحلة ${o.stage} من 5`}>
                          {STAGES.map((_, i) => <span key={i} className="sg" style={{ background: i < o.stage ? '#BF8300' : 'var(--bd)' }} />)}
                        </span>
                        {late && <span className="late-t xs">متأخرة عن الموعد</span>}
                      </div>
                    </div>
                    <Link className="btn btn-s" href="/maintenance">متابعة</Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="h-st">
        <div className="card-h"><h2 id="h-st">الجاهزية حسب المركز</h2><Link href="/stations">إدارة المراكز</Link></div>
        {stations.length === 0 ? (
          <div className="empty"><Icon name="pin" size={28} /><strong>لم تُضف مراكز بعد</strong><Link className="btn btn-p" href="/stations">إضافة مركز</Link></div>
        ) : (
          <div className="scroll"><div className="t-stn" role="table" aria-labelledby="h-st">
            <div className="tr th" role="row"><span role="columnheader">المركز</span><span role="columnheader">المركبات</span><span role="columnheader">جاهزة</span><span role="columnheader">غير جاهزة</span><span role="columnheader">الجاهزية</span></div>
            {stations.map(st => {
              const vs = fleet.filter(v => v.station_id === st.id);
              const r = vs.filter(v => v.status === 'ready').length;
              const p = vs.length ? Math.round((r / vs.length) * 100) : 0;
              return (
                <div key={st.id} className="tr" role="row">
                  <span role="cell"><strong>{st.name}</strong></span><span role="cell">{vs.length}</span><span role="cell">{r}</span><span role="cell">{vs.length - r}</span>
                  <span role="cell" className="acts">{vs.length ? <><span className="bar" style={{ width: 90 }}><span style={{ width: `${p}%`, background: p >= 70 ? 'var(--ok)' : p >= 40 ? '#BF8300' : 'var(--bad)' }} /></span><span className="xs">{p}%</span></> : <span className="xs">—</span>}</span>
                </div>
              );
            })}
          </div></div>
        )}
      </section>
    </>
  );
}
