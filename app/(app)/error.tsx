'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="callout c-bad" role="alert">
      <div className="stack">
        <h3>تعذّر تحميل البيانات</h3>
        <p className="sub">تحقق من الاتصال ثم أعد المحاولة.</p>
        <button className="btn btn-s" onClick={reset} style={{ alignSelf: 'flex-start' }}>إعادة المحاولة</button>
      </div>
    </div>
  );
}
