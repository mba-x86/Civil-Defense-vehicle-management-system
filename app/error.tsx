'use client';

/** Last line of defence for failures above the signed-in layout (for example the database being down): an Arabic page, not a bare 500. */
export default function RootError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: 24, textAlign: 'center' }}>
      <div>
        <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>تعذّر تحميل الصفحة</h1>
        <p style={{ margin: '0 0 16px' }}>الخدمة غير متاحة مؤقتاً. انتظر قليلاً ثم أعد المحاولة، وإذا استمر الأمر أبلغ مدير النظام.</p>
        <button className="btn btn-s" onClick={reset}>إعادة المحاولة</button>
      </div>
    </main>
  );
}
