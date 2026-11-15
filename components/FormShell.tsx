'use client';

import { createContext, useActionState, useContext, useEffect } from 'react';
import { toAsciiDigits } from '@/lib/schemas';
import type { FormState } from '@/lib/types';

const Ctx = createContext<FormState>(undefined);
/** Error and last submitted value for a field, for custom inputs rendered inside FormShell. */
export const useFieldState = (name: string) => { const s = useContext(Ctx); return { error: s?.fieldErrors?.[name], value: s?.values?.[name] }; };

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
        type === 'number'
          // text + inputMode: type=number silently rejects Arabic-Indic digits typed on Arabic keyboards.
          ? <input {...common} type="text" inputMode="numeric" autoComplete="off" dir="ltr" placeholder={placeholder}
              onInput={e => { const el = e.currentTarget; const v = toAsciiDigits(el.value).replace(/\D/g, ''); if (v !== el.value) el.value = v; }} />
          : <input {...common} type={type} dir={dir ?? (type === 'date' ? 'ltr' : undefined)} placeholder={placeholder} />
      )}
      {hint && !err && <span className="xs">{hint}</span>}
      {err && <span id={`${eid}-e`} className="err">{err}</span>}
    </div>
  );
}
