import Link from 'next/link';
import { notFound } from 'next/navigation';
import { UserForm } from '@/components/users/UserForm';
import { requireAdmin, roleOf } from '@/lib/auth';
import { getStations } from '@/lib/queries';
import { adminClient } from '@/lib/supabase/admin';

export const metadata = { title: 'تعديل مستخدم' };

export default async function EditUser({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const { id } = await params;
  const admin = adminClient();
  if (!admin || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data }, stations] = await Promise.all([admin.auth.admin.getUserById(id), getStations()]);
  if (!data?.user) notFound();
  const u = data.user;
  const r = roleOf(u.app_metadata);
  const user = { id: u.id, email: u.email ?? '', name: (u.user_metadata as { full_name?: string })?.full_name ?? null, role: r?.role ?? 'unit_manager', stationId: r?.stationId ?? null } as const;
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/users">المستخدمون</Link><span aria-hidden="true">/</span><span>تعديل</span></nav><h1>تعديل <bdi dir="ltr">{user.email}</bdi></h1></div></div>
      <div className="form-wrap"><UserForm user={user} self={u.id === me.id} stations={stations.map(s => ({ id: s.id, name: s.name }))} /></div>
    </>
  );
}
