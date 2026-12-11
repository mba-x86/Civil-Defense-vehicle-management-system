import { deleteRef, saveRef } from '@/lib/actions';
import { requireAdmin } from '@/lib/auth';
import { RefManager } from '@/components/RefManager';
import { getAllVehicles, getStations } from '@/lib/queries';

export const metadata = { title: 'المراكز' };

export default async function StationsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const { error } = await searchParams;
  const [stations, fleet] = await Promise.all([getStations(), getAllVehicles()]);
  const counts: Record<string, number> = {};
  fleet.forEach(v => { counts[v.station_id] = (counts[v.station_id] ?? 0) + 1; });
  return (
    <RefManager title="المراكز" singular="مركز" icon="pin" save={saveRef.bind(null, 'stations')} remove={deleteRef.bind(null, 'stations')} error={error} counts={counts} rows={stations}
      cols={[{ name: 'name', label: 'اسم المركز', required: true }, { name: 'governorate', label: 'المحافظة' }, { name: 'phone', label: 'الهاتف', dir: 'ltr' }]} />
  );
}
