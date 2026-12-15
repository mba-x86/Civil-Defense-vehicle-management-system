import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { LetterForm } from '@/components/letters/LetterForm';
import type { PickVehicle } from '@/components/VehiclePicker';
import { todayISO } from '@/lib/domain';
import { getAllVehicles, getLetter, getOutLetters } from '@/lib/queries';

export const metadata = { title: 'تعديل كتاب' };

export default async function EditLetter({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [letter, everyVehicle, outLetters] = await Promise.all([getLetter(id), getAllVehicles(), getOutLetters()]);
  if (!letter) notFound();
  // Records of an archived vehicle are frozen (0021): say so on the letter instead of offering a form the database refuses.
  if (letter.vehicles?.archived_at) redirect(`/letters/${id}?error=${encodeURIComponent('الكتاب يخص مركبة مؤرشفة؛ سجلاتها للقراءة فقط.')}`);
  // Active vehicles, plus this letter's own vehicle even if it has been archived since.
  const fleet = everyVehicle.filter(v => !v.archived_at || v.id === letter.vehicle_id);
  const picks: PickVehicle[] = fleet.map(v => ({
    id: v.id, code: v.code, plate: v.plate, type: v.vehicle_types?.name ?? '', station: v.stations?.name ?? '',
    stationId: v.station_id, status: v.status === 'out_of_service' ? 'out_of_service' : 'ready',
  }));
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/letters">الكتب</Link><span aria-hidden="true">/</span><Link href={`/letters/${id}`}>الكتاب</Link><span aria-hidden="true">/</span><span>تعديل</span></nav><h1>تعديل الكتاب</h1></div></div>
      <div className="form-wrap">
        <LetterForm id={id} letter={letter} vehicles={picks} outLetters={outLetters} today={todayISO()} />
      </div>
    </>
  );
}
