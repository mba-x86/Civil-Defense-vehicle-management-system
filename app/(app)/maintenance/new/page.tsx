import Link from 'next/link';
import { Field, FormShell } from '@/components/FormShell';
import { FormSection } from '@/components/FormSection';
import { VehiclePicker, type PickVehicle } from '@/components/VehiclePicker';
import { startMaintenance } from '@/lib/actions';
import { KIND_LABEL, PRIORITY_LABEL } from '@/lib/domain';
import { getFleet } from '@/lib/queries';

export const metadata = { title: 'إرسال مركبة للصيانة' };

export default async function SendToMaintenance({ searchParams }: { searchParams: Promise<{ vehicle?: string }> }) {
  const { vehicle } = await searchParams;
  const fleet = await getFleet();
  const eligible = fleet.filter(v => v.status !== 'maintenance');
  const picks: PickVehicle[] = eligible.map(v => ({
    id: v.id, code: v.code, plate: v.plate, type: v.vehicle_types?.name ?? '', station: v.stations?.name ?? '',
    stationId: v.station_id, status: v.status as PickVehicle['status'],
  }));
  const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));
  return (
    <>
      <div className="ph form-wrap"><div><nav className="crumbs" aria-label="مسار التنقل"><Link href="/maintenance">الصيانة الجارية</Link><span aria-hidden="true">/</span><span>إرسال للصيانة</span></nav><h1>إرسال مركبة للصيانة</h1></div></div>
      <div className="form-wrap">
        {eligible.length === 0 ? (
          <div className="callout c-warn"><div><h3>لا توجد مركبات متاحة للإرسال</h3><p className="sub">كل المركبات في الصيانة أو لم تُضف مركبات بعد. <Link href="/vehicles/new">إضافة مركبة</Link></p></div></div>
        ) : (
          <FormShell action={startMaintenance} submitLabel="إرسال للصيانة" cancelHref="/maintenance" framed
            note="عند الإرسال تتحول حالة المركبة إلى «في الصيانة» وتظهر في لوحة التحكم.">
            <FormSection n={1} title="معلومات المركبة" hint="ابحث أو صفِّ حسب المركز ثم اختر المركبة.">
              <VehiclePicker name="vehicle_id" vehicles={picks} initial={vehicle} busy={fleet.length - eligible.length} />
            </FormSection>
            <FormSection n={2} title="بيانات الصيانة">
              <div className="grid-2">
                <Field name="kind" label="نوع الصيانة" required initial="corrective" options={opts(KIND_LABEL)} />
                <Field name="priority" label="الأولوية" required initial="normal" options={opts(PRIORITY_LABEL)} />
              </div>
              <Field name="description" label="وصف العطل أو العمل المطلوب" required rows={4} placeholder="مثال: تسرّب زيت من علبة التروس، صوت غير طبيعي عند التبديل." />
            </FormSection>
            <FormSection n={3} title="الورشة والموعد" hint="اختياري، ويمكن تعديله لاحقاً.">
              <div className="grid-2">
                <Field name="workshop" label="الورشة" placeholder="اسم الورشة" />
                <Field name="expected_date" label="الموعد المتوقع للانتهاء" type="date" />
              </div>
            </FormSection>
          </FormShell>
        )}
      </div>
    </>
  );
}
