'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FormShell } from '@/components/FormShell';
import { Icon } from '@/components/Icon';
import { WorkshopFields } from '@/components/maintenance/WorkshopFields';
import { setOrderWorkshop } from '@/lib/actions';
import type { OrderRow, Workshop } from '@/lib/types';

/** Workshop of a work order: shows it (linked to its tracking page) and lets the admin assign, change or clear it. */
export function OrderWorkshop({ o, workshops, manage }: { o: OrderRow; workshops: Workshop[]; manage: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [n, setN] = useState(0);
  const close = useCallback(() => ref.current?.close(), []);
  useEffect(() => { if (n > 0) ref.current?.showModal(); }, [n]);
  const w = o.workshops;
  return (
    <div className="ow">
      {w && o.workshop_id ? (
        <>
          <Link href={`/workshops/${o.workshop_id}`} className="ow-n">{w.name}</Link>
          <span className="xs"><a href={`tel:${w.phone.replace(/\s/g, '')}`} dir="ltr">{w.phone}</a> · {w.address}</span>
        </>
      ) : o.workshop ? (
        <><span>{o.workshop}</span><span className="xs dt-warn">غير مسجّلة في دليل الورشات</span></>
      ) : <span className="dt-none">لم تُحدَّد</span>}
      {manage && <button type="button" className="ow-e" onClick={() => setN(x => x + 1)}><Icon name="edit" size={14} />{o.workshop_id ? 'تغيير' : 'تحديد الورشة'}</button>}
      {manage && (
        <dialog ref={ref} className="modal" aria-labelledby={`ow-${o.id}`} onClick={e => { if (e.target === ref.current) close(); }}>
          {n > 0 && (
            <div className="modal-b">
              <div className="acts" style={{ justifyContent: 'space-between' }}>
                <h2 id={`ow-${o.id}`}>ورشة {o.vehicles?.code}</h2>
                <button type="button" className="btn btn-t btn-i" onClick={close} aria-label="إغلاق"><Icon name="x" /></button>
              </div>
              <FormShell key={n} action={setOrderWorkshop} id={o.id} submitLabel="حفظ" onCancel={close} onDone={close}>
                <WorkshopFields workshops={workshops} initial={o.workshop_id ?? ''} />
              </FormShell>
            </div>
          )}
        </dialog>
      )}
    </div>
  );
}
