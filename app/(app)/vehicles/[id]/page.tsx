import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { ConfirmButton } from '@/components/ConfirmButton';
import { deleteVehicle } from '@/lib/actions';
import { KIND_LABEL, LEVEL_BADGE, PRIORITY_LABEL, STAGES, STATUS_META, docLevel, docNote, formatDate, todayISO } from '@/lib/domain';
import { getVehicle, getVehicleOrders } from '@/lib/queries';

export const metadata = { title: 'تفاصيل المركبة' };

export default async function VehicleDetails({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const v = await getVehicle(id);
  if (!v) notFound();
  const orders = await getVehicleOrders(id);
  const today = todayISO();
  const st = STATUS_META[v.status];
  const docs = [
    { label: 'التأمين', iso: v.insurance_expiry }, { label: 'الترخيص', iso: v.license_expiry }, { label: 'الصيانة القادمة', iso: v.next_service_date },
  ];
  const spec: [string, React.ReactNode][] = [
    ['النوع', v.vehicle_types?.name], ['المركز', v.stations?.name], ['اللوحة', <bdi key="p">{v.plate ?? '—'}</bdi>], ['الشاصي', <bdi key="v">{v.vin ?? '—'}</bdi>],
    ['الشركة', v.make ?? '—'], ['الطراز', v.model ?? '—'], ['سنة الصنع', v.year ?? '—'], ['الوقود', v.fuel ?? '—'],
    ['العداد', v.mileage_km != null ? `${v.mileage_km.toLocaleString('en-US')} كم` : '—'],
  ];
  return (
    <>
      <nav className="crumbs" aria-label="مسار التنقل"><Link href="/vehicles">المركبات</Link><span>/</span><span aria-current="page"><bdi>{v.code}</bdi></span></nav>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}
      <div className="ph">
        <div className="acts"><h1><bdi>{v.code}</bdi></h1><Badge cls={st.badge}>{st.label}</Badge></div>
        <div className="acts">
          {v.status === 'maintenance'
            ? <Link className="btn btn-s" href="/maintenance">متابعة الصيانة</Link>
            : <Link className="btn btn-p" href={`/maintenance/new?vehicle=${v.id}`}>إرسال للصيانة</Link>}
          <Link className="btn btn-s" href={`/vehicles/${v.id}/edit`}>تعديل</Link>
          <form action={deleteVehicle}><input type="hidden" name="id" value={v.id} /><ConfirmButton label="حذف" confirmText="سيُحذف السجل وسجل صيانته نهائياً." confirmLabel="تأكيد الحذف" /></form>
        </div>
      </div>

      <div className="row">
        <section className="card pad stack" style={{ flex: '2 1 420px' }} aria-labelledby="h-spec">
          <h2 id="h-spec">المواصفات</h2>
          <dl className="meta">{spec.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}</dl>
          {v.equipment && <div><h3>التجهيزات</h3><p className="sub" style={{ whiteSpace: 'pre-wrap' }}>{v.equipment}</p></div>}
          {v.notes && <div><h3>ملاحظات</h3><p className="sub" style={{ whiteSpace: 'pre-wrap' }}>{v.notes}</p></div>}
        </section>
        <section className="card" style={{ flex: '1 1 320px' }} aria-labelledby="h-docs">
          <div className="card-h"><h2 id="h-docs">الوثائق</h2></div>
          <ul className="list">
            {docs.map(d => {
              const l = docLevel(d.iso, today);
              return (
                <li key={d.label} className="li">
                  <div className="li-m"><span className="li-t">{d.label}</span><span className="xs"><bdi>{formatDate(d.iso)}</bdi></span></div>
                  <Badge cls={LEVEL_BADGE[l.level]}>{d.label === 'الصيانة القادمة' && l.level === 'expired' ? 'متأخرة' : docNote(l.level, l.days)}</Badge>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="card" aria-labelledby="h-hist">
        <div className="card-h"><h2 id="h-hist">سجل الصيانة</h2></div>
        {orders.length === 0 ? <div className="empty"><strong>لا سجل صيانة بعد</strong></div> : (
          <div className="scroll"><div className="t-hist" role="table" aria-labelledby="h-hist">
            <div className="tr th" role="row">{['بدأت', 'النوع', 'الوصف', 'الأولوية', 'الورشة', 'المرحلة', 'انتهت'].map(h => <span key={h} role="columnheader">{h}</span>)}</div>
            {orders.map(o => (
              <div key={o.id} className="tr" role="row">
                <span role="cell"><bdi>{formatDate(o.started_at)}</bdi></span><span role="cell">{KIND_LABEL[o.kind]}</span><span role="cell">{o.description}</span>
                <span role="cell">{PRIORITY_LABEL[o.priority]}</span><span role="cell">{o.workshop ?? '—'}</span>
                <span role="cell">{o.finished_at ? 'مكتملة' : STAGES[o.stage - 1]}</span><span role="cell"><bdi>{formatDate(o.finished_at)}</bdi></span>
              </div>
            ))}
          </div></div>
        )}
      </section>
    </>
  );
}
