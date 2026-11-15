import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Icon } from '@/components/Icon';
import { finishMaintenance, reopenMaintenance, setStage } from '@/lib/actions';
import { KIND_LABEL, PRIORITY_LABEL, STAGES, daysInWorkshop, formatDate, plural, todayISO } from '@/lib/domain';
import { getOpenOrders, getRecentFinished } from '@/lib/queries';

export const metadata = { title: 'الصيانة الجارية' };

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [open, finished] = await Promise.all([getOpenOrders(), getRecentFinished()]);
  const today = todayISO();
  return (
    <>
      <div className="ph">
        <div><h1>الصيانة الجارية</h1><p className="sub">{open.length} مركبة في الصيانة</p></div>
        <div className="acts"><Link className="btn btn-p" href="/maintenance/new"><Icon name="plus" />إرسال مركبة للصيانة</Link></div>
      </div>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}

      {open.length === 0 ? (
        <div className="card empty"><Icon name="wrench" size={28} /><strong>لا مركبات في الصيانة حالياً</strong></div>
      ) : open.map(o => {
        const late = !!o.expected_date && o.expected_date < today;
        const atEnd = o.stage === 5;
        return (
          <article key={o.id} className={`card pad jb job${late ? ' late' : ''}`} aria-labelledby={`o-${o.id}`}>
            <div className="ph">
              <div>
                <h2 id={`o-${o.id}`}><Link href={`/vehicles/${o.vehicle_id}`}><bdi>{o.vehicles?.code}</bdi></Link> <span className="sub">· {o.vehicles?.vehicle_types?.name} · {o.vehicles?.stations?.name}</span></h2>
                <p className="sub">{o.description}</p>
              </div>
              <div className="acts">
                <Badge cls="b-info">{KIND_LABEL[o.kind]}</Badge>
                {o.priority !== 'normal' && <Badge cls={o.priority === 'urgent' ? 'b-bad' : 'b-warn'}>{PRIORITY_LABEL[o.priority]}</Badge>}
                {late && <Badge cls="b-bad" icon="clock">متأخرة</Badge>}
              </div>
            </div>
            <ol className="steps" aria-label="مراحل الصيانة">
              {STAGES.map((label, i) => {
                const n = i + 1, k = n < o.stage ? 'done' : n === o.stage ? 'cur' : 'next';
                return (
                  <li key={label} className={`step ${k}`} aria-current={k === 'cur' ? 'step' : undefined}>
                    <span className="step-h"><Icon name={k === 'done' ? 'check' : k === 'cur' ? 'dot' : 'ring'} size={16} />{label}</span>
                    <span className="xs">{k === 'done' ? 'مكتملة' : k === 'cur' ? 'المرحلة الحالية' : 'قادمة'}</span>
                  </li>
                );
              })}
            </ol>
            <div className="stagebar">
              <div className="acts" style={{ justifyContent: 'space-between' }}><strong>{STAGES[o.stage - 1]}</strong><span className="xs">المرحلة {o.stage} من 5</span></div>
              <span className="segs" role="img" aria-label={`المرحلة ${o.stage} من 5`}>{STAGES.map((_, i) => <span key={i} className={`sg${i < o.stage ? ' on' : ''}`} style={{ height: 8 }} />)}</span>
            </div>
            <dl className="meta">
              <div><dt>بدأت</dt><dd><bdi>{formatDate(o.started_at)}</bdi> · {plural(daysInWorkshop(o.started_at))}</dd></div>
              <div><dt>الموعد المتوقع</dt><dd className={late ? 'late-t' : undefined}><bdi>{formatDate(o.expected_date)}</bdi></dd></div>
              <div><dt>الورشة</dt><dd>{o.workshop ?? '—'}</dd></div>
            </dl>
            <div className="jact">
              <form action={setStage}><input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="stage" value={o.stage - 1} />
                <button className="btn btn-s" type="submit" disabled={o.stage === 1}>المرحلة السابقة</button></form>
              {!atEnd && <form action={setStage}><input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="stage" value={o.stage + 1} />
                <button className="btn btn-p" type="submit">نقل إلى: {STAGES[o.stage]}</button></form>}
              {atEnd && (
                <form action={finishMaintenance} className="jact">
                  <input type="hidden" name="order_id" value={o.id} />
                  <label className="xs" htmlFor={`ns-${o.id}`}>موعد الصيانة القادمة (اختياري)</label>
                  <input id={`ns-${o.id}`} name="next_service" type="date" dir="ltr" className="in" style={{ width: 160 }} />
                  <ConfirmButton className="btn btn-p" label="إنهاء الصيانة" title={`إنهاء صيانة ${o.vehicles?.code ?? ''}؟`} confirmText="ستعود المركبة إلى حالة «جاهزة» ويُغلق أمر الصيانة." confirmLabel="إنهاء الصيانة" />
                </form>
              )}
            </div>
          </article>
        );
      })}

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
                <form action={reopenMaintenance}><input type="hidden" name="order_id" value={o.id} /><ConfirmButton className="btn btn-t" label="إعادة فتح" title="إعادة فتح أمر الصيانة؟" confirmText="ستعود المركبة إلى حالة «في الصيانة»." confirmLabel="إعادة فتح" /></form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
