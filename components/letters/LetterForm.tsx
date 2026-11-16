'use client';

import { Field, FormShell } from '@/components/FormShell';
import { FormSection } from '@/components/FormSection';
import { FileUploader } from '@/components/FileUploader';
import { VehiclePicker, type PickVehicle } from '@/components/VehiclePicker';
import { saveLetter } from '@/lib/actions';
import type { Letter } from '@/lib/types';

/** New letter (with uploader) or edit (files are managed on the letter page). */
export function LetterForm({ id, letter, vehicles, initialVehicle, today, supabaseUrl, supabaseKey }: {
  id: string; letter?: Letter; vehicles: PickVehicle[]; initialVehicle?: string; today: string; supabaseUrl: string; supabaseKey: string;
}) {
  return (
    <FormShell action={saveLetter} id={id} submitLabel={letter ? 'حفظ التعديلات' : 'حفظ الكتاب'} cancelHref={letter ? `/letters/${id}` : '/letters'} framed
      note="يبقى الكتاب «بانتظار الرد» حتى تسجّل الرد عليه من صفحة الكتاب.">
      <FormSection n={1} title="المركبة" hint="الكتاب يُربط بمركبة واحدة.">
        <VehiclePicker name="vehicle_id" vehicles={vehicles} initial={letter?.vehicle_id ?? initialVehicle} busy={0} />
      </FormSection>
      <FormSection n={2} title="بيانات الكتاب">
        <div className="grid-2">
          <Field name="number" label="رقم الكتاب" initial={letter?.number} dir="ltr" />
          <Field name="letter_date" label="تاريخ الكتاب" type="date" required initial={letter?.letter_date ?? today} />
        </div>
        <Field name="recipient" label="الجهة الموجّه إليها" initial={letter?.recipient} placeholder="مثال: دائرة الآليات / المحافظة" />
        <Field name="subject" label="موضوع الكتاب" required initial={letter?.subject} placeholder="مثال: طلب إذن إصلاح ناقل الحركة" />
        <Field name="notes" label="ملاحظات" rows={3} initial={letter?.notes} />
      </FormSection>
      {!letter && (
        <FormSection n={3} title="صورة الكتاب" hint="اختياري، ويمكن إضافتها لاحقاً من صفحة الكتاب.">
          <FileUploader letterId={id} supabaseUrl={supabaseUrl} supabaseKey={supabaseKey} label="الملفات" />
        </FormSection>
      )}
    </FormShell>
  );
}
