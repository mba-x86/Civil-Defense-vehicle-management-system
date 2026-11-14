import Link from 'next/link';
import { VehicleForm } from '@/components/VehicleForm';
import { getStations, getTypes } from '@/lib/queries';

export const metadata = { title: 'إضافة مركبة' };

export default async function NewVehicle() {
  const [types, stations] = await Promise.all([getTypes(), getStations()]);
  return (
    <>
      <div className="ph"><div><h1>إضافة مركبة</h1><p className="sub"><Link href="/vehicles">المركبات</Link></p></div></div>
      <div style={{ maxWidth: 880 }}><VehicleForm types={types} stations={stations} /></div>
    </>
  );
}
