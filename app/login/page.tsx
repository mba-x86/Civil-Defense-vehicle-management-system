'use client';

import '@fontsource/noto-kufi-arabic/arabic-700.css';
import '@fontsource/noto-kufi-arabic/arabic-800.css';
import { useActionState, useState } from 'react';
import { signIn } from '@/lib/actions';
import { BRAND } from '@/lib/brand';

// The emblem file is 320×346 px. It is never shown taller than 136 CSS px (272 px on 2× screens), so it stays sharp; on phones it is smaller still.
function Emblem({ className }: { className: string }) {
  return (
    <div className={className}>
      <img src="/logo.png" alt="شعار الدفاع المدني الفلسطيني" width={320} height={346} decoding="async" />
    </div>
  );
}

/** Split-screen sign-in: the form on one side, the Civil Defence identity panel on the other (on phones: a compact header above the form). */
export default function LoginPage() {
  const [state, action, pending] = useActionState(signIn, undefined);
  const [showPw, setShowPw] = useState(false);
  return (
    <div className="lg" dir="rtl">
      <main className="lg-main">
        <div className="lg-mini">
          <Emblem className="lg-mini-emblem" />
          <div><b>{BRAND.title}</b><span>{BRAND.subtitle}</span></div>
        </div>

        <div className="lg-center">
          <form action={action} className="lg-form" noValidate>
            <div className="lg-head">
              <h1>تسجيل الدخول</h1>
              <p>أدخل بيانات حسابك للوصول إلى {BRAND.subtitle}.</p>
            </div>

            {state?.error && <div role="alert" className="callout c-bad"><div><h3>{state.error}</h3></div></div>}

            <div className="lg-fld">
              <label htmlFor="email">البريد الإلكتروني</label>
              <div className="lg-in">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
                <input id="email" name="email" type="email" dir="ltr" autoComplete="username" placeholder="name@example.com"
                  defaultValue={state?.values?.email ?? ''} required aria-invalid={state?.error ? true : undefined} />
              </div>
            </div>

            <div className="lg-fld">
              <label htmlFor="password">كلمة المرور</label>
              <div className="lg-in lg-pw">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                <input id="password" name="password" type={showPw ? 'text' : 'password'} dir="ltr" autoComplete="current-password" required />
                <button type="button" className="lg-eye" onClick={() => setShowPw(v => !v)} aria-label={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} aria-pressed={showPw}>
                  {showPw
                    ? <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.8 9.8 0 0 1 12 5c5 0 9 7 9 7a16 16 0 0 1-3.2 3.9M6.1 6.1C3.9 7.6 3 12 3 12s4 7 9 7a9.6 9.6 0 0 0 4-.9" /></svg>
                    : <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6z" /><circle cx="12" cy="12" r="3" /></svg>}
                </button>
              </div>
            </div>

            <label className="lg-check" htmlFor="remember">
              <input id="remember" name="remember" type="checkbox" />
              تذكّرني على هذا الجهاز
            </label>

            <button type="submit" className="lg-btn" disabled={pending}>
              {pending && <i className="lg-spin" aria-hidden="true" />}
              {pending ? 'جارٍ الدخول…' : 'دخول'}
            </button>

            <p className="lg-note">الدخول مخصّص للمستخدمين المصرّح لهم فقط. لاستعادة كلمة المرور تواصل مع مسؤول النظام.</p>
          </form>
        </div>

        <p className="lg-credit"><span>{BRAND.credit.ar}</span><span dir="ltr" lang="en">{BRAND.credit.en}</span></p>
      </main>

      <aside className="lg-brand" aria-label="الدفاع المدني الفلسطيني">
        <i className="lg-edge" aria-hidden="true" />
        <div className="lg-tag"><i aria-hidden="true" />الدفاع المدني</div>
        <div className="lg-brand-inner">
          <Emblem className="lg-emblem" />
          <div className="lg-names">
            <div className="lg-title">{BRAND.title}</div>
            <i aria-hidden="true" />
            <div className="lg-sub">{BRAND.subtitle}</div>
          </div>
        </div>
        <div className="lg-foot"><span>للاستخدام الرسمي</span><span dir="ltr" lang="en">Vehicle Tracking System</span></div>
      </aside>
    </div>
  );
}
