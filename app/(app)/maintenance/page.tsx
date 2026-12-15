import Link from 'next/link';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Icon } from '@/components/Icon';
import { MaintenanceCard } from '@/components/maintenance/MaintenanceCard';
import { reopenMaintenance } from '@/lib/actions';
import { KIND_LABEL, formatDate, todayISO } from '@/lib/domain';
import { getOpenOrders, getRecentFinished, getUnlinkedLetters, getWorkshops } from '@/lib/queries';
import { getMe } from '@/lib/auth';

export const metadata = { title: 'الصيانة الجارية' };

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [open, finished, me, workshops] = await Promise.all([getOpenOrders(), getRecentFinished(), getMe(), getWorkshops()]);
  const admin = me?.role === 'admin';
  // Letters that can still be attached to an order: this vehicle's, not already on another order (one order per letter).
  const free = admin ? await getUnlinkedLetters() : [];
  const lettersOf = (vehicleId: string) => free.filter(l => l.vehicle_id === vehicleId);
  const today = todayISO();
  return (
    <>
      <div className="ph">
        <div><h1>الصيانة الجارية</h1><p className="sub">{open.length} مركبة في الصيانة{admin ? '' : ' · الإرسال للصيانة وإدارة الأوامر من صلاحية مدير النظام'}</p></div>
        {admin && <div className="acts"><Link className="btn btn-p" href="/maintenance/new"><Icon name="plus" />إرسال مركبة للصيانة</Link></div>}
      </div>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}

      {open.length === 0 ? (
        <div className="card empty"><Icon name="wrench" size={28} /><strong>لا مركبات في الصيانة حالياً</strong>{admin && <Link className="btn btn-p" href="/maintenance/new">إرسال مركبة للصيانة</Link>}</div>
      ) : (
        <div className="mc-list">{open.map(o => <MaintenanceCard key={o.id} o={o} today={today} manage={admin} workshops={workshops} letters={lettersOf(o.vehicle_id)} />)}</div>
      )}

      {finished.length > 0 && (
        <section className="card" aria-labelledby="h-fin">
          <div className="card-h"><h2 id="h-fin">آخر ما أُنجز</h2></div>
          <ul className="list">
            {finished.map(o => (
              <li key={o.id} className="li">
                <div className="li-m">
                  <span className="li-t"><Link href={`/vehicles/${o.vehicle_id}`}><bdi>{o.vehicles?.code}</bdi></Link> <span className="sub">· {KIND_LABEL[o.kind]}</span></span>
                  <span className="sub">{o.description}</span>
                  <span className="xs"><bdi>{formatDate(o.started_at)}</bdi> ← <bdi>{formatDate(o.finished_at)}</bdi></span>
                </div>
                {/* Only the vehicle's latest order, with nothing else open (0023): reopening an older one would overlap the history. */}
                {admin && o.can_reopen && <form action={reopenMaintenance}><input type="hidden" name="order_id" value={o.id} /><ConfirmButton className="btn btn-t" label="إعادة فتح" title="إعادة فتح أمر الصيانة؟" confirmText="ستعود المركبة إلى حالة «في الصيانة»." confirmLabel="إعادة فتح" /></form>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
