import Link from 'next/link';
import { ConfirmButton } from '@/components/ConfirmButton';
import { DateInput } from '@/components/DateInput';
import { Icon } from '@/components/Icon';
import { finishMaintenance, setRunning, setStage } from '@/lib/actions';
import { STAGES } from '@/lib/domain';
import type { OrderRow } from '@/lib/types';

/** Stage transitions are unchanged: ±1 via setStage, finish only from the last stage. */
export function MaintenanceActions({ o }: { o: OrderRow }) {
  const last = o.stage === STAGES.length;
  return (
    <div className="mc-actions">
      <div className="mc-main">
        {last ? (
          <form action={finishMaintenance} className="mc-finish">
            <input type="hidden" name="order_id" value={o.id} />
            <span className="fld mc-next">
              <label className="lbl" htmlFor={`ns-${o.id}`}>موعد الصيانة القادمة <span className="xs">(اختياري)</span></label>
              <DateInput id={`ns-${o.id}`} name="next_service" />
            </span>
            <ConfirmButton className="btn btn-p" label="إنهاء الصيانة" title={`إنهاء صيانة ${o.vehicles?.code ?? ''}؟`}
              confirmText="ستعود المركبة إلى حالة «جاهزة» ويُغلق أمر الصيانة." confirmLabel="إنهاء الصيانة" />
          </form>
        ) : (
          <form action={setStage}>
            <input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="stage" value={o.stage + 1} />
            <button className="btn btn-p" type="submit">نقل إلى: {STAGES[o.stage]}<Icon name="chevron" size={16} /></button>
          </form>
        )}
      </div>
      <details className="menu mc-nav">
        <summary className="btn btn-s" aria-label="المزيد من الإجراءات">المزيد</summary>
        <div className="menu-p">
          <form action={setStage}>
            <input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="stage" value={o.stage - 1} />
            <button className="menu-i" type="submit" disabled={o.stage === 1}>المرحلة السابقة</button>
          </form>
          <form action={setRunning}>
            <input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="running" value={o.running ? 'no' : 'yes'} />
            <button className="menu-i" type="submit">{o.running ? 'تسجيل المركبة متوقفة' : 'تسجيل المركبة تعمل'}</button>
          </form>
          <Link className="menu-i" href={`/vehicles/${o.vehicle_id}`}>ملف المركبة</Link>
        </div>
      </details>
    </div>
  );
}
