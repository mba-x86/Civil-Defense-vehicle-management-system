'use client';

import { useState } from 'react';
import { Field, FormShell } from '@/components/FormShell';
import { FormSection } from '@/components/FormSection';
import { saveUser } from '@/lib/userActions';

type U = { id: string; email: string; name: string | null; role: 'admin' | 'unit_manager'; stationId: string | null };

/** `canSetPassword`: only the Main Administrator sets passwords, and never their own here (they use «تغيير كلمة المرور»). `main`: the account being edited is the Main Administrator. */
export function UserForm({ user, stations, initialStation, self, main, canSetPassword = true }: { user?: U; stations: { id: string; name: string }[]; initialStation?: string; self?: boolean; main?: boolean; canSetPassword?: boolean }) {
  const [role, setRole] = useState<'admin' | 'unit_manager'>(user?.role ?? 'unit_manager');
  return (
    <FormShell action={saveUser} id={user?.id} submitLabel={user ? 'حفظ التعديلات' : 'إنشاء الحساب'} cancelHref="/users" framed
      note={user ? 'تغيير الصلاحية أو الوحدة يُنهي جلسات المستخدم المفتوحة ويطبَّق فوراً.' : 'سلّم المستخدم البريد وكلمة المرور، ويمكنه الدخول مباشرة.'}>
      <FormSection n={1} title="الصلاحية">
        <div className="seg" role="radiogroup" aria-label="الصلاحية">
          {([['unit_manager', 'مدير وحدة', 'يدير مركبات وحدته فقط: إضافة وتعديل وصور وتقارير. الصيانة والكتب من صلاحية مدير النظام.'], ['admin', 'مدير النظام', 'كل الوحدات، والأنواع والوحدات، وإدارة المستخدمين.']] as const).map(([v, l, h]) => (
            <label key={v} className={`seg-o${role === v ? ' on' : ''}`}>
              <input type="radio" name="role" value={v} checked={role === v} onChange={() => setRole(v)} disabled={(self || main) && v !== 'admin'} />
              <strong>{l}</strong><span className="xs">{h}</span>
            </label>
          ))}
        </div>
        {role === 'unit_manager' && (
          <Field name="station_id" label="الوحدة" required initial={user?.stationId ?? initialStation} options={stations.map(s => ({ value: s.id, label: s.name }))} />
        )}
      </FormSection>
      <FormSection n={2} title="بيانات الحساب">
        <Field name="full_name" label="الاسم" required initial={user?.name} placeholder="مثال: م. خالد أحمد" />
        {!user && <Field name="email" label="البريد الإلكتروني" type="email" required dir="ltr" />}
        {user && <p className="sub">البريد: <bdi dir="ltr">{user.email}</bdi></p>}
        {canSetPassword
          ? <Field name="password" label={user ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور'} type="password" required={!user} dir="ltr" hint="8 أحرف على الأقل." />
          : <p className="sub">{self && main ? <>كلمة مرورك تُغيَّر من <a href="/account">صفحة تغيير كلمة المرور</a>.</> : 'كلمات المرور يديرها المدير الرئيسي فقط.'}</p>}
      </FormSection>
    </FormShell>
  );
}
