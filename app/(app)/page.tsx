import Link from 'next/link';
import { Hero } from '@/components/dashboard/Hero';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { KIND_LABEL, PRIORITY_LABEL, STAGES, WARN_DAYS, buildAlerts, daysSince, docLevel, groupAlerts, daysInWorkshop, fleetStats, formatDate, plural, stationLabels, todayISO } from '@/lib/domain';
import { getFleet, getLetters, getOpenOrders, getStations } from '@/lib/queries';
import { getMe } from '@/lib/auth';
import type { VehicleRow } from '@/lib/types';
import { getServerStatus, serverWarnings } from '@/lib/serverStatus';

export const metadata = { title: 'لوحة التحكم' };

export default async function Dashboard() {
  const me = await getMe();
  const admin = me?.role === 'admin';
  const [fleet, orders, letters, stations] = await Promise.all([getFleet(), admin ? getOpenOrders() : [], admin ? getLetters() : [], getStations()]);
  const backupNotes = admin ? serverWarnings(await getServerStatus()) : [];
  const unit = me?.role === 'unit_manager' ? stations.find(s => s.id === me.stationId)?.name : null;
  const pending = letters.filter(l => l.status === 'pending').sort((a, b) => a.letter_date.localeCompare(b.letter_date));
  const today = todayISO();
  const alerts = buildAlerts(fleet, today);
  const groups = groupAlerts(alerts);
  const critical = groups.filter(g => g.level === 'expired').length;
  const late = orders.filter(o => o.expected_date && o.expected_date < today).length;
  const byId = new Map(fleet.map(v => [v.id, v]));
  // «وحدة دعم وإسناد الجنوب» → «الجنوب»: the shared words add nothing on every row.
  const unitLabel = stationLabels(stations.map(s => s.name));
  const isLate = (o: (typeof orders)[number]) => !!o.expected_date && o.expected_date < today;
  const maintRows = [...orders].sort((a, b) => Number(isLate(b)) - Number(isLate(a)) || a.started_at.localeCompare(b.started_at));
  const docSummary = (['insurance', 'license', 'service'] as const).map(k => ({
    k, label: k === 'insurance' ? 'التأمين' : k === 'license' ? 'الترخيص' : 'الصيانة الدورية',
    expired: alerts.filter(a => a.kind === k && a.level === 'expired').length,
    soon: alerts.filter(a => a.kind === k && a.level === 'soon').length,
  }));
  const typeGroups = new Map<string, { status: VehicleRow['status']; running: boolean }[]>();
  for (const v of fleet) {
    const name = v.vehicle_types?.name ?? '—';
    typeGroups.set(name, [...(typeGroups.get(name) ?? []), { status: v.status, running: v.is_running }]);
  }
  const byType = [...typeGroups].map(([name, vs]) => { const s = fleetStats(vs); return { name, n: s.total, r: s.ready, m: s.maint, o: s.out }; })
    .sort((a, b) => a.r / a.n - b.r / b.n || b.n - a.n);

  return (
    <>
      {backupNotes.length > 0 && (
        <div className="callout c-warn" role="status"><div><h3>تنبيه خادم النظام</h3>{backupNotes.map(n => <p key={n} className="sub">{n}</p>)}</div></div>
      )}
      <Hero today={formatDate(today)} unit={unit} canSend={admin}
        vehicles={fleet.map(v => ({ status: v.status, running: v.is_running }))}
        pendingLetters={pending.length} outgoingLetters={letters.filter(l => l.direction === 'out').length}
        oldestWait={pending.length ? daysSince(pending[0].letter_date, today) : null} lateOrders={late} />

      <div className={`dash${admin ? '' : ' dash-unit'}`}>
        {admin && (
        <section className="card panel d-maint" aria-labelledby="h-maint">
          <div className="card-h">
            <h2 id="h-maint">الصيانة الجارية</h2>
            <span className="acts">
              {late > 0 && <Badge cls="b-bad">{late} متأخرة</Badge>}
              <Badge cls="b-neu">{orders.length} أمر</Badge>
              <Link href="/maintenance" className="xs">إدارة الصيانة</Link>
            </span>
          </div>
          {orders.length === 0 ? (
            <p className="empty-s"><Icon name="check" size={18} />لا مركبات في الصيانة حالياً.</p>
          ) : (
            <div className="dt-wrap">
              <table className="dt">
                <thead><tr><th>المركبة</th><th>نوع العمل</th><th>المرحلة</th><th>الورشة</th><th className="num">المدة</th><th>الموعد المتوقع</th><th>التشغيل</th></tr></thead>
                <tbody>
                  {maintRows.map(o => {
                    const isLate = !!o.expected_date && o.expected_date < today;
                    return (
                      <tr key={o.id}>
                        <td data-l="المركبة"><Link href={`/vehicles/${o.vehicle_id}`} className="code">{o.vehicles?.code}</Link><span className="dt-sub">{o.vehicles?.vehicle_types?.name} · {o.vehicles?.stations?.name?.replace(/^مركز\s+/, '')}</span></td>
                        <td data-l="نوع العمل">{KIND_LABEL[o.kind]}{o.priority !== 'normal' && <span className={`dt-pr pr-${o.priority}`}>{PRIORITY_LABEL[o.priority]}</span>}</td>
                        <td data-l="المرحلة"><span className="dt-stage"><span className="segs" role="img" aria-label={`المرحلة ${o.stage} من 5`}>{STAGES.map((_, i) => <span key={i} className={`sg${i < o.stage ? ' on' : ''}`} />)}</span>{STAGES[o.stage - 1]}</span></td>
                        <td data-l="الورشة">{o.workshop_id ? <Link href={`/workshops/${o.workshop_id}`}>{o.workshops?.name ?? o.workshop}</Link> : o.workshop ?? <span className="dt-none">—</span>}{o.workshops && <span className="dt-sub"><bdi dir="ltr">{o.workshops.phone}</bdi></span>}</td>
                        <td data-l="المدة" className="num">{plural(daysInWorkshop(o.started_at))}</td>
                        <td data-l="الموعد المتوقع">{o.expected_date ? <span className={isLate ? 'dt-bad' : undefined}><bdi>{formatDate(o.expected_date)}</bdi>{isLate && ' · متأخرة'}</span> : <span className="dt-none">غير محدد</span>}</td>
                        <td data-l="التشغيل">{o.running ? <span className="run run-on">عاملة</span> : <span className="dt-none">متوقفة</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        )}

        <section id="alerts" className="card panel d-docs" aria-labelledby="h-docs">
          <div className="card-h">
            <h2 id="h-docs">الوثائق والمواعيد</h2>
            <span className="acts">{critical > 0 && <Badge cls="b-bad">{critical} حرجة</Badge>}<Badge cls="b-neu">{groups.length} {groups.length === 1 ? 'مركبة' : 'مركبات'}</Badge></span>
          </div>
          <ul className="dsum" aria-label="ملخص الوثائق">
            {docSummary.map(d => (
              <li key={d.k}><span className="dsum-l">{d.label}</span>
                <span className="dsum-v"><b className={d.expired ? 'dt-bad' : undefined}>{d.expired}</b> {d.k === 'service' ? 'متأخرة' : 'منتهية'}</span>
                <span className="dsum-v"><b className={d.soon ? 'dt-warn' : undefined}>{d.soon}</b> خلال {WARN_DAYS} يوماً</span></li>
            ))}
          </ul>
          {groups.length === 0 ? (
            <p className="empty-s"><Icon name="check" size={18} />كل الوثائق سارية ولا صيانة دورية مستحقة.</p>
          ) : (
            <>
            <ul className="apop-l m-only">
              {groups.slice(0, 6).map(g => (
                <li key={g.vehicleId}>
                  <Link href={`/vehicles/${g.vehicleId}`} className={`apop-i lv-${g.level}`}>
                    <bdi className="code">{g.code}</bdi>
                    <span className="apop-t">{g.items.map(i => <span key={i.kind} className={i.level === 'expired' ? 'dt-bad' : 'dt-warn'}>{i.short}</span>)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {groups.length > 6 && <div className="apop-f m-only"><Link href="/reports" className="xs">التقارير</Link><span className="xs">و{groups.length - 6} مركبات أخرى في جرس التنبيهات</span></div>}
            <div className="dt-wrap scroll-y d-only">
              <table className="dt dt-docs">
                <thead><tr><th>المركبة</th><th>التأمين</th><th>الترخيص</th><th>الصيانة الدورية</th></tr></thead>
                <tbody>
                  {groups.map(g => {
                    const v = byId.get(g.vehicleId);
                    // One chip per document: how far from the deadline (colour = expired / due soon), and the date itself underneath.
                    const cell = (iso: string | null | undefined, service = false) => {
                      const d = docLevel(iso ?? null, today);
                      if (d.level === 'none') return <span className="dt-none">غير مسجّل</span>;
                      if (d.level === 'ok') return <span className="dc dc-ok">ساري<small><bdi>{formatDate(iso ?? null)}</bdi></small></span>;
                      const txt = d.level === 'expired' ? (d.days === 0 ? 'انتهى اليوم' : `منذ ${plural(d.days!)}`) : d.days === 0 ? 'اليوم' : `خلال ${plural(d.days!)}`;
                      const what = d.level === 'expired' ? (service ? 'متأخرة' : 'منتهٍ') : (service ? 'مستحقة' : 'ينتهي');
                      return <span className={`dc dc-${d.level}`} title={`${what} ${txt}`}><b>{txt}</b><small><bdi>{formatDate(iso ?? null)}</bdi></small></span>;
                    };
                    return (
                      <tr key={g.vehicleId}>
                        <td data-l="المركبة"><Link href={`/vehicles/${g.vehicleId}`} className="code">{g.code}</Link><span className="dt-sub" title={v?.stations?.name}>{unitLabel.get(v?.stations?.name ?? '') ?? v?.stations?.name}</span></td>
                        <td data-l="التأمين">{cell(v?.insurance_expiry)}</td>
                        <td data-l="الترخيص">{cell(v?.license_expiry)}</td>
                        <td data-l="الصيانة الدورية">{v?.status === 'maintenance' ? <span className="dt-none">في الصيانة</span> : cell(v?.next_service_date, true)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </section>

        {admin && (
        <section className="card panel d-letters" aria-labelledby="h-letters">
          <div className="card-h">
            <h2 id="h-letters">كتب صادرة بانتظار الرد</h2>
            <span className="acts"><Badge cls={pending.length ? 'b-warn' : 'b-neu'}>{pending.length}</Badge><Link href="/letters?f=pending" className="xs">الكل</Link></span>
          </div>
          {pending.length === 0 ? (
            <p className="empty-s"><Icon name="check" size={18} />كل الكتب الصادرة تم الرد عليها.</p>
          ) : (
            <ul className="list scroll-y">
              {pending.slice(0, 8).map(l => {
                const d = daysSince(l.letter_date, today);
                return (
                  <li key={l.id}>
                    <Link className="li li-c age" href={`/letters/${l.id}`}>
                      <span className="li-m">
                        <span className="li-l">{l.subject}</span>
                        <span className="xs"><bdi className="code">{l.vehicles?.code}</bdi>{l.number ? <> · رقم <bdi dir="ltr">{l.number}</bdi></> : null}</span>
                      </span>
                      <span className="age-v">
                        <span className={`xs nw${d > 14 ? ' dt-bad' : d > 7 ? ' dt-warn' : ''}`}>{d === 0 ? 'اليوم' : plural(d)}</span>
                        <span className="age-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (d / 30) * 100)}%` }} className={d > 14 ? 'bad' : d > 7 ? 'warn' : ''} /></span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        )}

        <section className="card panel d-types" aria-labelledby="h-types">
          <div className="card-h"><h2 id="h-types">الجاهزية حسب نوع المركبة</h2>{admin && <Link href="/types" className="xs">الأنواع</Link>}</div>
          {byType.length === 0 ? <p className="empty-s"><Icon name="truck" size={18} />لا مركبات بعد.</p> : (
            <ul className="tbl">
              {byType.map(t => (
                <li key={t.name}>
                  <span className="tbl-n">{t.name}</span>
                  <span className="sbar" role="img" aria-label={`${t.r} جاهزة، ${t.m} في الصيانة، ${t.o} خارج الخدمة من ${t.n}`}>
                    <span style={{ flex: t.r, background: 'var(--st-ready)' }} /><span style={{ flex: t.m, background: 'var(--st-maint)' }} /><span style={{ flex: t.o, background: 'var(--st-out)' }} />
                  </span>
                  <span className="tbl-v"><b>{t.r}</b>/{t.n}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
