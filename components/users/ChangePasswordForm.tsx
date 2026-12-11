'use client';

import { useActionState, useEffect, useRef } from 'react';
import { changeOwnPassword } from '@/lib/userActions';

/** The Main Administrator changes their own password: current one required; their other sessions end. */
export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changeOwnPassword, undefined);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.done) form.current?.reset(); }, [state]);
  const err = state?.fieldErrors ?? {};
  const field = (name: 'current' | 'password' | 'confirm', label: string, hint?: string) => (
    <div className="fld">
      <label className="lbl" htmlFor={`pw-${name}`}>{label}<span className="req" aria-hidden="true"> *</span></label>
      <input id={`pw-${name}`} name={name} type="password" className="in" dir="ltr" required autoComplete={name === 'current' ? 'current-password' : 'new-password'}
        aria-invalid={err[name] ? true : undefined} aria-describedby={err[name] ? `pw-${name}-e` : undefined} />
      {err[name] ? <p id={`pw-${name}-e`} role="alert" className="err">{err[name]}</p> : hint ? <p className="xs">{hint}</p> : null}
    </div>
  );
  return (
    <form ref={form} action={action} noValidate className="fcol" aria-busy={pending}>
      {state?.error && <div role="alert" className="callout c-bad"><div><h3>{state.error}</h3></div></div>}
      {state?.done && <div role="status" className="callout c-ok"><div><h3>تم تغيير كلمة المرور</h3><p className="sub">أُنهيت جلساتك الأخرى المفتوحة على أجهزة أخرى، وتبقى هذه الجلسة مفتوحة.</p></div></div>}
      <div className="card form-card">
        <div className="fs">
          {field('current', 'كلمة المرور الحالية')}
          {field('password', 'كلمة المرور الجديدة', '8 أحرف على الأقل، وتختلف عن الحالية.')}
          {field('confirm', 'تأكيد كلمة المرور الجديدة')}
        </div>
        <footer className="form-f"><div className="acts"><button type="submit" className="btn btn-p" disabled={pending}>{pending ? 'جارٍ الحفظ…' : 'تغيير كلمة المرور'}</button></div></footer>
      </div>
    </form>
  );
}
