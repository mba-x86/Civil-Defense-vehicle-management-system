import { Badge } from '@/components/Badge';
import { ACTION_LABEL, ENTITY_LABEL, actorName, describeChanges, type AuditRow } from '@/lib/audit';
import { formatDateTime } from '@/lib/domain';

/** One audit entry: when, who, what happened, to which record, and the previous → new value of every changed field. */
export function AuditEntry({ r, showVehicle = true }: { r: AuditRow; showVehicle?: boolean }) {
  const a = ACTION_LABEL[r.action] ?? { label: r.action, badge: 'b-neu' };
  const changes = describeChanges(r.action, r.old_data, r.new_data);
  const what = r.entity === 'session' ? null : r.label;
  return (
    <li className="au">
      <div className="au-h">
        <Badge cls={a.badge}>{a.label}</Badge>
        <strong>{ENTITY_LABEL[r.entity] ?? r.entity}</strong>
        {what && <bdi className="au-l">{what}</bdi>}
        {showVehicle && r.vehicle_code && r.entity !== 'vehicles' && <span className="xs">· المركبة <bdi>{r.vehicle_code}</bdi></span>}
        <span className="au-w"><bdi>{formatDateTime(r.at)}</bdi> · {actorName(r)}</span>
      </div>
      {changes.length > 0 && (
        <ul className="au-c">
          {changes.map(c => (
            <li key={c.field}>
              <span className="au-f">{c.label}</span>
              {r.action === 'update' || r.action === 'archive' || r.action === 'unarchive'
                ? <><bdi className="au-old">{c.from ?? '—'}</bdi><span aria-hidden="true"> ← </span><bdi className="au-new">{c.to ?? '—'}</bdi></>
                : <bdi className={r.action === 'delete' ? 'au-old' : 'au-new'}>{c.to ?? c.from}</bdi>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
