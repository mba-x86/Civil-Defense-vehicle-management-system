import Link from 'next/link';
import { Field, FormShell } from '@/components/FormShell';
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
      <div className="ph"><div><h1>إرسال مركبة للصيانة</h1><p className="sub"><Link href="/maintenance">الصيانة الجارية</Link></p></div></div>
      <div style={{ maxWidth: 720 }}>
        {eligible.length === 0 ? (
          <div className="callout c-warn"><div><h3>لا توجد مركبات متاحة للإرسال</h3><p className="sub">كل المركبات في الصيانة أو لم تُضف مركبات بعد. <Link href="/vehicles/new">إضافة مركبة</Link></p></div></div>
        ) : (
          <FormShell action={startMaintenance} submitLabel="إرسال للصيانة" cancelHref="/maintenance">
            <section className="card pad stack">
              <VehiclePicker name="vehicle_id" vehicles={picks} initial={vehicle} busy={fleet.length - eligible.length} />
              <div className="grid">
                <Field name="kind" label="نوع الصيانة" required initial="corrective" options={opts(KIND_LABEL)} />
                <Field name="priority" label="الأولوية" required initial="normal" options={opts(PRIORITY_LABEL)} />
              </div>
              <Field name="description" label="وصف العطل أو العمل المطلوب" required rows={4} />
              <div className="grid">
                <Field name="workshop" label="الورشة" />
                <Field name="expected_date" label="الموعد المتوقع للانتهاء" type="date" />
              </div>
              <p className="xs">عند الإرسال تتحول حالة المركبة إلى «في الصيانة» وتظهر في لوحة التحكم.</p>
            </section>
          </FormShell>
        )}
      </div>
    </>
  );
}
