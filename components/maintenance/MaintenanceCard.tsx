import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { ClampText } from '@/components/ClampText';
import { DetailField } from '@/components/DetailField';
import { KindBadge, PriorityBadge } from '@/components/StatusBadges';
import { MaintenanceActions } from '@/components/maintenance/MaintenanceActions';
import { StageNotes } from '@/components/maintenance/StageNotes';
import { MaintenanceProgress } from '@/components/maintenance/MaintenanceProgress';
import { daysInWorkshop, daysUntil, formatDate, plural } from '@/lib/domain';
import type { OrderRow } from '@/lib/types';

/** Open work order: identity → progress + description → details → actions. */
/** `manage`: system admin controls; unit managers see the order read-only. */
export function MaintenanceCard({ o, today, manage = true }: { o: OrderRow; today: string; manage?: boolean }) {
  const due = o.expected_date ? daysUntil(o.expected_date, today) : null;
  const late = due !== null && due < 0;
  const v = o.vehicles;
  const hid = `mc-${o.id}`;
  return (
    <article className={`card mc${late ? ' is-late' : ''}${o.priority === 'urgent' ? ' is-urgent' : ''}`} aria-labelledby={hid}>
      <header className="mc-h">
        <div className="mc-id">
          <h2 id={hid}><Link href={`/vehicles/${o.vehicle_id}`} className="mc-code"><bdi>{v?.code ?? '—'}</bdi></Link></h2>
          <p className="mc-sub">
            <span>{v?.vehicle_types?.name ?? 'نوع غير محدد'}</span>
            <span aria-hidden="true">·</span><span>{v?.stations?.name ?? 'مركز غير محدد'}</span>
            {v?.plate && <><span aria-hidden="true">·</span><span>اللوحة <bdi dir="ltr">{v.plate}</bdi></span></>}
          </p>
        </div>
        <div className="mc-badges">
          <KindBadge k={o.kind} />
          <PriorityBadge p={o.priority} />
          <Badge cls={o.running ? 'b-ok' : 'b-neu'}>{o.running ? 'المركبة عاملة' : 'المركبة متوقفة'}</Badge>
          {late && <Badge cls="b-bad" icon="clock">متأخرة</Badge>}
        </div>
      </header>

      <div className="mc-body">
        <div className="mc-main-col">
          <MaintenanceProgress stage={o.stage} />
          <section className="mc-desc" aria-label="وصف العطل أو العمل المطلوب">
            <h3 className="mc-lbl">وصف العطل / العمل المطلوب</h3>
            <ClampText text={o.description} />
          </section>
          <StageNotes o={o} readOnly={!manage} />
        </div>
        <dl className="dfs mc-details">
          <DetailField label="تاريخ البلاغ" sub={`منذ ${plural(daysInWorkshop(o.started_at))} في الورشة`}><bdi>{formatDate(o.started_at)}</bdi></DetailField>
          <DetailField label="الموعد المتوقع" tone={late ? 'bad' : undefined}
            sub={due === null ? undefined : late ? `متأخرة ${plural(due)}` : due === 0 ? 'اليوم' : `بعد ${plural(due)}`}>
            {o.expected_date && <bdi>{formatDate(o.expected_date)}</bdi>}
          </DetailField>
          <DetailField label="الورشة" sub={o.workshops ? o.workshops.address : undefined}>
            {o.workshops ? <>{o.workshops.name} · <a href={`tel:${o.workshops.phone.replace(/\s/g, '')}`} dir="ltr">{o.workshops.phone}</a></> : o.workshop}
          </DetailField>
          {o.letter_id && <DetailField label="الكتاب المرتبط"><Link href={`/letters/${o.letter_id}`}>{o.letters?.number ? <>رقم <bdi dir="ltr">{o.letters.number}</bdi></> : o.letters?.subject}</Link></DetailField>}
        </dl>
      </div>

      {manage && <MaintenanceActions o={o} />}
    </article>
  );
}
