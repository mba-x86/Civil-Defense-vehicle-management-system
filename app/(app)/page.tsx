import Link from 'next/link';
import { Hero } from '@/components/dashboard/Hero';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { STAGES, buildAlerts, daysSince, groupAlerts, daysInWorkshop, formatDate, plural, todayISO } from '@/lib/domain';
import { getFleet, getLetters, getOpenOrders, getStations } from '@/lib/queries';

export const metadata = { title: 'لوحة التحكم' };

export default async function Dashboard() {
  const [fleet, orders, stations, letters] = await Promise.all([getFleet(), getOpenOrders(), getStations(), getLetters()]);
  const pending = letters.filter(l => l.status === 'pending').sort((a, b) => a.letter_date.localeCompare(b.letter_date));
  const today = todayISO();
  const alerts = buildAlerts(fleet, today);
  const groups = groupAlerts(alerts);
  const critical = groups.filter(g => g.level === 'expired').length;
  const late = orders.filter(o => o.expected_date && o.expected_date < today).length;

  return (
    <>
      <Hero today={formatDate(today)} stations={stations.map(st => ({ id: st.id, name: st.name }))}
        vehicles={fleet.map(v => ({ id: v.id, code: v.code, status: v.status, running: v.is_running, stationId: v.station_id }))}
        pendingLetters={pending.length} lateOrders={late} critical={critical} openOrders={orders.length} />
      <div className="cmd-acts">
        <Link className="btn btn-s" href="/vehicles/new"><Icon name="plus" />إضافة مركبة</Link>
        <Link className="btn btn-s" href="/letters/new"><Icon name="mail" />كتاب جديد</Link>
        <Link className="btn btn-p" href="/maintenance/new"><Icon name="wrench" />إرسال للصيانة</Link>
      </div>

      <div className="dash">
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
