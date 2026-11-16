import { Hero } from '@/components/dashboard/Hero';
import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { CountUp } from '@/components/CountUp';
import { Icon, type IconName } from '@/components/Icon';
import { STAGES, buildAlerts, daysSince, groupAlerts, daysInWorkshop, formatDate, plural, todayISO } from '@/lib/domain';
import { getFleet, getLetters, getOpenOrders, getStations } from '@/lib/queries';

export const metadata = { title: 'لوحة التحكم' };

const ST = { ready: 'var(--st-ready)', maintenance: 'var(--st-maint)', out_of_service: 'var(--st-out)' } as const;

/** Readiness ring: one circle per status, offset along the circumference. */
function Ring({ parts, total, label }: { parts: { v: number; c: string }[]; total: number; label: string }) {
  const r = 52, C = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg className="ring" viewBox="0 0 128 128" role="img" aria-label={label}>
      <circle cx="64" cy="64" r={r} fill="none" stroke="var(--bd)" strokeWidth="14" />
      {total > 0 && parts.filter(p => p.v > 0).map((p, i) => {
        const len = (p.v / total) * C, off = acc; acc += len;
        return <circle key={i} cx="64" cy="64" r={r} fill="none" stroke={p.c} strokeWidth="14"
          strokeDasharray={`${Math.max(len - 2, 0)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 64 64)" />;
      })}
    </svg>
  );
}

export default async function Dashboard() {
  const [fleet, orders, stations, letters] = await Promise.all([getFleet(), getOpenOrders(), getStations(), getLetters()]);
  const pending = letters.filter(l => l.status === 'pending').sort((a, b) => a.letter_date.localeCompare(b.letter_date));
  const running = fleet.filter(v => v.status === 'maintenance' && v.is_running).length;
  const today = todayISO();
  const alerts = buildAlerts(fleet, today);
  const groups = groupAlerts(alerts);
  const critical = groups.filter(g => g.level === 'expired').length;
  const total = fleet.length;
  const count = (s: keyof typeof ST) => fleet.filter(v => v.status === s).length;
  const ready = count('ready'), maint = count('maintenance'), out = count('out_of_service');
  const pct = (x: number, of = total) => (of ? Math.round((x / of) * 100) : 0);
  const late = orders.filter(o => o.expected_date && o.expected_date < today).length;

  const kpis: { label: string; v: number; sub: string; href: string; icon: IconName; tone: string }[] = [
    { label: 'إجمالي المركبات', v: total, sub: `${fleet.filter(v => v.is_running).length} عاملة · ${fleet.filter(v => !v.is_running).length} متوقفة`, href: '/vehicles', icon: 'truck', tone: 'info' },
    { label: 'جاهزة للخدمة', v: ready, sub: `${pct(ready)}% من الأسطول`, href: '/vehicles?status=ready', icon: 'check', tone: 'ok' },
    { label: 'في الصيانة', v: maint, sub: [late ? `${late} متأخرة عن الموعد` : 'لا تأخير', running ? `${running} منها عاملة` : ''].filter(Boolean).join(' · '), href: '/maintenance', icon: 'wrench', tone: 'warn' },
    { label: 'خارج الخدمة', v: out, sub: `${pct(out)}% من الأسطول`, href: '/vehicles?status=out_of_service', icon: 'ban', tone: 'bad' },
  ];

  const byStation = stations.map(st => {
    const vs = fleet.filter(v => v.station_id === st.id);
    const c = (s: keyof typeof ST) => vs.filter(v => v.status === s).length;
    return { id: st.id, name: st.name, n: vs.length, r: c('ready'), m: c('maintenance'), o: c('out_of_service') };
  }).sort((a, b) => pct(a.r, a.n) - pct(b.r, b.n) || b.n - a.n);

  return (
    <>
      <Hero today={formatDate(today)} total={total} pct={pct(ready)} running={fleet.filter(v => v.is_running).length} stopped={fleet.filter(v => !v.is_running).length}
        maint={maint} pendingLetters={pending.length} lateOrders={late} critical={critical}
        fleet={fleet.map(v => ({ id: v.id, code: v.code, status: v.status, running: v.is_running }))} />
      <div className="acts hero-acts">
        <Link className="btn btn-s" href="/vehicles/new"><Icon name="plus" />إضافة مركبة</Link>
        <Link className="btn btn-s" href="/letters/new"><Icon name="mail" />كتاب جديد</Link>
        <Link className="btn btn-p" href="/maintenance/new"><Icon name="wrench" />إرسال للصيانة</Link>
      </div>

      <section className="kpis" aria-label="مؤشرات الأسطول">
        {kpis.map(k => (
          <Link key={k.label} href={k.href} className={`card kpi t-${k.tone}`}>
            <span className="kpi-ic"><Icon name={k.icon} size={18} /></span>
            <span className="kpi-b">
              <span className="kpi-l">{k.label}</span>
              <span className="kpi-v"><CountUp to={k.v} /></span>
              <span className="kpi-s">{k.sub}</span>
            </span>
          </Link>
        ))}
      </section>

      <div className="dash">
        <section className="card panel d-ready" aria-labelledby="h-ready">
          <div className="card-h"><h2 id="h-ready">الجاهزية</h2><Link href="/stations" className="xs">المراكز</Link></div>
          {total === 0 ? (
            <p className="empty-s"><Icon name="truck" size={18} />لا مركبات بعد. <Link href="/vehicles/new">أضف مركبة</Link></p>
          ) : (
            <>
              <div className="ready-top">
                <div className="ring-w">
                  <Ring total={total} label={`${ready} جاهزة، ${maint} في الصيانة، ${out} خارج الخدمة`}
                    parts={[{ v: ready, c: ST.ready }, { v: maint, c: ST.maintenance }, { v: out, c: ST.out_of_service }]} />
                  <span className="ring-v"><strong><CountUp to={pct(ready)} />%</strong><span className="xs">جاهزية</span></span>
                </div>
                <ul className="legend-v">
                  <li><span className="dot" style={{ background: ST.ready }} />جاهزة<strong>{ready}</strong></li>
                  <li><span className="dot" style={{ background: ST.maintenance }} />في الصيانة<strong>{maint}</strong></li>
                  <li><span className="dot" style={{ background: ST.out_of_service }} />خارج الخدمة<strong>{out}</strong></li>
                </ul>
              </div>
              <ul className="stn" aria-label="الجاهزية حسب المركز">
                {byStation.map(s => (
                  <li key={s.id}>
                    <span className="stn-n" title={s.name}>{s.name.replace(/^مركز\s+/, '')}</span>
                    <span className="sbar" role="img" aria-label={`${s.r} جاهزة، ${s.m} في الصيانة، ${s.o} خارج الخدمة من ${s.n}`}>
                      {s.n === 0 ? null : <>
                        <span style={{ flex: s.r, background: ST.ready }} />
                        <span style={{ flex: s.m, background: ST.maintenance }} />
                        <span style={{ flex: s.o, background: ST.out_of_service }} />
                      </>}
                    </span>
                    <span className="stn-v">{s.n ? <><strong>{s.r}</strong>/{s.n}</> : '—'}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section id="alerts" className="card panel d-alerts" aria-labelledby="h-alerts">
          <div className="card-h">
            <h2 id="h-alerts">التنبيهات</h2>
            <span className="acts">{critical > 0 && <Badge cls="b-bad">{critical} حرجة</Badge>}<Badge cls="b-neu">{groups.length} {groups.length === 1 ? 'مركبة' : 'مركبات'}</Badge></span>
          </div>
          {groups.length === 0 ? (
            <p className="empty-s"><Icon name="check" size={18} />كل الوثائق سارية ولا صيانة متأخرة.</p>
          ) : (
            <ul className="list scroll-y">
              {groups.map(g => (
                <li key={g.vehicleId}>
                  <Link className="li li-c al" href={`/vehicles/${g.vehicleId}`}>
                    <span className={`sdot ${g.level === 'expired' ? 's-bad' : 's-warn'}`} aria-label={g.level === 'expired' ? 'حرج' : 'قريباً'} />
                    <bdi className="code">{g.code}</bdi>
                    <span className="al-chips">
                      {g.items.slice(0, 2).map(i => <span key={i.kind} className={`al-chip ${i.level === 'expired' ? 'b-bad' : 'b-warn'}`} title={i.text}>{i.short}</span>)}
                      {g.items.length > 2 && <span className="al-chip b-neu" title={g.items.slice(2).map(i => i.text).join('، ')}>+{g.items.length - 2}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card panel d-maint" aria-labelledby="h-maint">
          <div className="card-h"><h2 id="h-maint">قيد الصيانة</h2><Link href="/maintenance" className="xs">عرض الكل</Link></div>
          {orders.length === 0 ? (
            <p className="empty-s"><Icon name="wrench" size={18} />لا مركبات في الصيانة حالياً.</p>
          ) : (
            <ul className="list scroll-y">
              {orders.map(o => {
                const isLate = !!o.expected_date && o.expected_date < today;
                return (
                  <li key={o.id}>
                    <Link className="li li-c" href="/maintenance">
                      <bdi className="code">{o.vehicles?.code}</bdi>
                      <span className="li-x">
                        <span className="li-l">{STAGES[o.stage - 1]}</span>
                        <span className="segs" role="img" aria-label={`المرحلة ${o.stage} من 5`}>
                          {STAGES.map((_, i) => <span key={i} className={`sg${i < o.stage ? ' on' : ''}`} />)}
                        </span>
                      </span>
                      {isLate ? <Badge cls="b-bad">متأخرة</Badge> : <span className="xs nw">{plural(daysInWorkshop(o.started_at))}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card panel d-letters" aria-labelledby="h-letters">
          <div className="card-h">
            <h2 id="h-letters">كتب بانتظار الرد</h2>
            <span className="acts"><Badge cls={pending.length ? 'b-warn' : 'b-neu'}>{pending.length}</Badge><Link href="/letters" className="xs">كل الكتب</Link></span>
          </div>
          {pending.length === 0 ? (
            <p className="empty-s"><Icon name="check" size={18} />لا كتب بانتظار الرد.</p>
          ) : (
            <ul className="list scroll-y">
              {pending.slice(0, 8).map(l => {
                const d = daysSince(l.letter_date, today);
                return (
                  <li key={l.id}>
                    <Link className="li li-c" href={`/letters/${l.id}`}>
                      <bdi className="code">{l.vehicles?.code}</bdi>
                      <span className="li-x"><span className="li-l">{l.subject}</span></span>
                      <span className={`xs nw${d > 14 ? ' df-bad' : ''}`}>{d === 0 ? 'اليوم' : plural(d)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
