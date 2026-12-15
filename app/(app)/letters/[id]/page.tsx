import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { Icon } from '@/components/Icon';
import { ClampText } from '@/components/ClampText';
import { ConfirmButton } from '@/components/ConfirmButton';
import { DetailField } from '@/components/DetailField';
import { AddFiles } from '@/components/letters/AddFiles';
import { FileList } from '@/components/letters/FileList';
import { deleteLetter } from '@/lib/actions';
import { KIND_META, LETTER_META, letterKind, daysSince, formatDate, formatDateTime, plural, todayISO } from '@/lib/domain';
import { getLetter, signedUrls } from '@/lib/queries';
import { getMe } from '@/lib/auth';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const l = await getLetter((await params).id);
  return { title: l ? `كتاب: ${l.subject}` : 'كتاب' };
}

export default async function LetterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const [l, me] = await Promise.all([getLetter(id), getMe()]);
  const admin = me?.role === 'admin';
  if (!l) notFound();
  const today = todayISO();
  const urls = await signedUrls(l.letter_files.map(f => f.path));
  const kind = letterKind(l);
  const incoming = kind !== 'out';
  const root = kind === 'out' ? l : l.parent;
  const order = l.maintenance_orders[0];
  const wait = l.status === 'pending' ? daysSince(l.letter_date, today) : null;
  // The vehicle is archived: its letters, files and replies are frozen in the database (0021), so nothing here changes them.
  const frozen = !!l.vehicles?.archived_at;
  const replies = l.replies.length;
  return (
    <>
      <nav className="crumbs" aria-label="مسار التنقل"><Link href="/letters">الكتب</Link><span>/</span><span aria-current="page">{l.number ? <bdi dir="ltr">{l.number}</bdi> : 'كتاب'}</span></nav>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}
      {frozen && (
        <div className="callout c-warn" role="status"><div>
          <h3>كتاب لمركبة مؤرشفة منذ <bdi>{formatDateTime(l.vehicles!.archived_at!)}</bdi></h3>
          <p className="sub">سجلات المركبة المؤرشفة محفوظة للقراءة فقط: لا يُعدَّل الكتاب ولا يُحذف، ولا تُضاف إليه ملفات أو ردود. لتعديله أعِد <Link href={`/vehicles/${l.vehicle_id}`}>المركبة</Link> من الأرشيف أولاً.</p>
        </div></div>
      )}
      <div className="ph">
        <div>
          <div className="acts"><h1>{l.subject}</h1><Badge cls={KIND_META[kind].badge}>{KIND_META[kind].label}</Badge>{kind === 'out' && <Badge cls={LETTER_META[l.status].badge}>{LETTER_META[l.status].label}</Badge>}</div>
          <p className="mc-sub">
            <Link href={`/vehicles/${l.vehicle_id}`}><bdi>{l.vehicles?.code}</bdi></Link>
            <span aria-hidden="true">·</span><span>{l.vehicles?.vehicle_types?.name}</span>
            <span aria-hidden="true">·</span><span>{l.vehicles?.stations?.name}</span>
          </p>
        </div>
        {!frozen && <div className="acts">
          {admin && (incoming || l.status === 'replied') && !order && <Link className="btn btn-p" href={`/maintenance/new?vehicle=${l.vehicle_id}&letter=${l.id}`}>إرسال المركبة للصيانة</Link>}
          {l.parent && <Link className="btn btn-s" href={`/letters/${l.parent.id}`}>↩ الكتاب المردود عليه</Link>}
          {kind === 'out' && <Link className={`btn ${l.status === 'pending' ? 'btn-p' : 'btn-s'}`} href={`/letters/new?reply_to=${l.id}`}>إضافة كتاب رد</Link>}
          <Link className="btn btn-s" href={`/letters/${l.id}/edit`}>تعديل</Link>
          <form action={deleteLetter}><input type="hidden" name="id" value={l.id} />
            <ConfirmButton label="حذف" danger title="حذف الكتاب؟" confirmLabel="حذف نهائي"
              confirmText={['سيُحذف الكتاب وكل ملفاته نهائياً، ولا يمكن التراجع.',
                order ? 'سيُفكّ ارتباطه بأمر الصيانة، ويبقى الأمر نفسه.' : '',
                kind === 'out' && replies ? `${replies === 1 ? 'الرد الوارد عليه يبقى' : 'الردود الواردة عليه تبقى'} لكن بلا كتاب صادر تُنسب إليه.` : ''].filter(Boolean).join(' ')} /></form>
        </div>}
        {frozen && l.parent && <div className="acts"><Link className="btn btn-s" href={`/letters/${l.parent.id}`}>↩ الكتاب المردود عليه</Link></div>}
      </div>

      {l.parent && (
        <Link href={`/letters/${l.parent.id}`} className="pcard">
          <span className="pcard-ic" aria-hidden="true">↩</span>
          <span className="pcard-b">
            <span className="pcard-k">هذا الكتاب رد على الكتاب الصادر</span>
            <strong>{l.parent.subject}</strong>
            <span className="xs">{l.parent.number ? <>رقم <bdi dir="ltr">{l.parent.number}</bdi> · </> : null}<bdi>{formatDate(l.parent.letter_date)}</bdi></span>
          </span>
          <span className="pcard-go">فتح الكتاب ←</span>
        </Link>
      )}

      {order && (
        <div className="callout c-info"><div><h3>مرتبط بأمر صيانة</h3><p className="sub">{order.finished_at ? 'أمر الصيانة منتهٍ.' : 'أمر الصيانة جارٍ.'} <Link href={order.finished_at ? `/vehicles/${l.vehicle_id}#h-hist` : '/maintenance'}>{order.finished_at ? 'عرض سجل صيانة المركبة' : 'عرض الصيانة'}</Link></p></div></div>
      )}

      <div className={root ? 'split' : ''}>
        <section className="card" aria-labelledby="h-l">
          <div className="card-h"><h2 id="h-l">الكتاب</h2></div>
          <dl className="dfs grid-2 pad">
            <DetailField label="رقم الكتاب">{l.number && <bdi dir="ltr">{l.number}</bdi>}</DetailField>
            <DetailField label="تاريخ الكتاب" sub={wait !== null ? (wait === 0 ? 'اليوم' : `بانتظار الرد منذ ${plural(wait)}`) : undefined}><bdi>{formatDate(l.letter_date)}</bdi></DetailField>
            <DetailField label={incoming ? 'الجهة المرسِلة' : 'الجهة الموجّه إليها'}>{l.recipient}</DetailField>
          </dl>
          {l.notes && <div className="pad"><h3 className="mc-lbl">ملاحظات</h3><ClampText text={l.notes} lines={4} /></div>}
          <div className="pad"><h3 className="mc-lbl">صورة الكتاب</h3><FileList files={l.letter_files} urls={urls} letterId={l.id} readOnly={frozen} /></div>
          {!frozen && <details className="pad more"><summary>إضافة ملفات للكتاب</summary><AddFiles id={l.id} /></details>}
        </section>

        {root && <section className="card" aria-labelledby="h-r">
          <div className="card-h"><h2 id="h-r">سلسلة المراسلات</h2><Badge cls="b-neu">{l.replies.length} {l.replies.length === 1 ? 'رد' : 'ردود'}</Badge></div>
          <ol className="thr">
            <li className={`thr-i thr-out${root.id === l.id ? ' cur' : ''}`}>
              <span className="thr-dot" aria-hidden="true" />
              <Link href={`/letters/${root.id}`} className="thr-b" aria-current={root.id === l.id ? 'page' : undefined}>
                <span className="thr-k">صادر{root.id === l.id ? ' · هذا الكتاب' : ''}</span>
                <span className="li-t">{root.subject}</span>
                <span className="xs">{root.number ? <>رقم <bdi dir="ltr">{root.number}</bdi> · </> : null}<bdi>{formatDate(root.letter_date)}</bdi></span>
              </Link>
            </li>
            {l.replies.map(x => (
              <li key={x.id} className={`thr-i thr-in${x.id === l.id ? ' cur' : ''}`}>
                <span className="thr-dot" aria-hidden="true" />
                <Link href={`/letters/${x.id}`} className="thr-b" aria-current={x.id === l.id ? 'page' : undefined}>
                  <span className="thr-k">رد وارد{x.id === l.id ? ' · هذا الكتاب' : ''}</span>
                  <span className="li-t">{x.subject}</span>
                  <span className="xs">{x.number ? <>رقم <bdi dir="ltr">{x.number}</bdi> · </> : null}<bdi>{formatDate(x.letter_date)}</bdi></span>
                </Link>
              </li>
            ))}
            {l.replies.length === 0 && (
              <li className="thr-i thr-wait"><span className="thr-dot" aria-hidden="true" /><span className="thr-b"><span className="thr-k">بانتظار الرد</span><span className="xs">{wait !== null ? (wait === 0 ? 'أُرسل اليوم' : `منذ ${plural(wait)}`) : ''}</span></span></li>
            )}
          </ol>
          {!frozen && <div className="pad"><Link className="btn btn-s" href={`/letters/new?reply_to=${root.id}`}><Icon name="plus" size={16} />{l.replies.length ? 'إضافة رد آخر' : 'إضافة كتاب رد'}</Link></div>}
        </section>}
      </div>
    </>
  );
}
