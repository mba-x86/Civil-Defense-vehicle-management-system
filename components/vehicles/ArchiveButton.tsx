'use client';

import { useId, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { Icon } from '@/components/Icon';

function Submit() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn btn-p" disabled={pending}>{pending ? 'جارٍ الأرشفة…' : 'أرشفة المركبة'}</button>;
}

/**
 * Vehicles are never deleted: this asks for the reason (a required part of the record) and explains what archiving does.
 * Put it inside a <form action={archiveVehicle}> that carries the vehicle id.
 */
export function ArchiveButton({ code, kept }: { code: string; kept: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = () => ref.current?.close();
  return (
    <>
      <button type="button" className="btn btn-s" onClick={() => ref.current?.showModal()}>أرشفة</button>
      <dialog ref={ref} className="modal modal-sm" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}
        onClick={e => { if (e.target === ref.current) close(); }}>
        <div className="modal-b">
          <div className="confirm-h">
            <span className="confirm-ic t-info"><Icon name="file" size={20} /></span>
            <div>
              <h2 id={`${id}-t`}>أرشفة المركبة <bdi>{code}</bdi></h2>
              <p id={`${id}-d`} className="sub">
                تخرج المركبة من قائمة المركبات والتقارير والتنبيهات، وتصبح للقراءة فقط. {kept ? `وتبقى محفوظة: ${kept}. ` : ''}
                لا يُحذف شيء، ويمكن إلغاء الأرشفة لاحقاً. يبقى رقمها محجوزاً.
              </p>
            </div>
          </div>
          <label className="fld">
            <span className="lbl">سبب الأرشفة <span className="req" aria-hidden="true">*</span></span>
            <textarea name="reason" className="in" rows={3} required minLength={3} maxLength={500}
              placeholder="مثال: بيعت بالمزاد · أُتلفت · نُقلت إلى جهة أخرى · خرجت نهائياً من الخدمة" />
          </label>
          <div className="acts modal-f">
            <Submit />
            <button type="button" className="btn btn-s" onClick={close}>تراجع</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
