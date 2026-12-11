import Link from 'next/link';
import { notFound } from 'next/navigation';
import { UserForm } from '@/components/users/UserForm';
import { requireAdmin, roleOf } from '@/lib/auth';
import { getStations, listUsers } from '@/lib/queries';

export const metadata = { title: 'تعديل مستخدم' };

export default async function EditUser({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [list, stations] = await Promise.all([listUsers(), getStations()]);
  const u = list.find(x => x.id === id);
  if (!u) notFound();
  const r = roleOf({ role: u.role, station_id: u.station_id });
  const isMe = u.id === me.id;
  const user = { id: u.id, email: u.email, name: u.full_name, role: r?.role ?? 'unit_manager', stationId: r?.stationId ?? null } as const;
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/users">المستخدمون</Link><span aria-hidden="true">/</span><span>تعديل</span></nav><h1>تعديل <bdi dir="ltr">{user.email}</bdi></h1></div></div>
      <div className="form-wrap"><UserForm user={user} self={isMe} main={u.is_main} canSetPassword={me.isMain && !isMe} stations={stations.map(s => ({ id: s.id, name: s.name }))} /></div>
    </>
  );
}
