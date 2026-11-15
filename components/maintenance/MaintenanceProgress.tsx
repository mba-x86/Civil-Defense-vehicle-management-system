import { Icon } from '@/components/Icon';
import { STAGES } from '@/lib/domain';

/**
 * Five-stage workflow. Wide screens: connected stepper (RTL: stage 1 on the right).
 * Narrow screens: segmented bar + current stage, full list behind a <details> toggle.
 */
export function MaintenanceProgress({ stage }: { stage: number }) {
  const state = (n: number) => (n < stage ? 'done' : n === stage ? 'cur' : 'next');
  const label = `المرحلة ${stage} من ${STAGES.length}: ${STAGES[stage - 1]}`;
  return (
    <div className="mp">
      <ol className="mp-steps" aria-label="مراحل الصيانة">
        {STAGES.map((s, i) => {
          const n = i + 1, k = state(n);
          return (
            <li key={s} className={`mp-step ${k}`} aria-current={k === 'cur' ? 'step' : undefined}>
              <span className="mp-node" aria-hidden="true">{k === 'done' ? <Icon name="check" size={14} /> : n}</span>
              <span className="mp-lbl">{s}</span>
              <span className="sr-only">{k === 'done' ? ' (مكتملة)' : k === 'cur' ? ' (الحالية)' : ' (قادمة)'}</span>
            </li>
          );
        })}
      </ol>

      <div className="mp-compact">
        <div className="mp-head"><strong>{STAGES[stage - 1]}</strong><span className="xs">المرحلة {stage} من {STAGES.length}</span></div>
        <span className="mp-bar" role="img" aria-label={label}>
          {STAGES.map((_, i) => <span key={i} className={state(i + 1)} />)}
        </span>
        <details className="mp-more">
          <summary>كل المراحل</summary>
          <ol>
            {STAGES.map((s, i) => {
              const k = state(i + 1);
              return <li key={s} className={k}><Icon name={k === 'done' ? 'check' : k === 'cur' ? 'dot' : 'ring'} size={14} />{s}</li>;
            })}
          </ol>
        </details>
      </div>
    </div>
  );
}
