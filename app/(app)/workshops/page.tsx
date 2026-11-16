import { deleteRef, saveRef } from '@/lib/actions';
import { requireAdmin } from '@/lib/auth';
import { RefManager } from '@/components/RefManager';
import { getWorkshops } from '@/lib/queries';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'الورشات' };

export default async function WorkshopsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const { error } = await searchParams;
  const supabase = await createClient();
  const [workshops, { data: used }] = await Promise.all([getWorkshops(), supabase.from('maintenance_orders').select('workshop_id').not('workshop_id', 'is', null)]);
  const counts: Record<string, number> = {};
  (used ?? []).forEach(o => { counts[o.workshop_id as string] = (counts[o.workshop_id as string] ?? 0) + 1; });
  return (
    <RefManager title="الورشات" singular="ورشة" icon="wrench" save={saveRef.bind(null, 'workshops')} remove={deleteRef.bind(null, 'workshops')} error={error} counts={counts} countLabel="أمر صيانة" rows={workshops}
      cols={[{ name: 'name', label: 'اسم الورشة', required: true }, { name: 'phone', label: 'رقم الهاتف', required: true, dir: 'ltr' }, { name: 'address', label: 'العنوان', required: true }, { name: 'notes', label: 'ملاحظات', rows: 2 }]} />
  );
}
