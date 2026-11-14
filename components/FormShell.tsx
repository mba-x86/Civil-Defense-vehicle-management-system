'use client';

import { createContext, useActionState, useContext, useEffect } from 'react';
import type { FormState } from '@/lib/types';

const Ctx = createContext<FormState>(undefined);

export function FormShell({ action, children, submitLabel, cancelHref, onCancel, onDone, id }: {
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  children: React.ReactNode; submitLabel: string; cancelHref?: string; onCancel?: () => void; onDone?: () => void; id?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  useEffect(() => { if (state?.done) onDone?.(); }, [state, onDone]);
  return (
    <Ctx.Provider value={state}>
      <form action={formAction} noValidate className="fcol" aria-busy={pending}>
        {id && <input type="hidden" name="id" value={id} />}
        {state?.error && <div role="alert" className="callout c-bad"><div><h3>{state.error}</h3></div></div>}
        {children}
        <div className="acts">
          <button type="submit" className="btn btn-p" disabled={pending}>{pending ? 'جارٍ الحفظ…' : submitLabel}</button>
          {onCancel && <button type="button" className="btn btn-s" onClick={onCancel}>إلغاء</button>}
          {cancelHref && <a className="btn btn-s" href={cancelHref}>إلغاء</a>}
        </div>
      </form>
    </Ctx.Provider>
  );
}

type FieldProps = {
  name: string; label: string; required?: boolean; initial?: string | number | null; type?: string; hint?: string;
  dir?: 'ltr' | 'rtl'; options?: { value: string; label: string }[]; placeholder?: string; rows?: number;
};

export function Field({ name, label, required, initial, type = 'text', hint, dir, options, placeholder, rows }: FieldProps) {
  const state = useContext(Ctx);
  const err = state?.fieldErrors?.[name];
  const value = state?.values?.[name] ?? (initial == null ? '' : String(initial));
  const eid = `f-${name}`;
  const common = { id: eid, name, className: 'in', defaultValue: value, 'aria-invalid': err ? true : undefined, 'aria-describedby': err ? `${eid}-e` : undefined, required } as const;
  return (
    <div className="fld">
      <label className="lbl" htmlFor={eid}>{label}{required && <span className="req" aria-hidden="true"> *</span>}</label>
      {options ? (
        <select {...common} key={value}>
          <option value="">اختر…</option>
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : rows ? (
        <textarea {...common} rows={rows} placeholder={placeholder} />
      ) : (
        <input {...common} type={type} dir={dir ?? (type === 'date' || type === 'number' ? 'ltr' : undefined)} placeholder={placeholder} inputMode={type === 'number' ? 'numeric' : undefined} />
      )}
      {hint && !err && <span className="xs">{hint}</span>}
      {err && <span id={`${eid}-e`} className="err">{err}</span>}
    </div>
  );
}
