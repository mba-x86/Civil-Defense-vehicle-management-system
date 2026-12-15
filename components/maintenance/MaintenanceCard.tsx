import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { ClampText } from '@/components/ClampText';
import { DetailField } from '@/components/DetailField';
import { KindBadge, PriorityBadge } from '@/components/StatusBadges';
import { MaintenanceActions } from '@/components/maintenance/MaintenanceActions';
import { StageNotes } from '@/components/maintenance/StageNotes';
import { MaintenanceProgress } from '@/components/maintenance/MaintenanceProgress';
import { daysInWorkshop, daysUntil, formatDate, plural } from '@/lib/domain';
import type { OrderRow, Workshop } from '@/lib/types';
import { OrderWorkshop } from '@/components/maintenance/OrderWorkshop';
import { OrderLetter, type LinkableLetter } from '@/components/maintenance/OrderLetter';

/** Open work order: identity → progress + description → details → actions. */
/** `manage`: system admin controls; unit managers see the order read-only. */
export function MaintenanceCard({ o, today, manage = true, workshops = [], letters = [] }: { o: OrderRow; today: string; manage?: boolean; workshops?: Workshop[]; letters?: LinkableLetter[] }) {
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
          <div className="df"><dt>الورشة</dt><dd><OrderWorkshop o={o} workshops={workshops} manage={manage} /></dd></div>
          <OrderLetter o={o} letters={letters} manage={manage} />
        </dl>
      </div>

      {manage && <MaintenanceActions o={o} />}
    </article>
  );
}
