import { deleteRef, saveRef } from '@/lib/actions';
import { RefManager } from '@/components/RefManager';
import { getWorkshopLoad, getWorkshops } from '@/lib/queries';

export const metadata = { title: 'الورشات' };

export default async function WorkshopsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [workshops, load] = await Promise.all([getWorkshops(), getWorkshopLoad()]);
  const counts: Record<string, number> = {};
  const status: Record<string, { label: string; cls: string }> = {};
  for (const w of workshops) {
    const l = load.get(w.id);
    counts[w.id] = l?.total ?? 0;
    status[w.id] = l?.open ? { label: `تعمل على ${l.open} ${l.open === 1 ? 'مركبة' : 'مركبات'}`, cls: 'b-warn' } : { label: 'متاحة', cls: 'b-ok' };
  }
  return (
    <RefManager title="الورشات" singular="ورشة" icon="wrench" save={saveRef.bind(null, 'workshops')} remove={deleteRef.bind(null, 'workshops')}
      error={error} counts={counts} countLabel="أمر صيانة" rows={workshops} hrefBase="/workshops" status={status} deleteWhenUsed
      deleteNote="تبقى أوامر الصيانة المرتبطة بها محفوظة باسم الورشة، لكن تُفقد بيانات التواصل."
      cols={[{ name: 'name', label: 'اسم الورشة', required: true }, { name: 'phone', label: 'رقم الهاتف', required: true, dir: 'ltr' }, { name: 'address', label: 'العنوان', required: true }, { name: 'notes', label: 'ملاحظات', rows: 2 }]} />
  );
}
