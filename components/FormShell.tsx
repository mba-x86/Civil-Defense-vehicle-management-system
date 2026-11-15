'use client';

import { createContext, useActionState, useContext, useEffect } from 'react';
import { DateInput } from '@/components/DateInput';
import { toAsciiDigits } from '@/lib/schemas';
import type { FormState } from '@/lib/types';

const Ctx = createContext<FormState>(undefined);
/** Error and last submitted value for a field, for custom inputs rendered inside FormShell. */
export const useFieldState = (name: string) => { const s = useContext(Ctx); return { error: s?.fieldErrors?.[name], value: s?.values?.[name] }; };

export function FormShell({ action, children, submitLabel, cancelHref, onCancel, onDone, id, framed, note }: {
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  children: React.ReactNode; submitLabel: string; cancelHref?: string; onCancel?: () => void; onDone?: () => void; id?: string;
  /** Render sections and the action footer inside one card. */ framed?: boolean; note?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  useEffect(() => { if (state?.done) onDone?.(); }, [state, onDone]);
  const actions = (
    <>
      <button type="submit" className="btn btn-p" disabled={pending}>{pending ? 'جارٍ الحفظ…' : submitLabel}</button>
      {onCancel && <button type="button" className="btn btn-s" onClick={onCancel}>إلغاء</button>}
      {cancelHref && <a className="btn btn-s" href={cancelHref}>إلغاء</a>}
    </>
  );
  return (
    <Ctx.Provider value={state}>
      <form action={formAction} noValidate className="fcol" aria-busy={pending}>
        {id && <input type="hidden" name="id" value={id} />}
        {state?.error && <div role="alert" className="callout c-bad"><div><h3>{state.error}</h3></div></div>}
        {framed ? (
          <div className="card form-card">
            {children}
            <footer className="form-f">
              {note && <p className="xs form-note">{note}</p>}
              <div className="acts">{actions}</div>
            </footer>
          </div>
        ) : (
          <>{children}<div className="acts">{actions}</div></>
        )}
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
          {[{ value: '', label: 'اختر…' }, ...options].map(o => <option key={o.value || '_'} value={o.value}>{o.label}</option>)}
        </select>
      ) : rows ? (
        <textarea {...common} rows={rows} placeholder={placeholder} />
      ) : (
        type === 'number'
          // text + inputMode: type=number silently rejects Arabic-Indic digits typed on Arabic keyboards.
          ? <input {...common} type="text" inputMode="numeric" autoComplete="off" dir="ltr" placeholder={placeholder}
              onInput={e => { const el = e.currentTarget; const v = toAsciiDigits(el.value).replace(/\D/g, ''); if (v !== el.value) el.value = v; }} />
          : type === 'date'
            ? <DateInput key={value} id={eid} name={name} defaultValue={value || undefined} invalid={!!err} describedBy={err ? `${eid}-e` : undefined} />
            : <input {...common} type={type} dir={dir} placeholder={placeholder} />
      )}
      {hint && !err && <span className="xs">{hint}</span>}
      {err && <span id={`${eid}-e`} className="err">{err}</span>}
    </div>
  );
}
