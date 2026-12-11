'use client';

/** Replaces the whole document when even the root layout fails, so it needs its own html and body. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#f3f4f6', color: '#18212e' }}>
        <main style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: 24, textAlign: 'center' }}>
          <div>
            <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>تعذّر تحميل النظام</h1>
            <p style={{ margin: '0 0 16px' }}>الخدمة غير متاحة مؤقتاً. انتظر قليلاً ثم أعد المحاولة، وإذا استمر الأمر أبلغ مدير النظام.</p>
            <button onClick={reset} style={{ padding: '8px 16px', fontSize: 15, cursor: 'pointer' }}>إعادة المحاولة</button>
          </div>
        </main>
      </body>
    </html>
  );
}
