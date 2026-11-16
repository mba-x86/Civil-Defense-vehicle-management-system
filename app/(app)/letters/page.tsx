import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { LETTER_META, daysSince, formatDate, plural, todayISO } from '@/lib/domain';
import { getLetters } from '@/lib/queries';

export const metadata = { title: 'الكتب والمراسلات' };

const FILTERS = [{ k: '', l: 'الكل' }, { k: 'pending', l: 'بانتظار الرد' }, { k: 'replied', l: 'تم الرد' }] as const;

export default async function LettersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = '' } = await searchParams;
  const all = await getLetters();
  const today = todayISO();
  const count = (k: string) => (k ? all.filter(l => l.status === k).length : all.length);
  const rows = FILTERS.some(f => f.k === status && f.k) ? all.filter(l => l.status === status) : all;
  return (
    <>
      <div className="ph">
        <div><h1>الكتب والمراسلات</h1><p className="sub">كتب الصيانة المرتبطة بالمركبات ومتابعة الرد عليها.</p></div>
        <div className="acts"><Link className="btn btn-p" href="/letters/new"><Icon name="plus" />كتاب جديد</Link></div>
      </div>
      <nav className="vp-chips lt-f" aria-label="تصفية الكتب">
        {FILTERS.map(f => (
          <Link key={f.k} href={f.k ? `/letters?status=${f.k}` : '/letters'} className={`vp-chip${status === f.k ? ' on' : ''}`} aria-current={status === f.k ? 'page' : undefined}>{f.l} <span>{count(f.k)}</span></Link>
        ))}
      </nav>
      <section className="card" aria-label="قائمة الكتب">
        {rows.length === 0 ? (
          <div className="empty">
            <Icon name="mail" size={28} />
            <strong>{all.length === 0 ? 'لا توجد كتب بعد' : 'لا كتب في هذا التصنيف'}</strong>
            {all.length === 0 && <Link className="btn btn-p" href="/letters/new">إضافة أول كتاب</Link>}
          </div>
        ) : (
          <ul className="lt">
            {rows.map(l => {
              const m = LETTER_META[l.status];
              const wait = l.status === 'pending' ? daysSince(l.letter_date, today) : null;
              return (
                <li key={l.id}>
                  <Link href={`/letters/${l.id}`} className="lt-r">
                    <span className="lt-v"><bdi className="vid">{l.vehicles?.code ?? '—'}</bdi><span className="xs">{l.vehicles?.stations?.name}</span></span>
                    <span className="lt-m">
                      <strong>{l.subject}</strong>
                      <span className="xs">{l.number ? <>رقم <bdi dir="ltr">{l.number}</bdi> · </> : null}<bdi>{formatDate(l.letter_date)}</bdi>{l.recipient ? ` · ${l.recipient}` : ''}</span>
                    </span>
                    <span className="lt-s">
                      <Badge cls={m.badge}>{m.label}</Badge>
                      {wait !== null && <span className="xs">{wait === 0 ? 'اليوم' : `منذ ${plural(wait)}`}</span>}
                      {l.status === 'replied' && l.reply_date && <span className="xs">بتاريخ <bdi>{formatDate(l.reply_date)}</bdi></span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
