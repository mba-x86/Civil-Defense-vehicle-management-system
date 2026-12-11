import { deleteRef, saveRef } from '@/lib/actions';
import { requireAdmin } from '@/lib/auth';
import { RefManager } from '@/components/RefManager';
import { getAllVehicles, getTypes } from '@/lib/queries';

export const metadata = { title: 'أنواع المركبات' };

export default async function TypesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const { error } = await searchParams;
  const [types, fleet] = await Promise.all([getTypes(), getAllVehicles()]);
  const counts: Record<string, number> = {};
  fleet.forEach(v => { counts[v.type_id] = (counts[v.type_id] ?? 0) + 1; });
  return (
    <RefManager title="أنواع المركبات" singular="نوع" icon="layers" save={saveRef.bind(null, 'vehicle_types')} remove={deleteRef.bind(null, 'vehicle_types')} error={error} counts={counts} rows={types}
      cols={[{ name: 'name', label: 'اسم النوع', required: true }, { name: 'description', label: 'وصف', rows: 3 }]} />
  );
}
