'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FormShell, useFieldState } from '@/components/FormShell';
import { Icon } from '@/components/Icon';
import { setOrderLetter } from '@/lib/actions';
import { formatDate } from '@/lib/domain';
import type { OrderRow } from '@/lib/types';

export type LinkableLetter = { id: string; number: string | null; subject: string; letter_date: string; direction: 'out' | 'in' };

const label = (l: { number: string | null; subject: string; letter_date?: string; direction?: 'out' | 'in' }) =>
  `${l.direction === 'out' ? 'صادر' : l.direction === 'in' ? 'وارد' : ''}${l.number ? ` ${l.number}` : ''} · ${l.subject}${l.letter_date ? ` · ${formatDate(l.letter_date)}` : ''}`;

function LetterSelect({ letters, initial }: { letters: LinkableLetter[]; initial: string }) {
  const f = useFieldState('letter_id');
  const [sel, setSel] = useState(f.value ?? initial);
  return (
    <div className="fld">
      <label className="lbl" htmlFor="f-letter_id">الكتاب</label>
      <input type="hidden" name="letter_id" value={sel} />
      <select id="f-letter_id" className="in" value={sel} onChange={e => setSel(e.target.value)} aria-invalid={f.error ? true : undefined}>
        <option value="">بدون كتاب</option>
        {letters.map(l => <option key={l.id} value={l.id}>{label(l)}</option>)}
      </select>
      {f.error && <span className="err">{f.error}</span>}
      <span className="xs">تظهر كتب هذه المركبة غير المرتبطة بأمر صيانة آخر.</span>
    </div>
  );
}

/** The letter a work order was opened on: shown as a link, and the admin can attach one later, change it or remove it. */
export function OrderLetter({ o, letters, manage }: { o: OrderRow; letters: LinkableLetter[]; manage: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [n, setN] = useState(0);
  const close = useCallback(() => ref.current?.close(), []);
  useEffect(() => { if (n > 0) ref.current?.showModal(); }, [n]);
  const current: LinkableLetter[] = o.letter_id && o.letters
    ? [{ id: o.letter_id, number: o.letters.number, subject: o.letters.subject, letter_date: '', direction: o.letters.direction }] : [];
  const options = [...current, ...letters.filter(l => l.id !== o.letter_id)];
  if (!manage && !o.letter_id) return null;
  return (
    <div className="df"><dt>الكتاب المرتبط</dt><dd className="ow">
      {o.letter_id ? <Link href={`/letters/${o.letter_id}`}>{o.letters?.number ? <>رقم <bdi dir="ltr">{o.letters.number}</bdi></> : o.letters?.subject}</Link>
        : <span className="dt-none">لا كتاب</span>}
      {manage && (options.length > 0 || o.letter_id) && <button type="button" className="ow-e" onClick={() => setN(x => x + 1)}><Icon name="edit" size={14} />{o.letter_id ? 'تغيير' : 'ربط كتاب'}</button>}
      {manage && (
        <dialog ref={ref} className="modal" aria-labelledby={`ol-${o.id}`} onClick={e => { if (e.target === ref.current) close(); }}>
          {n > 0 && (
            <div className="modal-b">
              <div className="acts" style={{ justifyContent: 'space-between' }}>
                <h2 id={`ol-${o.id}`}>كتاب أمر صيانة {o.vehicles?.code}</h2>
                <button type="button" className="btn btn-t btn-i" onClick={close} aria-label="إغلاق"><Icon name="x" /></button>
              </div>
              <FormShell key={n} action={setOrderLetter} id={o.id} submitLabel="حفظ" onCancel={close} onDone={close}>
                <LetterSelect letters={options} initial={o.letter_id ?? ''} />
              </FormShell>
            </div>
          )}
        </dialog>
      )}
    </dd></div>
  );
}
