import Link from 'next/link';
import { ChangePasswordForm } from '@/components/users/ChangePasswordForm';
import { requireMain } from '@/lib/auth';

export const metadata = { title: 'تغيير كلمة المرور' };

/** Only the Main Administrator has a self-service password change; every other password is set by the Main Administrator (users page). */
export default async function AccountPage() {
  await requireMain();
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/users">المستخدمون</Link><span aria-hidden="true">/</span><span>تغيير كلمة المرور</span></nav><h1>تغيير كلمة المرور</h1>
        <p className="sub">كلمة مرور المدير الرئيسي. تُسجَّل العملية في سجل التدقيق (من دون كلمة المرور نفسها).</p></div></div>
      <div className="form-wrap"><ChangePasswordForm /></div>
    </>
  );
}
