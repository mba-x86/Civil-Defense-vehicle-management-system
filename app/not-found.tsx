import Link from 'next/link';

export const metadata = { title: 'الصفحة غير موجودة' };

/** Anything outside the signed-in app (mistyped addresses) gets the same Arabic page instead of the framework's English 404. */
export default function NotFound() {
  return (
    <main style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: 24, textAlign: 'center' }}>
      <div>
        <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>الصفحة غير موجودة</h1>
        <p style={{ margin: '0 0 16px', color: 'var(--tx2)' }}>تحقق من العنوان، أو ارجع للصفحة الرئيسية.</p>
        <Link className="btn btn-s" href="/">العودة للرئيسية</Link>
      </div>
    </main>
  );
}
