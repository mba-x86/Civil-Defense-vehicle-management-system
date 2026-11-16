import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { ParentLink } from '@/components/letters/ParentRef';
import { KIND_META, LETTER_META, letterKind, daysSince, formatDate, plural, todayISO } from '@/lib/domain';
import { getLetters } from '@/lib/queries';

export const metadata = { title: 'الكتب والمراسلات' };

const FILTERS = [
  { k: '', l: 'الكل' }, { k: 'out', l: 'صادر' }, { k: 'pending', l: 'صادر بانتظار الرد' }, { k: 'reply', l: 'وارد رداً على صادر' }, { k: 'in', l: 'وارد' },
] as const;
const match = (k: string, l: { direction: 'out' | 'in'; reply_to: string | null; status: string }) =>
  !k ? true : k === 'pending' ? l.status === 'pending' : letterKind(l) === k;

export default async function LettersPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { f = '' } = await searchParams;
  const all = await getLetters();
  const today = todayISO();
  const filter = FILTERS.some(x => x.k === f) ? f : '';
  const count = (k: string) => all.filter(l => match(k, l)).length;
  const rows = all.filter(l => match(filter, l));
  const byId = new Map(all.map(l => [l.id, l]));
  const lastReply = new Map<string, string>();
  for (const l of all) if (l.reply_to && (lastReply.get(l.reply_to) ?? '') < l.letter_date) lastReply.set(l.reply_to, l.letter_date);
  return (
    <>
      <div className="ph">
        <div><h1>الكتب والمراسلات</h1><p className="sub">كل كتاب مرتبط بمركبة: صادر يُتابَع رده، ووارد مستقل أو رد على صادر.</p></div>
        <div className="acts">
          <Link className="btn btn-s" href="/letters/new?dir=in"><Icon name="plus" />كتاب وارد</Link>
          <Link className="btn btn-s" href="/letters/new?dir=reply"><Icon name="plus" />رد على صادر</Link>
          <Link className="btn btn-p" href="/letters/new?dir=out"><Icon name="plus" />كتاب صادر</Link>
        </div>
      </div>
      <nav className="vp-chips lt-f" aria-label="تصفية الكتب">
        {FILTERS.map(f => (
          <Link key={f.k} href={f.k ? `/letters?f=${f.k}` : '/letters'} className={`vp-chip${filter === f.k ? ' on' : ''}`} aria-current={filter === f.k ? 'page' : undefined}>{f.l} <span>{count(f.k)}</span></Link>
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
              const kind = letterKind(l);
              const m = kind === 'out' ? LETTER_META[l.status] : KIND_META[kind];
              const wait = l.status === 'pending' ? daysSince(l.letter_date, today) : null;
              return (
                <li key={l.id}>
                  <Link href={`/letters/${l.id}`} className="lt-r">
                    <span className="lt-v"><bdi className="vid">{l.vehicles?.code ?? '—'}</bdi><span className="xs">{l.vehicles?.stations?.name}</span></span>
                    <span className="lt-m">
                      <strong>{l.subject}</strong>
                      <span className="xs"><b className={`dir dir-${l.direction}`}>{KIND_META[kind].short}</b> · {l.number ? <>رقم <bdi dir="ltr">{l.number}</bdi> · </> : null}<bdi>{formatDate(l.letter_date)}</bdi>{l.recipient ? ` · ${l.recipient}` : ''}</span>
                    </span>
                    <span className="lt-s">
                      <Badge cls={m.badge}>{m.label}</Badge>
                      {wait !== null && <span className="xs">{wait === 0 ? 'اليوم' : `منذ ${plural(wait)}`}</span>}
                      {l.status === 'replied' && lastReply.get(l.id) && <span className="xs">بتاريخ <bdi>{formatDate(lastReply.get(l.id)!)}</bdi></span>}
                    </span>
                  </Link>
                  {l.reply_to && byId.get(l.reply_to) && <ParentLink parent={byId.get(l.reply_to)!} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
