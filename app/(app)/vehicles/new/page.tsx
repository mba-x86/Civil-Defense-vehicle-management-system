import Link from 'next/link';
import { VehicleForm } from '@/components/VehicleForm';
import { getStations, getTypes } from '@/lib/queries';

export const metadata = { title: 'إضافة مركبة' };

export default async function NewVehicle() {
  const [types, stations] = await Promise.all([getTypes(), getStations()]);
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/vehicles">المركبات</Link><span aria-hidden="true">/</span><span>إضافة مركبة</span></nav><h1>إضافة مركبة</h1></div></div>
      <div className="form-wrap"><VehicleForm types={types} stations={stations} /></div>
    </>
  );
}
