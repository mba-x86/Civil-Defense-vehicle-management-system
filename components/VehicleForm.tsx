import Link from 'next/link';
import { Field, FormShell } from '@/components/FormShell';
import { saveVehicle } from '@/lib/actions';
import type { Station, Vehicle, VehicleType } from '@/lib/types';

export function VehicleForm({ vehicle, types, stations }: { vehicle?: Vehicle; types: VehicleType[]; stations: Station[] }) {
  const v = vehicle;
  const noRefs = types.length === 0 || stations.length === 0;
  return (
    <FormShell action={saveVehicle} id={v?.id} submitLabel={v ? 'حفظ التعديلات' : 'إضافة المركبة'} cancelHref={v ? `/vehicles/${v.id}` : '/vehicles'}>
      {noRefs && (
        <div className="callout c-warn"><div><h3>أكمل البيانات الأساسية أولاً</h3>
          <p className="sub">{types.length === 0 && <Link href="/types">أضف نوع مركبة</Link>}{types.length === 0 && stations.length === 0 && ' و'}{stations.length === 0 && <Link href="/stations">أضف مركزاً</Link>} قبل تسجيل المركبة.</p></div></div>
      )}
      <section className="card pad stack"><h2>البيانات الأساسية</h2>
        <div className="grid">
          <Field name="code" label="رقم المركبة" required initial={v?.code} dir="ltr" placeholder="CD-0101" />
          <Field name="type_id" label="النوع" required initial={v?.type_id} options={types.map(t => ({ value: t.id, label: t.name }))} hint={types.length ? undefined : 'لا توجد أنواع'} />
          <Field name="station_id" label="المركز" required initial={v?.station_id} options={stations.map(s => ({ value: s.id, label: s.name }))} />
          {v && v.status !== 'maintenance' && (
            <Field name="status" label="الحالة" initial={v.status} options={[{ value: 'ready', label: 'جاهزة' }, { value: 'out_of_service', label: 'خارج الخدمة' }]} />
          )}
        </div>
        <p className="xs">{!v ? <>تضاف المركبة كـ«جاهزة»، وتتغير حالتها تلقائياً عند الإرسال للصيانة. <Link href="/types">إدارة الأنواع</Link> · <Link href="/stations">إدارة المراكز</Link></> : v.status === 'maintenance' ? 'المركبة في الصيانة؛ حالتها تتغير من صفحة الصيانة.' : null}</p>
      </section>
      <section className="card pad stack"><h2>المواصفات</h2>
        <div className="grid">
          <Field name="plate" label="رقم اللوحة" initial={v?.plate} dir="ltr" />
          <Field name="vin" label="رقم الشاصي (VIN)" initial={v?.vin} dir="ltr" />
          <Field name="make" label="الشركة المصنعة" initial={v?.make} dir="ltr" />
          <Field name="model" label="الطراز" initial={v?.model} dir="ltr" />
          <Field name="year" label="سنة الصنع" type="number" initial={v?.year} />
          <Field name="fuel" label="الوقود" initial={v?.fuel} />
          <Field name="mileage_km" label="العداد (كم)" type="number" initial={v?.mileage_km} />
        </div>
        <Field name="equipment" label="التجهيزات" initial={v?.equipment} rows={3} />
      </section>
      <section className="card pad stack"><h2>الوثائق والصيانة</h2>
        <div className="grid">
          <Field name="insurance_expiry" label="انتهاء التأمين" type="date" initial={v?.insurance_expiry} />
          <Field name="license_expiry" label="انتهاء الترخيص" type="date" initial={v?.license_expiry} />
          <Field name="next_service_date" label="موعد الصيانة القادمة" type="date" initial={v?.next_service_date} />
        </div>
        <Field name="notes" label="ملاحظات" initial={v?.notes} rows={3} />
      </section>
    </FormShell>
  );
}
