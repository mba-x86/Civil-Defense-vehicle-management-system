import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { ClampText } from '@/components/ClampText';
import { ConfirmButton } from '@/components/ConfirmButton';
import { DetailField } from '@/components/DetailField';
import { AddFiles, ReplyForm } from '@/components/letters/ReplyForm';
import { FileList } from '@/components/letters/FileList';
import { deleteLetter, reopenLetter } from '@/lib/actions';
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/env';
import { DIRECTION_META, LETTER_META, daysSince, formatDate, plural, todayISO } from '@/lib/domain';
import { getLetter, signedUrls } from '@/lib/queries';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const l = await getLetter((await params).id);
  return { title: l ? `كتاب: ${l.subject}` : 'كتاب' };
}

export default async function LetterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const l = await getLetter(id);
  if (!l) notFound();
  const today = todayISO();
  const urls = await signedUrls(l.letter_files.map(f => f.path));
  const incoming = l.direction === 'in';
  const m = incoming ? DIRECTION_META.in : LETTER_META[l.status];
  const own = l.letter_files.filter(f => f.kind === 'letter');
  const reply = l.letter_files.filter(f => f.kind === 'reply');
  const order = l.maintenance_orders[0];
  const url = SUPABASE_URL(), key = SUPABASE_KEY();
  const wait = l.status === 'pending' ? daysSince(l.letter_date, today) : null;
  return (
    <>
      <nav className="crumbs" aria-label="مسار التنقل"><Link href="/letters">الكتب</Link><span>/</span><span aria-current="page">{l.number ? <bdi dir="ltr">{l.number}</bdi> : 'كتاب'}</span></nav>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}
      <div className="ph">
        <div>
          <div className="acts"><h1>{l.subject}</h1>{!incoming && <Badge cls={DIRECTION_META.out.badge}>صادر</Badge>}<Badge cls={m.badge}>{m.label}</Badge></div>
          <p className="mc-sub">
            <Link href={`/vehicles/${l.vehicle_id}`}><bdi>{l.vehicles?.code}</bdi></Link>
            <span aria-hidden="true">·</span><span>{l.vehicles?.vehicle_types?.name}</span>
            <span aria-hidden="true">·</span><span>{l.vehicles?.stations?.name}</span>
          </p>
        </div>
        <div className="acts">
          {(incoming || l.status === 'replied') && !order && <Link className="btn btn-p" href={`/maintenance/new?vehicle=${l.vehicle_id}&letter=${l.id}`}>إرسال المركبة للصيانة</Link>}
          <Link className="btn btn-s" href={`/letters/${l.id}/edit`}>تعديل</Link>
          <form action={deleteLetter}><input type="hidden" name="id" value={l.id} />
            <ConfirmButton label="حذف" danger title="حذف الكتاب؟" confirmText="سيُحذف الكتاب وكل ملفاته نهائياً، ولا يمكن التراجع." confirmLabel="حذف نهائي" /></form>
        </div>
      </div>

      {order && (
        <div className="callout c-info"><div><h3>مرتبط بأمر صيانة</h3><p className="sub">{order.finished_at ? 'أمر الصيانة منتهٍ.' : 'أمر الصيانة جارٍ.'} <Link href="/maintenance">عرض الصيانة</Link></p></div></div>
      )}

      <div className={incoming ? '' : 'split'}>
        <section className="card" aria-labelledby="h-l">
          <div className="card-h"><h2 id="h-l">الكتاب</h2></div>
          <dl className="dfs grid-2 pad">
            <DetailField label="رقم الكتاب">{l.number && <bdi dir="ltr">{l.number}</bdi>}</DetailField>
            <DetailField label="تاريخ الكتاب" sub={wait !== null ? (wait === 0 ? 'اليوم' : `بانتظار الرد منذ ${plural(wait)}`) : undefined}><bdi>{formatDate(l.letter_date)}</bdi></DetailField>
            <DetailField label={incoming ? 'الجهة المرسِلة' : 'الجهة الموجّه إليها'}>{l.recipient}</DetailField>
          </dl>
          {l.notes && <div className="pad"><h3 className="mc-lbl">ملاحظات</h3><ClampText text={l.notes} lines={4} /></div>}
          <div className="pad"><h3 className="mc-lbl">صورة الكتاب</h3><FileList files={own} urls={urls} letterId={l.id} /></div>
          <details className="pad more"><summary>إضافة ملفات للكتاب</summary><AddFiles id={l.id} kind="letter" supabaseUrl={url} supabaseKey={key} /></details>
        </section>

        {!incoming && <section className="card" aria-labelledby="h-r">
          <div className="card-h"><h2 id="h-r">الرد على الكتاب</h2></div>
          {l.status === 'pending' ? (
            <div className="pad"><p className="sub rp-h">لم يُرد على الكتاب بعد. عند وصول الرد سجّله هنا على هذا الكتاب (لا تضفه ككتاب وارد)، ثم أرسل المركبة للصيانة.</p>
              <ReplyForm id={l.id} today={today} supabaseUrl={url} supabaseKey={key} /></div>
          ) : (
            <>
              <dl className="dfs grid-2 pad">
                <DetailField label="تاريخ الرد"><bdi>{formatDate(l.reply_date)}</bdi></DetailField>
                <DetailField label="رقم كتاب الرد">{l.reply_number && <bdi dir="ltr">{l.reply_number}</bdi>}</DetailField>
              </dl>
              {l.reply_note && <div className="pad"><h3 className="mc-lbl">ملاحظات الرد</h3><ClampText text={l.reply_note} lines={4} /></div>}
              <div className="pad"><h3 className="mc-lbl">صورة الرد</h3><FileList files={reply} urls={urls} letterId={l.id} /></div>
              <details className="pad more"><summary>إضافة ملفات للرد</summary><AddFiles id={l.id} kind="reply" supabaseUrl={url} supabaseKey={key} /></details>
              <div className="pad">
                <form action={reopenLetter}><input type="hidden" name="id" value={l.id} />
                  <ConfirmButton className="btn btn-t" label="إلغاء تسجيل الرد" title="إلغاء تسجيل الرد؟" confirmText="يعود الكتاب إلى «بانتظار الرد» وتُمسح بيانات الرد (الملفات تبقى)." confirmLabel="إلغاء التسجيل" /></form>
              </div>
            </>
          )}
        </section>}
      </div>
    </>
  );
}
