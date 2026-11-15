'use client';

import { useId, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { Icon } from '@/components/Icon';

function Submit({ label, danger }: { label: string; danger: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={`btn ${danger ? 'btn-d' : 'btn-p'}`} disabled={pending}>{pending ? 'جارٍ التنفيذ…' : label}</button>;
}

/** Opens a confirmation popup; its confirm button submits the surrounding form. */
export function ConfirmButton({ label, title, confirmText, confirmLabel, danger = false, className = 'btn btn-s' }: {
  label: string; title?: string; confirmText: string; confirmLabel: string; danger?: boolean; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = () => ref.current?.close();
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.showModal()}>{label}</button>
      <dialog ref={ref} className="modal modal-sm" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}
        onClick={e => { if (e.target === ref.current) close(); }}>
        <div className="modal-b">
          <div className="confirm-h">
            <span className={`confirm-ic ${danger ? 't-bad' : 't-info'}`}><Icon name={danger ? 'ban' : 'check'} size={20} /></span>
            <div>
              <h2 id={`${id}-t`}>{title ?? `${label}؟`}</h2>
              <p id={`${id}-d`} className="sub">{confirmText}</p>
            </div>
          </div>
          <div className="acts modal-f">
            <Submit label={confirmLabel} danger={danger} />
            <button type="button" className="btn btn-s" onClick={close} autoFocus>تراجع</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
