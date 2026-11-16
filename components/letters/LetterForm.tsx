'use client';

import { useCallback, useMemo, useState } from 'react';
import { Field, FormShell } from '@/components/FormShell';
import { FormSection } from '@/components/FormSection';
import { FileUploader } from '@/components/FileUploader';
import { VehiclePicker, type PickVehicle } from '@/components/VehiclePicker';
import { saveLetter } from '@/lib/actions';
import type { OutLetter } from '@/lib/queries';
import type { Letter, LetterDirection } from '@/lib/types';

const DIRS: { v: LetterDirection; label: string; hint: string }[] = [
  { v: 'out', label: 'صادر', hint: 'كتاب أرسلناه ونتابع الرد عليه.' },
  { v: 'in', label: 'وارد', hint: 'كتاب وصلنا من جهة أخرى، وقد يكون ردّاً على كتاب صادر أو مستقلاً.' },
];

/** New letter (with uploader) or edit (files are managed on the letter page). */
export function LetterForm({ id, letter, vehicles, outLetters, initialVehicle, initialDirection = 'out', initialReplyTo, prefill, today, supabaseUrl, supabaseKey }: {
  id: string; letter?: Letter; vehicles: PickVehicle[]; outLetters: OutLetter[]; initialVehicle?: string; initialDirection?: LetterDirection; initialReplyTo?: string;
  prefill?: { subject?: string; recipient?: string | null }; today: string; supabaseUrl: string; supabaseKey: string;
}) {
  const [dir, setDir] = useState<LetterDirection>(letter?.direction ?? initialDirection);
  const incoming = dir === 'in';
  const [vehicle, setVehicle] = useState(letter?.vehicle_id ?? initialVehicle ?? '');
  const [replyTo, setReplyTo] = useState(letter?.reply_to ?? initialReplyTo ?? '');
  const onVehicle = useCallback((v: string) => { setVehicle(v); setReplyTo(cur => (outLetters.some(o => o.id === cur && o.vehicle_id === v) ? cur : '')); }, [outLetters]);
  const candidates = useMemo(() => outLetters.filter(o => o.vehicle_id === vehicle && o.id !== letter?.id), [outLetters, vehicle, letter?.id]);
  return (
    <FormShell action={saveLetter} id={id} submitLabel={letter ? 'حفظ التعديلات' : 'حفظ الكتاب'} cancelHref={letter ? `/letters/${id}` : '/letters'} framed
      note={incoming ? 'الكتاب الوارد يُحفظ كمستلم ويمكن ربطه بأمر صيانة.' : 'يبقى الكتاب «بانتظار الرد» حتى تسجّل الرد عليه من صفحة الكتاب.'}>
      <FormSection n={1} title="نوع الكتاب">
        <div className="seg" role="radiogroup" aria-label="نوع الكتاب">
          {DIRS.map(d => (
            <label key={d.v} className={`seg-o${dir === d.v ? ' on' : ''}`}>
              <input type="radio" name="direction" value={d.v} checked={dir === d.v} onChange={() => setDir(d.v)} />
              <strong>{d.label}</strong><span className="xs">{d.hint}</span>
            </label>
          ))}
        </div>
      </FormSection>
      <FormSection n={2} title="المركبة" hint="الكتاب يُربط بمركبة واحدة.">
        <VehiclePicker name="vehicle_id" vehicles={vehicles} initial={letter?.vehicle_id ?? initialVehicle} busy={0} onChange={onVehicle} />
        {incoming && vehicle && (
          <div className="fld">
            <label className="lbl" htmlFor="f-reply_to">رداً على كتاب صادر <span className="xs">(اختياري)</span></label>
            <select id="f-reply_to" name="reply_to" className="in" value={replyTo} onChange={e => setReplyTo(e.target.value)}>
              <option value="">لا، كتاب وارد مستقل</option>
              {candidates.map(o => <option key={o.id} value={o.id}>{o.number ? `رقم ${o.number} · ` : ''}{o.subject}</option>)}
            </select>
            <span className="xs">عند الربط يصبح الكتاب الصادر «تم الرد» تلقائياً.</span>
          </div>
        )}
      </FormSection>
      <FormSection n={3} title="بيانات الكتاب">
        <div className="grid-2">
          <Field name="number" label="رقم الكتاب" initial={letter?.number} dir="ltr" />
          <Field name="letter_date" label={incoming ? 'تاريخ الاستلام / الكتاب' : 'تاريخ الكتاب'} type="date" required initial={letter?.letter_date ?? today} />
        </div>
        <Field name="recipient" label={incoming ? 'الجهة المرسِلة' : 'الجهة الموجّه إليها'} initial={letter?.recipient ?? prefill?.recipient} placeholder={incoming ? 'مثال: المحافظة / دائرة الآليات' : 'مثال: دائرة الآليات / المحافظة'} />
        <Field name="subject" label="موضوع الكتاب" required initial={letter?.subject ?? prefill?.subject} placeholder="مثال: طلب إذن إصلاح ناقل الحركة" />
        <Field name="notes" label="ملاحظات" rows={3} initial={letter?.notes} />
      </FormSection>
      {!letter && (
        <FormSection n={4} title="صورة الكتاب" hint="اختياري، ويمكن إضافتها لاحقاً من صفحة الكتاب.">
          <FileUploader letterId={id} supabaseUrl={supabaseUrl} supabaseKey={supabaseKey} label="الملفات" />
        </FormSection>
      )}
    </FormShell>
  );
}
