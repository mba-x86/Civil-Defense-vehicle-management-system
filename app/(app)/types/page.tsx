import { RefManager } from '@/components/RefManager';
import { getFleet, getTypes } from '@/lib/queries';

export const metadata = { title: 'أنواع المركبات' };

export default async function TypesPage({ searchParams }: { searchParams: Promise<{ edit?: string; error?: string }> }) {
  const { edit, error } = await searchParams;
  const [types, fleet] = await Promise.all([getTypes(), getFleet()]);
  const counts: Record<string, number> = {};
  fleet.forEach(v => { counts[v.type_id] = (counts[v.type_id] ?? 0) + 1; });
  return (
    <RefManager table="vehicle_types" title="أنواع المركبات" singular="نوع" icon="layers" editId={edit} error={error} counts={counts} rows={types}
      cols={[{ name: 'name', label: 'اسم النوع', required: true }, { name: 'description', label: 'وصف', rows: 3 }]} />
  );
}
