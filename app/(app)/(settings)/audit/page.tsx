import Link from 'next/link';
import { AuditEntry } from '@/components/audit/AuditEntry';
import { Icon } from '@/components/Icon';
import { ACTION_LABEL, ENTITY_LABEL } from '@/lib/audit';
import { requireAdmin } from '@/lib/auth';
import { AUDIT_PAGE, getAudit, verifyAudit } from '@/lib/queries';

export const metadata = { title: 'سجل التدقيق' };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function AuditPage({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const sp = await searchParams;
  const f = {
    entity: ENTITY_LABEL[one(sp.entity)] ? one(sp.entity) : '', action: ACTION_LABEL[one(sp.action)] ? one(sp.action) : '',
    actor: one(sp.actor).trim().slice(0, 80), vehicle: one(sp.vehicle).trim().slice(0, 40),
    from: /^\d{4}-\d{2}-\d{2}$/.test(one(sp.from)) ? one(sp.from) : '', to: /^\d{4}-\d{2}-\d{2}$/.test(one(sp.to)) ? one(sp.to) : '',
  };
  const verify = one(sp.verify) === '1';
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);
  const [{ rows, total }, chain] = await Promise.all([getAudit({ ...f, page }), verify ? verifyAudit() : null]);
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE));
  const cur = Math.min(page, pages);
  const href = (over: Record<string, string>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, ...over })) if (v) u.set(k, v);
    const s = u.toString();
    return s ? `/audit?${s}` : '/audit';
  };
  const filtered = Object.values(f).some(Boolean);

  return (
    <>
      <div className="ph">
        <div><h1>سجل التدقيق</h1><p className="sub">كل إجراء في النظام: من نفّذه، ومتى، وما الذي تغيّر (القيمة السابقة والجديدة). السجل للإضافة فقط ولا يمكن تعديله أو حذفه.</p></div>
        <div className="acts"><Link className="btn btn-s" href={href({ verify: '1' })}><Icon name="check" size={16} />التحقق من سلامة السجل</Link></div>
      </div>

      {chain && (chain.ok
        ? <div className="callout c-ok" role="status"><div><h3>السجل سليم</h3><p className="sub">فُحصت {chain.checked.toLocaleString('en-US')} قيداً بالتسلسل ولم يُكتشف أي تعديل أو حذف.</p></div></div>
        : <div className="callout c-bad" role="alert"><div><h3>تنبيه: تم اكتشاف تلاعب في السجل</h3><p className="sub">أول قيد غير سليم رقمه {chain.first_bad}. أبلغ مسؤول السيرفر فوراً واحتفظ بنسخة احتياطية.</p></div></div>)}

      <section className="card">
        <form method="get" className="vtools au-f" role="search" aria-label="تصفية سجل التدقيق">
          <label className="vsel"><span className="sr-only">القسم</span>
            <select name="entity" defaultValue={f.entity}><option value="">كل الأقسام</option>{Object.entries(ENTITY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="vsel"><span className="sr-only">الإجراء</span>
            <select name="action" defaultValue={f.action}><option value="">كل الإجراءات</option>{Object.entries(ACTION_LABEL).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}</select></label>
          <label className="vsearch"><span className="sr-only">المستخدم</span><input name="actor" defaultValue={f.actor} placeholder="المستخدم (الاسم أو البريد)" /></label>
          <label className="vsearch"><span className="sr-only">رقم المركبة</span><input name="vehicle" defaultValue={f.vehicle} placeholder="رقم المركبة" dir="ltr" /></label>
          <label className="vsel"><span className="xs">من</span><input type="date" name="from" defaultValue={f.from} /></label>
          <label className="vsel"><span className="xs">إلى</span><input type="date" name="to" defaultValue={f.to} /></label>
          <button className="btn btn-p btn-sm" type="submit">تصفية</button>
          {filtered && <Link className="vclear" href="/audit"><Icon name="x" size={14} />مسح</Link>}
        </form>

        {rows.length === 0 ? (
          <div className="empty"><Icon name="file" size={28} /><strong>{filtered ? 'لا أحداث مطابقة' : 'لا أحداث مسجّلة بعد'}</strong></div>
        ) : (
          <ul className="au-list pad">{rows.map(r => <AuditEntry key={r.id} r={r} />)}</ul>
        )}

        {total > AUDIT_PAGE && (
          <nav className="pager" aria-label="الصفحات">
            <span className="sub">{(cur - 1) * AUDIT_PAGE + 1}–{Math.min(cur * AUDIT_PAGE, total)} من {total.toLocaleString('en-US')}</span>
            <span className="acts">
              {cur > 1 ? <Link className="btn btn-s btn-sm" href={href({ page: String(cur - 1) })}>الأحدث</Link> : <span className="btn btn-s btn-sm" aria-disabled="true">الأحدث</span>}
              {cur < pages ? <Link className="btn btn-s btn-sm" href={href({ page: String(cur + 1) })}>الأقدم</Link> : <span className="btn btn-s btn-sm" aria-disabled="true">الأقدم</span>}
            </span>
          </nav>
        )}
      </section>
    </>
  );
}
