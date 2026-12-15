import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { ClampText } from '@/components/ClampText';
import { ConfirmButton } from '@/components/ConfirmButton';
import { AuditEntry } from '@/components/audit/AuditEntry';
import { ArchiveButton } from '@/components/vehicles/ArchiveButton';
import { DetailField } from '@/components/DetailField';
import { ParentLink } from '@/components/letters/ParentRef';
import { StageNotesHistory, StageTimeline } from '@/components/maintenance/StageNotes';
import { KindBadge, PriorityBadge } from '@/components/StatusBadges';
import { archiveVehicle, deleteVehicle, unarchiveVehicle } from '@/lib/actions';
import { runMeta, KIND_META, LETTER_META, letterKind, LEVEL_BADGE, STAGES, statusMeta, docLevel, docNote, formatDate, formatDateTime, todayISO } from '@/lib/domain';
import { getVehicle, getVehicleAudit, getVehicleLetters, getVehiclePhotos, getVehicleOrders } from '@/lib/queries';
import { VehiclePhotos } from '@/components/vehicles/VehiclePhotos';
import { getMe } from '@/lib/auth';

export const metadata = { title: 'تفاصيل المركبة' };

export default async function VehicleDetails({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const v = await getVehicle(id);
  if (!v) notFound();
  const me = await getMe();
  const admin = me?.role === 'admin';
  const [orders, letters] = admin ? await Promise.all([getVehicleOrders(id), getVehicleLetters(id)]) : [[], []];
  const photos = await getVehiclePhotos(id);
  const audit = admin ? await getVehicleAudit(id) : [];
  const archived = !!v.archived_at;
  // What stays on record after archiving (admins also see their letters and orders).
  const kept = [orders.length && `${orders.length} أمر صيانة`, letters.length && `${letters.length} كتاب مع ملفاته`, photos.length && `${photos.length} صورة`].filter(Boolean).join('، ');
  const today = todayISO();
  const byId = new Map(letters.map(l => [l.id, l]));
  const st = statusMeta(v.status, v.is_running);
  const docs = [
    { label: 'التأمين', iso: v.insurance_expiry }, { label: 'الترخيص', iso: v.license_expiry }, { label: 'الصيانة القادمة', iso: v.next_service_date },
  ];
  const spec: [string, React.ReactNode][] = [
    ['النوع', v.vehicle_types?.name], ['المركز', v.stations?.name], ['اللوحة', v.plate && <bdi dir="ltr">{v.plate}</bdi>],
    ['رقم الشاصي (VIN)', v.vin && <bdi dir="ltr">{v.vin}</bdi>], ['الشركة المصنعة', v.make], ['الطراز', v.model],
    ['سنة الصنع', v.year], ['الوقود', v.fuel], ['العداد', v.mileage_km != null ? `${v.mileage_km.toLocaleString('en-US')} كم` : null],
  ];
  return (
    <>
      <nav className="crumbs" aria-label="مسار التنقل"><Link href="/vehicles">المركبات</Link><span>/</span><span aria-current="page"><bdi>{v.code}</bdi></span></nav>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}
      {archived && (
        <div className="callout c-warn" role="status">
          <div className="stack">
            <h3>مركبة مؤرشفة منذ <bdi>{formatDateTime(v.archived_at!)}</bdi>{v.archived_by ? <> · بواسطة <bdi>{v.archived_by}</bdi></> : null}</h3>
            <p className="sub">السبب: {v.archive_reason}. المركبة للقراءة فقط ولا تظهر في المركبات الفعّالة والتقارير والتنبيهات، وكل سجلاتها محفوظة أدناه.</p>
            <form action={unarchiveVehicle}><input type="hidden" name="id" value={v.id} /><ConfirmButton label="إلغاء الأرشفة" title={`إلغاء أرشفة ${v.code}؟`} confirmText="ستعود المركبة إلى المركبات الفعّالة وتصبح قابلة للتعديل." confirmLabel="إلغاء الأرشفة" /></form>
            <form action={deleteVehicle}><input type="hidden" name="id" value={v.id} /><ConfirmButton label="حذف نهائي" danger title={`حذف المركبة ${v.code} نهائياً؟`} confirmText={`سيُحذف سجل المركبة المؤرشفة نهائياً${kept ? ` مع: ${kept}` : ''}. تبقى نسخة من البيانات في سجل التدقيق.`} confirmLabel="حذف نهائي" /></form>
          </div>
        </div>
      )}
      <div className="ph">
        <div>
          <div className="acts"><h1 className="mc-code"><bdi>{v.code}</bdi></h1>{archived && <Badge cls="b-neu">مؤرشفة</Badge>}<Badge cls={st.badge}>{st.label}</Badge>{!archived && <Badge cls={runMeta(v.is_running).badge}>{runMeta(v.is_running).label}</Badge>}</div>
          <p className="mc-sub"><span>{v.vehicle_types?.name}</span><span aria-hidden="true">·</span><span>{v.stations?.name}</span>
            {v.plate && <><span aria-hidden="true">·</span><span>اللوحة <bdi dir="ltr">{v.plate}</bdi></span></>}</p>
        </div>
        {!archived && (
          <div className="acts">
            {v.status === 'maintenance'
              ? (admin && <Link className="btn btn-s" href="/maintenance">متابعة الصيانة</Link>)
              : admin && <Link className="btn btn-p" href={`/maintenance/new?vehicle=${v.id}`}>إرسال للصيانة</Link>}
            <Link className="btn btn-s" href={`/vehicles/${v.id}/edit`}>تعديل</Link>
            {v.status !== 'maintenance' && <form action={archiveVehicle}><input type="hidden" name="id" value={v.id} /><ArchiveButton code={v.code} kept={kept} /></form>}
            {v.status !== 'maintenance' && <form action={deleteVehicle}><input type="hidden" name="id" value={v.id} /><ConfirmButton label="حذف" danger title={`حذف المركبة ${v.code} نهائياً؟`} confirmText={`سيُحذف سجل المركبة نهائياً${kept ? ` مع: ${kept}` : ''}، ولن تظهر في النظام بعد ذلك (تبقى نسخة من البيانات في سجل التدقيق). إذا كانت المركبة خرجت من الخدمة فقط، استخدم «أرشفة» بدلاً من الحذف.`} confirmLabel="حذف نهائي" /></form>}
          </div>
        )}
      </div>

      <div className="split">
        <section className="card" aria-labelledby="h-spec">
          <div className="card-h"><h2 id="h-spec">المواصفات</h2></div>
          <dl className="dfs grid-3 pad">{spec.map(([k, val]) => <DetailField key={k} label={k}>{val}</DetailField>)}</dl>
          {(v.equipment || v.notes) && (
            <div className="pad vd-notes">
              {v.equipment && <div><h3 className="mc-lbl">التجهيزات</h3><ClampText text={v.equipment} lines={3} /></div>}
              {v.notes && <div><h3 className="mc-lbl">ملاحظات</h3><ClampText text={v.notes} lines={3} /></div>}
            </div>
          )}
        </section>
        <section className="card" aria-labelledby="h-docs">
          <div className="card-h"><h2 id="h-docs">الوثائق</h2></div>
          <ul className="list">
            {docs.map(d => {
              const l = docLevel(d.iso, today);
              return (
                <li key={d.label} className="li">
                  <div className="li-m"><span className="li-t">{d.label}</span><span className="xs">{d.iso ? <bdi>{formatDate(d.iso)}</bdi> : 'غير محدد'}</span></div>
                  <Badge cls={LEVEL_BADGE[l.level]}>{d.label === 'الصيانة القادمة' && l.level === 'expired' ? 'متأخرة' : docNote(l.level, l.days)}</Badge>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="card" aria-labelledby="h-photos">
        <div className="card-h"><h2 id="h-photos">صور المركبة</h2></div>
        <div className="pad"><VehiclePhotos vehicleId={v.id} initial={photos} readOnly={archived} /></div>
      </section>

      {admin && (<>
      <section className="card" aria-labelledby="h-letters">
        <div className="card-h"><h2 id="h-letters">الكتب والمراسلات</h2>{!archived && <Link className="btn btn-s btn-sm" href={`/letters/new?vehicle=${v.id}`}><Icon name="plus" size={16} />كتاب جديد</Link>}</div>
        {letters.length === 0 ? <p className="empty-s"><Icon name="mail" size={18} />لا كتب مرتبطة بهذه المركبة.</p> : (
          <ul className="list">
            {letters.map(l => (
              <li key={l.id}>
                <Link className="li li-c" href={`/letters/${l.id}`}>
                  <span className="li-m"><span className="li-t">{l.subject}</span><span className="xs"><b className={`dir dir-${l.direction}`}>{KIND_META[letterKind(l)].short}</b> · {l.number ? <>رقم <bdi dir="ltr">{l.number}</bdi> · </> : null}<bdi>{formatDate(l.letter_date)}</bdi></span></span>
                  {l.direction === 'out' ? <Badge cls={LETTER_META[l.status].badge}>{LETTER_META[l.status].label}</Badge> : <Badge cls={KIND_META[letterKind(l)].badge}>{KIND_META[letterKind(l)].short}</Badge>}
                </Link>
                {l.reply_to && byId.get(l.reply_to) && <ParentLink parent={byId.get(l.reply_to)!} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="h-hist">
        <div className="card-h"><h2 id="h-hist">سجل الصيانة</h2></div>
        {orders.length === 0 ? <p className="empty-s"><Icon name="wrench" size={18} />لا سجل صيانة بعد.</p> : (
          <ul className="list">
            {orders.map(o => (
              <li key={o.id} className="li vh">
                <div className="li-m">
                  <span className="vh-h"><KindBadge k={o.kind} /><PriorityBadge p={o.priority} />
                    <span className="xs"><bdi>{formatDate(o.started_at)}</bdi> ← {o.finished_at ? <bdi>{formatDate(o.finished_at)}</bdi> : 'جارية'}
                      {o.workshop_id ? <> · <Link href={`/workshops/${o.workshop_id}`}>{o.workshops?.name ?? o.workshop}</Link></> : o.workshop ? ` · ${o.workshop}` : ''}
                      {o.letter_id && <> · <Link href={`/letters/${o.letter_id}`}>كتاب {o.letters?.number ? <bdi dir="ltr">{o.letters.number}</bdi> : `«${o.letters?.subject}»`}</Link></>}</span></span>
                  <ClampText text={o.description} />
                  <StageNotesHistory notes={o.maintenance_stage_notes ?? []} />
                  <StageTimeline events={o.events ?? []} />
                </div>
                <Badge cls={o.finished_at ? 'b-ok' : 'b-warn'}>{o.finished_at ? 'مكتملة' : STAGES[o.stage - 1]}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="h-audit">
        <div className="card-h"><h2 id="h-audit">سجل التغييرات</h2><Link className="btn btn-s btn-sm" href={`/audit?vehicle=${encodeURIComponent(v.code)}`}>عرض كل السجل</Link></div>
        {audit.length === 0 ? <p className="empty-s"><Icon name="file" size={18} />لا تغييرات مسجّلة بعد.</p> : (
          <ul className="au-list pad">{audit.map(r => <AuditEntry key={r.id} r={r} />)}</ul>
        )}
      </section>
      </>)}
    </>
  );
}
