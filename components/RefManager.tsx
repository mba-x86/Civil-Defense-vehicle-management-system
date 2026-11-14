import Link from 'next/link';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Field, FormShell } from '@/components/FormShell';
import { Icon, type IconName } from '@/components/Icon';
import { deleteRef, saveRef } from '@/lib/actions';

type Col = { name: string; label: string; required?: boolean; dir?: 'ltr' | 'rtl'; rows?: number };

/** Shared list + add/edit form for vehicle types and stations. */
export function RefManager({ table, title, singular, icon, cols, rows, counts, editId, error }: {
  table: 'vehicle_types' | 'stations'; title: string; singular: string; icon: IconName; cols: Col[];
  rows: ({ id: string } & Record<string, unknown>)[]; counts: Record<string, number>; editId?: string; error?: string;
}) {
  const path = table === 'stations' ? '/stations' : '/types';
  const editing = rows.find(r => r.id === editId);
  const del = deleteRef.bind(null, table);
  const save = saveRef.bind(null, table);
  return (
    <>
      <div className="ph"><div><h1>{title}</h1><p className="sub">{rows.length} سجل</p></div></div>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}
      <div className="split">
        <section className="card" aria-label={title}>
          {rows.length === 0 ? (
            <div className="empty"><Icon name={icon} size={28} /><strong>لا سجلات بعد</strong><span className="xs">أضف {singular} من النموذج.</span></div>
          ) : (
            <ul className="list">
              {rows.map(r => (
                <li key={r.id} className={`li${r.id === editId ? ' sel' : ''}`}>
                  <div className="li-m"><span className="li-t">{String(r.name)}</span>
                    <span className="xs">{cols.slice(1).map(c => r[c.name]).filter(Boolean).join(' · ')}</span></div>
                  <span className="badge b-neu">{counts[r.id] ?? 0} مركبة</span>
                  <Link className="btn btn-s" href={`${path}?edit=${r.id}`}>تعديل</Link>
                  <form action={del}><input type="hidden" name="id" value={r.id} />
                    {(counts[r.id] ?? 0) > 0
                      ? <span className="btn btn-s" aria-disabled="true" title="مرتبط بمركبات">حذف</span>
                      : <ConfirmButton label="حذف" confirmText="حذف نهائي؟" confirmLabel="تأكيد" />}
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card pad stack" aria-labelledby="h-form">
          <h2 id="h-form">{editing ? `تعديل ${singular}` : `إضافة ${singular}`}</h2>
          <FormShell key={editing?.id ?? 'new'} action={save} id={editing?.id} submitLabel={editing ? 'حفظ' : 'إضافة'} cancelHref={editing ? path : undefined}>
            {cols.map(c => <Field key={c.name} name={c.name} label={c.label} required={c.required} dir={c.dir} rows={c.rows} initial={editing ? (editing[c.name] as string | null) : ''} />)}
          </FormShell>
        </section>
      </div>
    </>
  );
}
