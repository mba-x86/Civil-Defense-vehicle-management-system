import Link from 'next/link';
import { ConfirmButton } from '@/components/ConfirmButton';
import { DateInput } from '@/components/DateInput';
import { Icon } from '@/components/Icon';
import { cancelMaintenance, finishMaintenance, setRunning, setStage } from '@/lib/actions';
import { STAGES } from '@/lib/domain';
import type { OrderRow } from '@/lib/types';

/** Stage transitions are unchanged: ±1 via setStage, finish only from the last stage. */
export function MaintenanceActions({ o }: { o: OrderRow }) {
  const last = o.stage === STAGES.length;
  const reopened = o.events.some(e => e.event === 'finish');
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
        <form action={setStage}>
          <input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="stage" value={o.stage - 1} />
          <button className="btn btn-s" type="submit" disabled={o.stage === 1}>المرحلة السابقة</button>
        </form>
      </div>
      <form action={setRunning}>
        <input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="running" value={o.running ? 'no' : 'yes'} />
        <button className="btn btn-s" type="submit">{o.running ? 'تسجيلها متوقفة' : 'تسجيلها عاملة'}</button>
      </form>
      <Link className="btn btn-t mc-nav" href={`/vehicles/${o.vehicle_id}`}>ملف المركبة</Link>
      {/* Only an order entered by mistake is deleted; one that was finished and reopened is history and is finished again instead (0023). */}
      {!reopened && <form action={cancelMaintenance}>
        <input type="hidden" name="order_id" value={o.id} />
        <ConfirmButton className="btn btn-t" label="حذف الأمر" danger title={`حذف أمر صيانة ${o.vehicles?.code ?? ''}؟`}
          confirmText={`للأوامر المسجّلة بالخطأ: يُحذف الأمر وملاحظاته، وتعود المركبة إلى حالتها قبل الإرسال («${o.prior_status === 'out_of_service' ? 'خارج الخدمة' : 'جاهزة'}»). الورشة تبقى في الدليل.`} confirmLabel="حذف الأمر" />
      </form>}
    </div>
  );
}
