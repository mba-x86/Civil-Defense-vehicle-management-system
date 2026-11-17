import Link from 'next/link';
import { notFound } from 'next/navigation';
import { UserForm } from '@/components/users/UserForm';
import { requireAdmin, roleOf } from '@/lib/auth';
import { getStations } from '@/lib/queries';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'تعديل مستخدم' };

export default async function EditUser({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [res, stations] = await Promise.all([supabase.rpc('admin_list_users'), getStations()]);
  const u = ((res.data ?? []) as { id: string; email: string; full_name: string | null; role: string | null; station_id: string | null }[]).find(x => x.id === id);
  if (!u) notFound();
  const r = roleOf({ role: u.role, station_id: u.station_id });
  const user = { id: u.id, email: u.email, name: u.full_name, role: r?.role ?? 'unit_manager', stationId: r?.stationId ?? null } as const;
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/users">المستخدمون</Link><span aria-hidden="true">/</span><span>تعديل</span></nav><h1>تعديل <bdi dir="ltr">{user.email}</bdi></h1></div></div>
      <div className="form-wrap"><UserForm user={user} self={u.id === me.id} stations={stations.map(s => ({ id: s.id, name: s.name }))} /></div>
    </>
  );
}
