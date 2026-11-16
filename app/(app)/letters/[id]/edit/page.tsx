import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LetterForm } from '@/components/letters/LetterForm';
import type { PickVehicle } from '@/components/VehiclePicker';
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/env';
import { todayISO } from '@/lib/domain';
import { getFleet, getLetter, getOutLetters } from '@/lib/queries';

export const metadata = { title: 'تعديل كتاب' };

export default async function EditLetter({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [letter, fleet, outLetters] = await Promise.all([getLetter(id), getFleet(), getOutLetters()]);
  if (!letter) notFound();
  const picks: PickVehicle[] = fleet.map(v => ({
    id: v.id, code: v.code, plate: v.plate, type: v.vehicle_types?.name ?? '', station: v.stations?.name ?? '',
    stationId: v.station_id, status: v.status === 'out_of_service' ? 'out_of_service' : 'ready',
  }));
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/letters">الكتب</Link><span aria-hidden="true">/</span><Link href={`/letters/${id}`}>الكتاب</Link><span aria-hidden="true">/</span><span>تعديل</span></nav><h1>تعديل الكتاب</h1></div></div>
      <div className="form-wrap">
        <LetterForm id={id} letter={letter} vehicles={picks} outLetters={outLetters} today={todayISO()} supabaseUrl={SUPABASE_URL()} supabaseKey={SUPABASE_KEY()} />
      </div>
    </>
  );
}
