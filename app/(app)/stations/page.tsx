import { RefManager } from '@/components/RefManager';
import { getFleet, getStations } from '@/lib/queries';

export const metadata = { title: 'المراكز' };

export default async function StationsPage({ searchParams }: { searchParams: Promise<{ edit?: string; error?: string }> }) {
  const { edit, error } = await searchParams;
  const [stations, fleet] = await Promise.all([getStations(), getFleet()]);
  const counts: Record<string, number> = {};
  fleet.forEach(v => { counts[v.station_id] = (counts[v.station_id] ?? 0) + 1; });
  return (
    <RefManager table="stations" title="المراكز" singular="مركز" icon="pin" editId={edit} error={error} counts={counts} rows={stations}
      cols={[{ name: 'name', label: 'اسم المركز', required: true }, { name: 'governorate', label: 'المحافظة' }, { name: 'phone', label: 'الهاتف', dir: 'ltr' }]} />
  );
}
