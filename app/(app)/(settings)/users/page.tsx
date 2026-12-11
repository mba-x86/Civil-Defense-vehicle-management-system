import Link from 'next/link';
import { Badge } from '@/components/Badge';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Icon } from '@/components/Icon';
import { ROLE_LABEL, requireAdmin, roleOf } from '@/lib/auth';
import { getStations, listUsers } from '@/lib/queries';
import { deleteUser, transferMain } from '@/lib/userActions';
import { formatDate } from '@/lib/domain';

export const metadata = { title: 'المستخدمون والصلاحيات' };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const me = await requireAdmin();
  const { error } = await searchParams;
  const [stations, list] = await Promise.all([getStations(), listUsers()]);
  const sname = new Map(stations.map(s => [s.id, s.name]));
  const users = list.map(u => ({ u, r: roleOf({ role: u.role, station_id: u.station_id }) }))
    .sort((a, b) => (a.r?.role === 'admin' ? 0 : 1) - (b.r?.role === 'admin' ? 0 : 1) || (sname.get(a.r?.stationId ?? '') ?? '').localeCompare(sname.get(b.r?.stationId ?? '') ?? '', 'ar'));
  const managed = new Set(users.filter(x => x.r?.role === 'unit_manager').map(x => x.r!.stationId));
  const uncovered = stations.filter(s => !managed.has(s.id));

  return (
    <>
      <div className="ph">
        <div><h1>المستخدمون والصلاحيات</h1><p className="sub">مدير النظام يرى كل الوحدات. مدير الوحدة يرى ويدير مركبات وحدته فقط. المدير الرئيسي وحده يدير كلمات المرور وينشئ الحسابات.</p></div>
        {me.isMain && <div className="acts"><Link className="btn btn-s" href="/account">تغيير كلمة مرورك</Link><Link className="btn btn-p" href="/users/new"><Icon name="plus" />مستخدم جديد</Link></div>}
      </div>
      {error && <div role="alert" className="callout c-bad"><div><h3>{error}</h3></div></div>}

      {(
        <>
          {uncovered.length > 0 && (
            <div className="callout c-info"><div><h3>وحدات بلا مدير</h3>
              <p className="sub">{uncovered.map((s, i) => <span key={s.id}>{i > 0 && ' · '}<Link href={`/users/new?station=${s.id}`}>{s.name}</Link></span>)}</p></div></div>
          )}
          <section className="card">
            <div className="dt-wrap">
              <table className="dt">
                <thead><tr><th>المستخدم</th><th>الصلاحية</th><th>الوحدة</th><th>آخر دخول</th><th aria-label="إجراءات" /></tr></thead>
                <tbody>
                  {users.map(({ u, r }) => (
                    <tr key={u.id}>
                      <td data-l="المستخدم"><strong>{u.full_name ?? '—'}</strong>{u.id === me.id && <span className="xs"> (أنت)</span>}<span className="dt-sub"><bdi dir="ltr">{u.email}</bdi></span></td>
                      <td data-l="الصلاحية">{r ? <Badge cls={u.is_main ? 'b-ok' : r.role === 'admin' ? 'b-info' : 'b-neu'}>{u.is_main ? 'المدير الرئيسي' : ROLE_LABEL[r.role]}</Badge> : <Badge cls="b-warn">بلا صلاحية</Badge>}</td>
                      <td data-l="الوحدة">{r?.role === 'unit_manager' ? sname.get(r.stationId!) ?? 'وحدة محذوفة' : <span className="dt-none">كل الوحدات</span>}</td>
                      <td data-l="آخر دخول">{u.last_sign_in_at ? <bdi>{formatDate(u.last_sign_in_at)}</bdi> : <span className="dt-none">لم يدخل بعد</span>}</td>
                      <td><div className="u-acts">
                        <Link className="btn btn-s btn-sm" href={`/users/${u.id}`}>تعديل</Link>
                        {me.isMain && !u.is_main && r?.role === 'admin' && (
                          <form action={transferMain}><input type="hidden" name="id" value={u.id} />
                            <ConfirmButton className="btn btn-t btn-sm" label="جعله المدير الرئيسي" title={`نقل صلاحية المدير الرئيسي إلى ${u.email}؟`} confirmText="سيصبح هو من يدير كلمات المرور وينشئ الحسابات، وتفقد أنت هذه الصلاحية. يُسجَّل ذلك في سجل التدقيق." confirmLabel="نقل الصلاحية" /></form>
                        )}
                        {u.id !== me.id && !u.is_main && (
                          <form action={deleteUser}><input type="hidden" name="id" value={u.id} />
                            <ConfirmButton className="btn btn-t btn-sm" label="حذف" danger title={`حذف حساب ${u.email}؟`} confirmText="لن يتمكن من الدخول بعد الآن. بيانات الوحدة تبقى كما هي." confirmLabel="حذف الحساب" /></form>
                        )}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
