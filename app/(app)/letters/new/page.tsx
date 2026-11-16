import Link from 'next/link';
import { LetterForm } from '@/components/letters/LetterForm';
import type { PickVehicle } from '@/components/VehiclePicker';
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/env';
import { todayISO } from '@/lib/domain';
import { getFleet, getLetter, getOutLetters } from '@/lib/queries';

export const metadata = { title: 'كتاب جديد' };

export default async function NewLetter({ searchParams }: { searchParams: Promise<{ vehicle?: string; dir?: string; reply_to?: string }> }) {
  const { vehicle, dir, reply_to } = await searchParams;
  const [fleet, outLetters, parent] = await Promise.all([getFleet(), getOutLetters(), reply_to ? getLetter(reply_to) : Promise.resolve(null)]);
  const answering = parent && parent.direction === 'out' ? parent : null;
  const picks: PickVehicle[] = fleet.map(v => ({
    id: v.id, code: v.code, plate: v.plate, type: v.vehicle_types?.name ?? '', station: v.stations?.name ?? '',
    stationId: v.station_id, status: v.status === 'out_of_service' ? 'out_of_service' : 'ready',
  }));
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/letters">الكتب</Link><span aria-hidden="true">/</span><span>كتاب جديد</span></nav><h1>{answering ? 'تسجيل رد على كتاب صادر' : 'كتاب جديد'}</h1></div></div>
      <div className="form-wrap">
        {fleet.length === 0
          ? <div className="callout c-warn"><div><h3>لا توجد مركبات</h3><p className="sub">أضف مركبة أولاً. <Link href="/vehicles/new">إضافة مركبة</Link></p></div></div>
          : <LetterForm id={crypto.randomUUID()} vehicles={picks} outLetters={outLetters} initialVehicle={answering?.vehicle_id ?? vehicle} initialKind={answering || dir === 'reply' ? 'reply' : dir === 'in' ? 'in' : 'out'} initialReplyTo={answering?.id}
            prefill={answering ? { recipient: answering.recipient } : undefined} today={todayISO()} supabaseUrl={SUPABASE_URL()} supabaseKey={SUPABASE_KEY()} />}
      </div>
    </>
  );
}
