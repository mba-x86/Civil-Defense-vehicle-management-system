import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Icon } from '@/components/Icon';
import { cancelMaintenance } from '@/lib/actions';
import { KIND_LABEL, STAGES, daysInWorkshop, formatDate, plural, todayISO } from '@/lib/domain';
import { getWorkshop, getWorkshopOrders } from '@/lib/queries';

export const metadata = { title: 'ملف الورشة' };
const days = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5));

/** One workshop: contact, live state, and every work order sent to it. */
export default async function WorkshopPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [w, orders] = await Promise.all([getWorkshop(id), getWorkshopOrders(id)]);
  if (!w) notFound();
  const today = todayISO();
  const open = orders.filter(o => !o.finished_at);
  const done = orders.filter(o => o.finished_at);
  const late = open.filter(o => o.expected_date && o.expected_date < today).length;
  const avg = done.length ? Math.round(done.reduce((s, o) => s + days(o.started_at, o.finished_at!), 0) / done.length) : null;
  const back = `/workshops/${id}`;
  return (
    <>
      <div className="ph">
        <div>
          <h1>{w.name}</h1>
          <p className="sub"><a href={`tel:${w.phone.replace(/\s/g, '')}`} dir="ltr">{w.phone}</a> · {w.address}</p>
        </div>
        <div className="acts">{open.length ? <Badge cls="b-warn">تعمل على {open.length} {open.length === 1 ? 'مركبة' : 'مركبات'}</Badge> : <Badge cls="b-ok">متاحة</Badge>}</div>
      </div>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}

      <section className="card ws-stats" aria-label="ملخص الورشة">
        <div><span>جارية الآن</span><b>{open.length}</b></div>
        <div><span>متأخرة عن الموعد</span><b className={late ? 'dt-bad' : undefined}>{late}</b></div>
        <div><span>منجزة</span><b>{done.length}</b></div>
        <div><span>متوسط مدة الإنجاز</span><b>{avg === null ? '—' : plural(avg)}</b></div>
      </section>

      <section className="card" aria-labelledby="h-open">
        <div className="card-h"><h2 id="h-open">الأوامر الجارية</h2></div>
        {open.length === 0 ? <p className="empty-s"><Icon name="check" size={18} />لا مركبات في هذه الورشة حالياً.</p> : (
          <div className="dt-wrap"><table className="dt">
            <thead><tr><th>المركبة</th><th>العمل</th><th>المرحلة</th><th className="num">في الورشة منذ</th><th>الموعد المتوقع</th><th aria-label="إجراءات" /></tr></thead>
            <tbody>{open.map(o => {
              const isLate = !!o.expected_date && o.expected_date < today;
              return (
                <tr key={o.id}>
                  <td data-l="المركبة"><Link href={`/vehicles/${o.vehicle_id}`} className="code">{o.vehicles?.code}</Link><span className="dt-sub">{o.vehicles?.stations?.name}</span></td>
                  <td data-l="العمل">{KIND_LABEL[o.kind]}</td>
                  <td data-l="المرحلة">{o.stage}/5 · {STAGES[o.stage - 1]}</td>
                  <td data-l="في الورشة منذ" className="num">{plural(daysInWorkshop(o.started_at))}</td>
                  <td data-l="الموعد المتوقع">{o.expected_date ? <span className={isLate ? 'dt-bad' : undefined}><bdi>{formatDate(o.expected_date)}</bdi>{isLate && ' · متأخرة'}</span> : <span className="dt-none">غير محدد</span>}</td>
                  <td><div className="u-acts">
                    <Link className="btn btn-s btn-sm" href="/maintenance">إدارة</Link>
                    <form action={cancelMaintenance}><input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="back" value={back} />
                      <ConfirmButton className="btn btn-t btn-sm" label="حذف الأمر" danger title={`حذف أمر صيانة ${o.vehicles?.code ?? ''}؟`}
                        confirmText="للأوامر المسجّلة بالخطأ: يُحذف الأمر، وتعود المركبة «جاهزة». الورشة تبقى في الدليل." confirmLabel="حذف الأمر" /></form>
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>

      <section className="card" aria-labelledby="h-done">
        <div className="card-h"><h2 id="h-done">السجل</h2><span className="xs">{done.length} أمر منجز</span></div>
        {done.length === 0 ? <p className="empty-s">لم تُنجز أوامر في هذه الورشة بعد.</p> : (
          <div className="dt-wrap"><table className="dt">
            <thead><tr><th>المركبة</th><th>العمل</th><th>الدخول</th><th>الإنجاز</th><th className="num">المدة</th></tr></thead>
            <tbody>{done.map(o => (
              <tr key={o.id}>
                <td data-l="المركبة"><Link href={`/vehicles/${o.vehicle_id}`} className="code">{o.vehicles?.code}</Link></td>
                <td data-l="العمل">{KIND_LABEL[o.kind]}</td>
                <td data-l="الدخول"><bdi>{formatDate(o.started_at)}</bdi></td>
                <td data-l="الإنجاز"><bdi>{formatDate(o.finished_at)}</bdi></td>
                <td data-l="المدة" className="num">{plural(days(o.started_at, o.finished_at!))}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      {w.notes && <section className="card"><div className="card-h"><h2>ملاحظات</h2></div><p className="pad">{w.notes}</p></section>}
    </>
  );
}
