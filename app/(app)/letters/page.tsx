import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { ParentLink } from '@/components/letters/ParentRef';
import { AutoSubmit } from '@/components/vehicles/AutoSubmit';
import { KIND_META, LETTER_META, letterKind, daysSince, formatDate, plural, todayISO } from '@/lib/domain';
import { LETTER_KINDS, LETTER_PAGE, getLetterPage, type LetterKindFilter } from '@/lib/queries';

export const metadata = { title: 'الكتب والمراسلات' };

const FILTERS: { k: LetterKindFilter; l: string }[] = [
  { k: '', l: 'الكل' }, { k: 'out', l: 'صادر' }, { k: 'pending', l: 'صادر بانتظار الرد' }, { k: 'reply', l: 'وارد رداً على صادر' }, { k: 'in', l: 'وارد' },
];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function LettersPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const f = one(sp.f);
  const filter: LetterKindFilter = (LETTER_KINDS as readonly string[]).includes(f) ? (f as LetterKindFilter) : '';
  const q = one(sp.q).trim().slice(0, 80);
  const from = ISO_DAY.test(one(sp.from)) ? one(sp.from) : '';
  const to = ISO_DAY.test(one(sp.to)) ? one(sp.to) : '';
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);

  const { rows, total, counts } = await getLetterPage({ kind: filter, q, from, to, page });
  const pages = Math.max(1, Math.ceil(total / LETTER_PAGE));
  const today = todayISO();
  const searching = !!(q || from || to);

  const href = (over: Record<string, string>) => {
    const u = new URLSearchParams();
    const all = { f: filter, q, from, to, page: '', ...over };
    for (const [k, v] of Object.entries(all)) if (v && !(k === 'page' && v === '1')) u.set(k, v);
    const s = u.toString();
    return s ? `/letters?${s}` : '/letters';
  };
  if (rows.length === 0 && page > pages) redirect(href({ page: String(pages) })); // a stale link past the last page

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
        {FILTERS.map(x => (
          <Link key={x.k} href={href({ f: x.k })} className={`vp-chip${filter === x.k ? ' on' : ''}`} aria-current={filter === x.k ? 'page' : undefined}>{x.l} <span>{counts[x.k]}</span></Link>
        ))}
      </nav>
      <section className="card" aria-label="قائمة الكتب">
        <AutoSubmit className="vtools" label="بحث في الكتب">
          {filter && <input type="hidden" name="f" value={filter} />}
          <label className="vsearch"><Icon name="search" size={16} /><span className="sr-only">بحث</span>
            <input name="q" defaultValue={q} maxLength={80} placeholder="ابحث برقم الكتاب أو الموضوع أو الجهة أو رقم المركبة" enterKeyHint="search" /></label>
          <label className="vsel"><span className="vsel-l">من</span><input type="date" name="from" defaultValue={from} aria-label="من تاريخ" /></label>
          <label className="vsel"><span className="vsel-l">إلى</span><input type="date" name="to" defaultValue={to} aria-label="إلى تاريخ" /></label>
          <button className="btn btn-s btn-sm" type="submit">بحث</button>
          {searching && <Link className="vclear" href={href({ q: '', from: '', to: '' })}><Icon name="x" size={14} />مسح</Link>}
        </AutoSubmit>
        {rows.length === 0 ? (
          <div className="empty">
            <Icon name="mail" size={28} />
            <strong>{counts[''] === 0 && !searching ? 'لا توجد كتب بعد' : searching ? 'لا كتب تطابق البحث' : 'لا كتب في هذا التصنيف'}</strong>
            {counts[''] === 0 && !searching && <Link className="btn btn-p" href="/letters/new">إضافة أول كتاب</Link>}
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
                    <span className="lt-v"><bdi className="vid">{l.vehicles?.code ?? '—'}</bdi><span className="xs">{l.vehicles?.archived_at ? 'مركبة مؤرشفة' : l.vehicles?.stations?.name}</span></span>
                    <span className="lt-m">
                      <strong>{l.subject}</strong>
                      <span className="xs"><b className={`dir dir-${l.direction}`}>{KIND_META[kind].short}</b> · {l.number ? <>رقم <bdi dir="ltr">{l.number}</bdi> · </> : null}<bdi>{formatDate(l.letter_date)}</bdi>{l.recipient ? ` · ${l.recipient}` : ''}</span>
                    </span>
                    <span className="lt-s">
                      <Badge cls={m.badge}>{m.label}</Badge>
                      {wait !== null && <span className="xs">{wait === 0 ? 'اليوم' : `منذ ${plural(wait)}`}</span>}
                      {l.status === 'replied' && l.last_reply && <span className="xs">بتاريخ <bdi>{formatDate(l.last_reply)}</bdi></span>}
                    </span>
                  </Link>
                  {l.parent && <ParentLink parent={l.parent} />}
                </li>
              );
            })}
          </ul>
        )}
        {total > LETTER_PAGE && (
          <nav className="pager" aria-label="الصفحات">
            <span className="sub">{(page - 1) * LETTER_PAGE + 1}–{Math.min(page * LETTER_PAGE, total)} من {total}</span>
            <span className="acts">
              {page > 1 ? <Link className="btn btn-s btn-sm" href={href({ page: String(page - 1) })}>السابقة</Link> : <span className="btn btn-s btn-sm" aria-disabled="true">السابقة</span>}
              {page < pages ? <Link className="btn btn-s btn-sm" href={href({ page: String(page + 1) })}>التالية</Link> : <span className="btn btn-s btn-sm" aria-disabled="true">التالية</span>}
            </span>
          </nav>
        )}
      </section>
    </>
  );
}
