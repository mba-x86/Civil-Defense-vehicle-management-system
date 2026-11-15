import Link from 'next/link';
import { notFound } from 'next/navigation';
import { VehicleForm } from '@/components/VehicleForm';
import { getStations, getTypes, getVehicle } from '@/lib/queries';

export const metadata = { title: 'تعديل مركبة' };

export default async function EditVehicle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [vehicle, types, stations] = await Promise.all([getVehicle(id), getTypes(), getStations()]);
  if (!vehicle) notFound();
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/vehicles">المركبات</Link><span aria-hidden="true">/</span><Link href={`/vehicles/${vehicle.id}`}><bdi>{vehicle.code}</bdi></Link><span aria-hidden="true">/</span><span>تعديل</span></nav><h1>تعديل <bdi>{vehicle.code}</bdi></h1></div></div>
      <div className="form-wrap"><VehicleForm vehicle={vehicle} types={types} stations={stations} /></div>
    </>
  );
}
