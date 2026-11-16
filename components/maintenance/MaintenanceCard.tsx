import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { ClampText } from '@/components/ClampText';
import { DetailField } from '@/components/DetailField';
import { KindBadge, PriorityBadge } from '@/components/StatusBadges';
import { MaintenanceActions } from '@/components/maintenance/MaintenanceActions';
import { MaintenanceProgress } from '@/components/maintenance/MaintenanceProgress';
import { KIND_LABEL, daysInWorkshop, daysUntil, formatDate, plural } from '@/lib/domain';
import type { OrderRow } from '@/lib/types';

/** Open work order: identity → progress + description → details → actions. */
export function MaintenanceCard({ o, today }: { o: OrderRow; today: string }) {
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
          {o.kind === 'emergency' && <KindBadge k={o.kind} />}
          {o.priority !== 'normal' && <PriorityBadge p={o.priority} />}
          {o.running && <Badge cls="b-ok">المركبة تعمل</Badge>}
          {late && <Badge cls="b-bad" icon="clock">متأخرة</Badge>}
        </div>
      </header>

      <div className="mc-body">
        <MaintenanceProgress stage={o.stage} />
        <section className="mc-desc" aria-label="وصف العطل أو العمل المطلوب">
          <ClampText text={o.description} />
        </section>
        <dl className="dfs mc-meta">
          <DetailField label="النوع">{KIND_LABEL[o.kind]}</DetailField>
          <DetailField label="تاريخ البلاغ" sub={`منذ ${plural(daysInWorkshop(o.started_at))} في الورشة`}><bdi>{formatDate(o.started_at)}</bdi></DetailField>
          <DetailField label="الموعد المتوقع" tone={late ? 'bad' : undefined}
            sub={due === null ? undefined : late ? `متأخرة ${plural(due)}` : due === 0 ? 'اليوم' : `بعد ${plural(due)}`}>
            {o.expected_date && <bdi>{formatDate(o.expected_date)}</bdi>}
          </DetailField>
          <DetailField label="الورشة">{o.workshop}</DetailField>
          {o.letter_id && <DetailField label="الكتاب المرتبط"><Link href={`/letters/${o.letter_id}`}>{o.letters?.number ? <>رقم <bdi dir="ltr">{o.letters.number}</bdi></> : o.letters?.subject}</Link></DetailField>}
        </dl>
      </div>

      <MaintenanceActions o={o} />
    </article>
  );
}
