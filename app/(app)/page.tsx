import Link from 'next/link';
import { Icon } from '@/components/Icon';
import {
  KIND_LABEL, STAGES, buildAlerts, daysInWorkshop, daysSince, formatDate, plural, stationLabels, todayISO,
} from '@/lib/domain';
import { getFleet, getLetters, getOpenOrders, getStations } from '@/lib/queries';

export const metadata = { title: 'لوحة التحكم' };

type Task = { key: string; sev: 'bad' | 'warn'; rank: number; title: string; detail: string; code: string; href: string; action: string };

const DOC_LABEL = { insurance: 'التأمين', license: 'الترخيص', service: 'الصيانة الدورية' } as const;

export default async function Dashboard() {
  const [fleet, orders, stations, letters] = await Promise.all([getFleet(), getOpenOrders(), getStations(), getLetters()]);
  const today = todayISO();
  const total = fleet.length;
  const ready = fleet.filter(v => v.status === 'ready').length;
  const maint = fleet.filter(v => v.status === 'maintenance').length;
  const out = fleet.filter(v => v.status === 'out_of_service').length;
  const pct = total ? Math.round((ready / total) * 100) : 0;
  const isLate = (o: (typeof orders)[number]) => !!o.expected_date && o.expected_date < today;
  const late = orders.filter(isLate).length;
  const pending = letters.filter(l => l.status === 'pending');

  // One prioritized worklist: overdue first, then the nearest deadlines.
  const tasks: Task[] = [];
  for (const o of orders.filter(isLate)) {
    const d = daysSince(o.expected_date!, today);
    tasks.push({ key: `m-${o.id}`, sev: 'bad', rank: -1000 - d, title: `صيانة متأخرة ${d === 0 ? 'اليوم' : plural(d)} عن الموعد`, detail: `${STAGES[o.stage - 1]}${o.workshop ? ` · ${o.workshop}` : ''}`, code: o.vehicles?.code ?? '', href: '/maintenance', action: 'متابعة' });
  }
  for (const a of buildAlerts(fleet, today)) {
    const expired = a.level === 'expired';
    tasks.push({
      key: `d-${a.vehicleId}-${a.kind}`, sev: expired ? 'bad' : 'warn', rank: expired ? -500 - a.days : a.days,
      title: expired
        ? `${DOC_LABEL[a.kind]} ${a.kind === 'service' ? 'متأخرة' : 'منتهٍ'} منذ ${plural(a.days)}`
        : `${DOC_LABEL[a.kind]} ${a.kind === 'service' ? 'مستحقة' : 'ينتهي'} ${a.days === 0 ? 'اليوم' : `خلال ${plural(a.days)}`}`,
      detail: a.kind === 'service' ? 'إرسال المركبة للصيانة الدورية' : 'تجديد الوثيقة وتحديث التاريخ',
      code: a.code, href: a.kind === 'service' ? `/maintenance/new?vehicle=${a.vehicleId}` : `/vehicles/${a.vehicleId}/edit`,
      action: a.kind === 'service' ? 'إرسال للصيانة' : 'تحديث',
    });
  }
  for (const l of pending) {
    const d = daysSince(l.letter_date, today);
    if (d < 7) continue;
    tasks.push({ key: `l-${l.id}`, sev: d > 14 ? 'bad' : 'warn', rank: d > 14 ? -300 - d : 30 - d, title: `كتاب بلا رد منذ ${plural(d)}`, detail: l.subject, code: l.vehicles?.code ?? '', href: `/letters/${l.id}`, action: 'فتح الكتاب' });
  }
  tasks.sort((a, b) => a.rank - b.rank);
  const urgent = tasks.filter(t => t.sev === 'bad').length;
  const SHOW = 8;

  const label = stationLabels(stations.map(s => s.name));
  const units = stations.map(st => {
    const vs = fleet.filter(v => v.station_id === st.id);
    return { id: st.id, name: st.name, short: label.get(st.name) ?? st.name, n: vs.length,
      r: vs.filter(v => v.status === 'ready').length, m: vs.filter(v => v.status === 'maintenance').length, o: vs.filter(v => v.status === 'out_of_service').length };
  }).filter(u => u.n > 0);

  const maintRows = [...orders].sort((a, b) => Number(isLate(b)) - Number(isLate(a)) || a.started_at.localeCompare(b.started_at));

  const kpis = [
    { l: 'جاهزة للخدمة', v: ready, s: `من ${total} مركبة`, href: '/vehicles?status=ready', c: 'ready' },
    { l: 'في الصيانة', v: maint, s: late ? `${late} متأخرة عن الموعد` : 'لا تأخير', href: '/maintenance', c: late ? 'bad' : 'maint' },
    { l: 'خارج الخدمة', v: out, s: out ? 'تحتاج قراراً' : '—', href: '/vehicles?status=out_of_service', c: 'out' },
    { l: 'كتب بانتظار الرد', v: pending.length, s: pending.length ? `أقدمها منذ ${plural(Math.max(...pending.map(l => daysSince(l.letter_date, today))))}` : 'لا شيء معلّق', href: '/letters?f=pending', c: 'neu' },
  ];

  return (
    <>
      <div className="ph">
        <div>
          <h1>لوحة التحكم</h1>
          <p className="sub"><bdi>{formatDate(today)}</bdi> · {total} مركبة في {units.length} {units.length === 1 ? 'وحدة' : 'وحدات'}</p>
        </div>
        <div className="acts">
          <Link className="btn btn-s" href="/letters/new"><Icon name="mail" />كتاب جديد</Link>
          <Link className="btn btn-p" href="/maintenance/new"><Icon name="wrench" />إرسال للصيانة</Link>
        </div>
      </div>

      <section className="card ov" aria-label="ملخص الأسطول">
        <div className="ov-main">
          <span className="ov-l">جاهزية الأسطول</span>
          <span className="ov-v">{pct}<small>%</small></span>
          <span className="ov-bar" role="img" aria-label={`${ready} جاهزة، ${maint} في الصيانة، ${out} خارج الخدمة`}>
            <span style={{ flex: ready }} className="f-ready" /><span style={{ flex: maint }} className="f-maint" /><span style={{ flex: out }} className="f-out" />
          </span>
          <span className="ov-s">{fleet.filter(v => v.is_running).length} عاملة · {fleet.filter(v => !v.is_running).length} متوقفة</span>
        </div>
        {kpis.map(k => (
          <Link key={k.l} href={k.href} className={`ov-k k-${k.c}`}>
            <span className="ov-l">{k.l}</span>
            <span className="ov-n">{k.v}</span>
            <span className="ov-s">{k.s}</span>
          </Link>
        ))}
      </section>

      <div className="dash2">
        <section className="card panel todo" aria-labelledby="h-todo">
          <div className="card-h">
            <h2 id="h-todo">يحتاج إجراء</h2>
            <span className="xs">{tasks.length === 0 ? 'لا شيء' : `${tasks.length} ${tasks.length === 1 ? 'بند' : 'بنود'}${urgent ? ` · ${urgent} عاجلة` : ''}`}</span>
          </div>
          {tasks.length === 0 ? (
            <p className="empty-s"><Icon name="check" size={18} />لا توجد وثائق منتهية ولا صيانة متأخرة ولا كتب معلّقة.</p>
          ) : (
            <ol className="todo-l">
              {tasks.slice(0, SHOW).map(t => (
                <li key={t.key} className={`todo-i sev-${t.sev}`}>
                  <bdi className="code todo-c">{t.code}</bdi>
                  <span className="todo-m"><span className="todo-t">{t.title}</span><span className="todo-d">{t.detail}</span></span>
                  <Link className="btn btn-s btn-sm" href={t.href}>{t.action}</Link>
                </li>
              ))}
            </ol>
          )}
          {tasks.length > SHOW && <div className="todo-more"><Link href="/vehicles">و{tasks.length - SHOW} بنود أخرى · عرض المركبات</Link></div>}
        </section>

        <section className="card panel" aria-labelledby="h-units">
          <div className="card-h"><h2 id="h-units">الوحدات</h2><Link href="/stations" className="xs">إدارة الوحدات</Link></div>
          {units.length === 0 ? <p className="empty-s"><Icon name="truck" size={18} />لا مركبات بعد.</p> : (
            <ul className="units">
              {units.map(u => (
                <li key={u.id}>
                  <Link href={`/vehicles?station=${u.id}`} className="unit" title={u.name}>
                    <span className="unit-h"><span className="unit-n">{u.short}</span><span className="unit-p">{Math.round((u.r / u.n) * 100)}%</span></span>
                    <span className="ov-bar sm" aria-hidden="true"><span style={{ flex: u.r }} className="f-ready" /><span style={{ flex: u.m }} className="f-maint" /><span style={{ flex: u.o }} className="f-out" /></span>
                    <span className="unit-s">{u.r} جاهزة · {u.m} صيانة · {u.o} خارج الخدمة</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="legend-row"><span><i className="f-ready" />جاهزة</span><span><i className="f-maint" />صيانة</span><span><i className="f-out" />خارج الخدمة</span></div>
        </section>
      </div>

      <section className="card panel" aria-labelledby="h-maint">
        <div className="card-h"><h2 id="h-maint">الصيانة الجارية</h2><Link href="/maintenance" className="xs">إدارة الصيانة</Link></div>
        {orders.length === 0 ? (
          <p className="empty-s"><Icon name="check" size={18} />لا مركبات في الصيانة حالياً.</p>
        ) : (
          <div className="dt-wrap">
            <table className="dt">
              <thead><tr><th>المركبة</th><th>العمل</th><th>المرحلة</th><th>الورشة</th><th className="num">في الورشة منذ</th><th>الموعد المتوقع</th><th>التشغيل</th></tr></thead>
              <tbody>
                {maintRows.map(o => (
                  <tr key={o.id}>
                    <td data-l="المركبة"><Link href={`/vehicles/${o.vehicle_id}`} className="code">{o.vehicles?.code}</Link><span className="dt-sub">{o.vehicles?.vehicle_types?.name}</span></td>
                    <td data-l="العمل">{KIND_LABEL[o.kind]}</td>
                    <td data-l="المرحلة">{o.stage}/5 · {STAGES[o.stage - 1]}</td>
                    <td data-l="الورشة">{o.workshop ?? <span className="dt-none">—</span>}</td>
                    <td data-l="في الورشة منذ" className="num">{plural(daysInWorkshop(o.started_at))}</td>
                    <td data-l="الموعد المتوقع">{o.expected_date ? <span className={isLate(o) ? 'dt-bad' : undefined}><bdi>{formatDate(o.expected_date)}</bdi>{isLate(o) && ' · متأخرة'}</span> : <span className="dt-none">غير محدد</span>}</td>
                    <td data-l="التشغيل">{o.running ? 'عاملة' : <span className="dt-none">متوقفة</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
