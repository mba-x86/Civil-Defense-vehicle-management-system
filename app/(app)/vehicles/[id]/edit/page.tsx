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
      <div className="ph"><div><h1>تعديل <bdi>{vehicle.code}</bdi></h1></div></div>
      <div style={{ maxWidth: 880 }}><VehicleForm vehicle={vehicle} types={types} stations={stations} /></div>
    </>
  );
}
