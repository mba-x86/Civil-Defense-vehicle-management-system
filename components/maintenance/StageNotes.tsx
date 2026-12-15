import { Icon } from '@/components/Icon';
import { addStageNote, deleteStageNote } from '@/lib/actions';
import { STAGES, formatDate, formatDateTime } from '@/lib/domain';
import type { OrderRow, StageEvent, StageNote } from '@/lib/types';

const byTime = (a: StageNote, b: StageNote) => a.created_at.localeCompare(b.created_at);

function Notes({ notes, editable }: { notes: StageNote[]; editable?: boolean }) {
  return (
    <ul className="sn-l">
      {[...notes].sort(byTime).map(n => (
        <li key={n.id} className="sn-i">
          <span className="sn-t">{n.note}</span>
          <span className="xs sn-d"><bdi>{formatDate(n.created_at)}</bdi></span>
          {editable && (
            <form action={deleteStageNote}>
              <input type="hidden" name="note_id" value={n.id} />
              <button type="submit" className="btn btn-t btn-sm sn-x" aria-label="حذف الملاحظة"><Icon name="x" size={14} /></button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Notes grouped under the stage they were written in (read-only; used in the vehicle history). */
export function StageNotesHistory({ notes }: { notes: StageNote[] }) {
  if (notes.length === 0) return null;
  const stages = [...new Set(notes.map(n => n.stage))].sort((a, b) => a - b);
  return (
    <div className="sn-h">
      {stages.map(st => (
        <div key={st}><h4 className="mc-lbl">{STAGES[st - 1]}</h4><Notes notes={notes.filter(n => n.stage === st)} /></div>
      ))}
    </div>
  );
}

/** Notes of the current stage with an add form, plus the notes written in the other stages. */
export function StageNotes({ o, readOnly }: { o: OrderRow; readOnly?: boolean }) {
  const all = o.maintenance_stage_notes ?? [];
  const cur = all.filter(n => n.stage === o.stage);
  const others = all.filter(n => n.stage !== o.stage);
  return (
    <section className="sn" aria-label={`ملاحظات مرحلة ${STAGES[o.stage - 1]}`}>
      <h3 className="mc-lbl">ملاحظات مرحلة «{STAGES[o.stage - 1]}»{cur.length > 0 && <span className="sn-c">{cur.length}</span>}</h3>
      {cur.length > 0 && <Notes notes={cur} editable={!readOnly} />}
      {readOnly && cur.length === 0 && <p className="xs">لا ملاحظات لهذه المرحلة.</p>}
      {!readOnly && (
        <details className="sn-add">
          <summary>+ إضافة ملاحظة</summary>
          <form action={addStageNote} className="sn-f">
        <input type="hidden" name="order_id" value={o.id} />
        <textarea name="note" className="in" rows={2} maxLength={1000} required placeholder="أضف ملاحظة لهذه المرحلة…" aria-label={`ملاحظة جديدة لمرحلة ${STAGES[o.stage - 1]}`} />
        <button type="submit" className="btn btn-s">إضافة ملاحظة</button>
      </form>
        </details>
      )}
      {others.length > 0 && (
        <details className="mp-more sn-o">
          <summary>ملاحظات المراحل الأخرى ({others.length})</summary>
          <StageNotesHistory notes={others} />
        </details>
      )}
    </section>
  );
}

const EVENT_LABEL = { start: 'بدء الأمر', finish: 'إنجاز', reopen: 'إعادة فتح' } as const;

/** When the order entered each stage and who moved it (0023). Orders older than 0023 show only their start and finish. */
export function StageTimeline({ events }: { events: StageEvent[] }) {
  if (events.length < 2) return null;
  return (
    <details className="more st-tl">
      <summary>مراحل الأمر ({events.length})</summary>
      <ol className="st-tl-l">
        {events.map((e, i) => (
          <li key={i}>
            <span>{e.event === 'stage' ? `→ ${STAGES[e.stage - 1]}` : EVENT_LABEL[e.event]}</span>
            <span className="xs"><bdi>{formatDateTime(e.at)}</bdi>{e.actor ? <> · <bdi>{e.actor}</bdi></> : null}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
