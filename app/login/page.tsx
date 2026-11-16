'use client';

import { useActionState } from 'react';
import { signIn } from '@/lib/actions';
import { Icon } from '@/components/Icon';
import { BRAND } from '@/lib/brand';

export default function LoginPage() {
  const [state, action, pending] = useActionState(signIn, undefined);
  return (
    <main className="login">
      <div className="card" dir="rtl">
        <div className="brand" style={{ padding: 0, color: 'var(--tx)' }}>
          <span className="brand-m"><Icon name="shield" size={20} /></span>
          <div><b>{BRAND.title}</b><span style={{ color: 'var(--tx2)' }}>{BRAND.subtitle}</span></div>
        </div>
        <form action={action} className="fcol" noValidate>
          <h1 style={{ fontSize: 22 }}>تسجيل الدخول</h1>
          {state?.error && <div role="alert" className="callout c-bad"><div><h3>{state.error}</h3></div></div>}
          <div className="fld">
            <label className="lbl" htmlFor="email">البريد الإلكتروني</label>
            <input id="email" name="email" type="email" dir="ltr" autoComplete="username" className="in" defaultValue={state?.values?.email ?? ''} required />
          </div>
          <div className="fld">
            <label className="lbl" htmlFor="password">كلمة المرور</label>
            <input id="password" name="password" type="password" dir="ltr" autoComplete="current-password" className="in" required />
          </div>
          <button className="btn btn-p" type="submit" disabled={pending}>{pending ? 'جارٍ الدخول…' : 'دخول'}</button>
        </form>
        <p className="credit"><span>{BRAND.credit.ar}</span><span dir="ltr" lang="en">{BRAND.credit.en}</span></p>
      </div>
    </main>
  );
}
