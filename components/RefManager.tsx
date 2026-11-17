'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Field, FormShell } from '@/components/FormShell';
import { Icon, type IconName } from '@/components/Icon';
import type { FormState } from '@/lib/types';

type Col = { name: string; label: string; required?: boolean; dir?: 'ltr' | 'rtl'; rows?: number };
type Row = { id: string } & Record<string, unknown>;

/** List + add/edit popup (native <dialog>) shared by vehicle types and stations. */
export function RefManager({ title, singular, icon, cols, rows, counts, countLabel = 'مركبة', error, save, remove, hrefBase, status, deleteWhenUsed, deleteNote }: {
  title: string; singular: string; icon: IconName; cols: Col[]; rows: Row[]; counts: Record<string, number>; countLabel?: string; error?: string;
  /** Row title links to `${hrefBase}/${id}`. */ hrefBase?: string;
  /** Optional state badge per row. */ status?: Record<string, { label: string; cls: string }>;
  /** Rows in use may still be deleted (references are kept as history). */ deleteWhenUsed?: boolean; deleteNote?: string;
  save: (s: FormState, fd: FormData) => Promise<FormState>;
  remove: (fd: FormData) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [nonce, setNonce] = useState(0); // fresh form state on every open

  const open = (row: Row | null) => { setEditing(row); setNonce(n => n + 1); };
  const close = useCallback(() => { ref.current?.close(); }, []);
  useEffect(() => { if (nonce > 0) ref.current?.showModal(); }, [nonce]);

  return (
    <>
      <div className="ph">
        <div><h1>{title}</h1><p className="sub">{rows.length} سجل</p></div>
        <div className="acts"><button type="button" className="btn btn-p" onClick={() => open(null)}><Icon name="plus" />إضافة {singular}</button></div>
      </div>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}

      <section className="card" aria-label={title}>
        {rows.length === 0 ? (
          <div className="empty"><Icon name={icon} size={28} /><strong>لا سجلات بعد</strong>
            <button type="button" className="btn btn-p" onClick={() => open(null)}>إضافة {singular}</button></div>
        ) : (
          <ul className="list">
            {rows.map(r => {
              const n = counts[r.id] ?? 0;
              return (
                <li key={r.id} className="li">
                  <div className="li-m">{hrefBase ? <Link href={`${hrefBase}/${r.id}`} className="li-t">{String(r.name)}</Link> : <span className="li-t">{String(r.name)}</span>}
                    <span className="xs">{cols.slice(1).map(c => r[c.name]).filter(Boolean).join(' · ')}</span></div>
                  {status?.[r.id] && <span className={`badge ${status[r.id].cls}`}>{status[r.id].label}</span>}
                  <span className="badge b-neu">{n} {countLabel}</span>
                  <button type="button" className="btn btn-s btn-sm" onClick={() => open(r)}>تعديل</button>
                  <form action={remove}><input type="hidden" name="id" value={r.id} />
                    {n > 0 && !deleteWhenUsed
                      ? <span className="btn btn-s btn-sm" aria-disabled="true" title="مرتبط بمركبات">حذف</span>
                      : <ConfirmButton className="btn btn-s btn-sm" label="حذف" danger title={`حذف «${String(r.name)}»؟`} confirmText={n > 0 && deleteNote ? deleteNote : 'سيُحذف السجل نهائياً.'} confirmLabel="حذف نهائي" />}
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <dialog ref={ref} className="modal" aria-labelledby="m-title" onClick={e => { if (e.target === ref.current) close(); }}>
        {nonce > 0 && (
          <div className="modal-b">
            <div className="acts" style={{ justifyContent: 'space-between' }}>
              <h2 id="m-title">{editing ? `تعديل ${singular}` : `إضافة ${singular}`}</h2>
              <button type="button" className="btn btn-t btn-i" onClick={close} aria-label="إغلاق"><Icon name="x" /></button>
            </div>
            <FormShell key={nonce} action={save} id={editing?.id} submitLabel={editing ? 'حفظ' : 'إضافة'} onCancel={close} onDone={close}>
              {cols.map(c => <Field key={c.name} name={c.name} label={c.label} required={c.required} dir={c.dir} rows={c.rows} initial={editing ? (editing[c.name] as string | null) : ''} />)}
            </FormShell>
          </div>
        )}
      </dialog>
    </>
  );
}
