import Link from 'next/link';
import { Field, FormShell } from '@/components/FormShell';
import { FormSection } from '@/components/FormSection';
import { saveVehicle } from '@/lib/actions';
import type { Station, Vehicle, VehicleType } from '@/lib/types';

/** `lockedStation`: unit managers register vehicles in their own unit only. */
export function VehicleForm({ vehicle, types, stations, lockedStation }: { vehicle?: Vehicle; types: VehicleType[]; stations: Station[]; lockedStation?: { id: string; name: string } }) {
  const v = vehicle;
  const noRefs = types.length === 0 || stations.length === 0;
  const managerNoTypes = !!lockedStation && types.length === 0;
  return (
    <FormShell action={saveVehicle} id={v?.id} submitLabel={v ? 'حفظ التعديلات' : 'إضافة المركبة'} cancelHref={v ? `/vehicles/${v.id}` : '/vehicles'} framed
      note={!v ? 'تضاف المركبة كـ«جاهزة»، وتتغير حالتها تلقائياً عند الإرسال للصيانة.' : v.status === 'maintenance' ? 'المركبة في الصيانة؛ حالتها تتغير من صفحة الصيانة.' : undefined}>
      {/* Optimistic lock: a save is refused when someone else changed this vehicle after the page was opened. */}
      {v?.updated_at && <input type="hidden" name="version" value={v.updated_at} />}
      {managerNoTypes && <div className="fs"><div className="callout c-warn"><div><h3>لا توجد أنواع مركبات بعد</h3><p className="sub">تواصل مع مدير النظام لإضافة أنواع المركبات.</p></div></div></div>}
      {noRefs && !lockedStation && (
        <div className="fs"><div className="callout c-warn"><div><h3>أكمل البيانات الأساسية أولاً</h3>
          <p className="sub">{types.length === 0 && <Link href="/types">أضف نوع مركبة</Link>}{types.length === 0 && stations.length === 0 && ' و'}{stations.length === 0 && <Link href="/stations">أضف مركزاً</Link>} قبل تسجيل المركبة.</p></div></div></div>
      )}
      <FormSection n={1} title="البيانات الأساسية" hint={!v ? 'رقم المركبة والنوع والمركز مطلوبة.' : undefined}>
        <div className="grid-2">
          <Field name="code" label="رقم المركبة" required initial={v?.code} dir="ltr" placeholder="CD-0101" />
          <Field name="type_id" label="النوع" required initial={v?.type_id} options={types.map(t => ({ value: t.id, label: t.name }))} hint={types.length ? undefined : 'لا توجد أنواع'} />
          {lockedStation ? (
            <div className="fld"><span className="lbl">الوحدة</span><input type="hidden" name="station_id" value={lockedStation.id} /><span className="in in-ro">{lockedStation.name}</span></div>
          ) : (
            <Field name="station_id" label="الوحدة" required initial={v?.station_id} options={stations.map(s => ({ value: s.id, label: s.name }))} />
          )}
          {v && v.status !== 'maintenance' && (
            <Field name="status" label="الحالة" initial={v.status} options={[{ value: 'ready', label: 'جاهزة (عاملة)' }, { value: 'out_of_service', label: 'خارج الخدمة (متوقفة)' }]} />
          )}
        </div>
        {!lockedStation && <p className="xs"><Link href="/types">إدارة الأنواع</Link> · <Link href="/stations">إدارة الوحدات</Link></p>}
      </FormSection>
      <FormSection n={2} title="المواصفات" hint="كلها اختيارية.">
        <div className="grid-3">
          <Field name="plate" label="رقم اللوحة" initial={v?.plate} dir="ltr" />
          <Field name="vin" label="رقم الشاصي (VIN)" initial={v?.vin} dir="ltr" />
          <Field name="make" label="الشركة المصنعة" initial={v?.make} dir="ltr" />
          <Field name="model" label="الطراز" initial={v?.model} dir="ltr" />
          <Field name="year" label="سنة الصنع" type="number" initial={v?.year} />
          <Field name="fuel" label="الوقود" initial={v?.fuel} />
          <Field name="mileage_km" label="العداد (كم)" type="number" initial={v?.mileage_km} />
        </div>
        <Field name="equipment" label="التجهيزات" initial={v?.equipment} rows={3} />
      </FormSection>
      <FormSection n={3} title="الوثائق والصيانة" hint="تُستخدم لتنبيهات الانتهاء في لوحة التحكم.">
        <div className="grid-3">
          <Field name="insurance_expiry" label="انتهاء التأمين" type="date" initial={v?.insurance_expiry} />
          <Field name="license_expiry" label="انتهاء الترخيص" type="date" initial={v?.license_expiry} />
          <Field name="next_service_date" label="موعد الصيانة القادمة" type="date" initial={v?.next_service_date} />
        </div>
        <Field name="notes" label="ملاحظات" initial={v?.notes} rows={3} />
      </FormSection>
    </FormShell>
  );
}
