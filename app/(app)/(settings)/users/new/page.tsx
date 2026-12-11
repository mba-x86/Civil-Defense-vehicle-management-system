import Link from 'next/link';
import { UserForm } from '@/components/users/UserForm';
import { requireMain } from '@/lib/auth';
import { getStations } from '@/lib/queries';

export const metadata = { title: 'مستخدم جديد' };

export default async function NewUser({ searchParams }: { searchParams: Promise<{ station?: string }> }) {
  await requireMain(); // creating an account sets its password: the Main Administrator only
  const [{ station }, stations] = await Promise.all([searchParams, getStations()]);
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/users">المستخدمون</Link><span aria-hidden="true">/</span><span>مستخدم جديد</span></nav><h1>مستخدم جديد</h1></div></div>
      <div className="form-wrap"><UserForm stations={stations.map(s => ({ id: s.id, name: s.name }))} initialStation={station} /></div>
    </>
  );
}
