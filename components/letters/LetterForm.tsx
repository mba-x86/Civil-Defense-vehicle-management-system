'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Field, FormShell, useFieldState } from '@/components/FormShell';
import { FormSection } from '@/components/FormSection';
import { FileUploader } from '@/components/FileUploader';
import { VehiclePicker, type PickVehicle } from '@/components/VehiclePicker';
import { saveLetter } from '@/lib/actions';
import { LETTER_META, formatDate, letterKind, type LetterKind } from '@/lib/domain';
import type { OutLetter } from '@/lib/queries';
import type { Letter } from '@/lib/types';

const KINDS: { v: LetterKind; label: string; hint: string }[] = [
  { v: 'out', label: 'صادر', hint: 'كتاب نرسله، ويبقى «بانتظار الرد» حتى يُسجَّل رد عليه.' },
  { v: 'in', label: 'وارد', hint: 'كتاب يصلنا من جهة أخرى وليس رداً على كتاب صادر.' },
  { v: 'reply', label: 'وارد رداً على صادر', hint: 'رد على كتاب صادر مسجّل؛ يصبح الصادر «تم الرد» تلقائياً.' },
];

function ReplyTarget({ outLetters, value, onChange, locked }: { outLetters: OutLetter[]; value: string; onChange: (v: string) => void; locked: boolean }) {
  const field = useFieldState('reply_to');
  const cur = outLetters.find(o => o.id === value);
  return (
    <div className="fld">
      <label className="lbl" htmlFor="f-reply_to">الكتاب الصادر الذي يرد عليه<span className="req" aria-hidden="true"> *</span></label>
      {locked && cur ? (
        <>
          <input type="hidden" name="reply_to" value={cur.id} />
          <div className="vp-sel"><span className="xs">رد على</span><strong>{cur.number ? `رقم ${cur.number} · ` : ''}{cur.subject}</strong><bdi className="code">{cur.vehicles?.code}</bdi></div>
        </>
      ) : (
        <select id="f-reply_to" name="reply_to" className="in" value={value} onChange={e => onChange(e.target.value)} required aria-invalid={field.error ? true : undefined}>
          <option value="">اختر الكتاب الصادر…</option>
          {outLetters.map(o => (
            <option key={o.id} value={o.id}>{o.vehicles?.code} · {o.number ? `رقم ${o.number} · ` : ''}{o.subject} ({LETTER_META[o.status].label} · {formatDate(o.letter_date)})</option>
          ))}
        </select>
      )}
      {field.error && <span className="err" role="alert">{field.error}</span>}
      {outLetters.length === 0 && <span className="xs">لا توجد كتب صادرة بعد. <Link href="/letters/new?dir=out">إضافة كتاب صادر</Link></span>}
      <span className="xs">مركبة الرد تؤخذ تلقائياً من الكتاب الصادر.</span>
    </div>
  );
}

/** New letter (with uploader) or edit (files are managed on the letter page). */
export function LetterForm({ id, letter, vehicles, outLetters, initialVehicle, initialKind = 'out', initialReplyTo, prefill, today, supabaseUrl, supabaseKey }: {
  id: string; letter?: Letter; vehicles: PickVehicle[]; outLetters: OutLetter[]; initialVehicle?: string; initialKind?: LetterKind; initialReplyTo?: string;
  prefill?: { subject?: string; recipient?: string | null }; today: string; supabaseUrl: string; supabaseKey: string;
}) {
  const [kind, setKind] = useState<LetterKind>(letter ? letterKind(letter) : initialKind);
  const [replyTo, setReplyTo] = useState(letter?.reply_to ?? initialReplyTo ?? '');
  const targets = useMemo(() => outLetters.filter(o => o.id !== letter?.id), [outLetters, letter?.id]);
  const parent = targets.find(o => o.id === replyTo);
  const incoming = kind !== 'out';
  const locked = !letter && !!initialReplyTo;
  return (
    <FormShell action={saveLetter} id={id} submitLabel={letter ? 'حفظ التعديلات' : kind === 'reply' ? 'حفظ الرد' : 'حفظ الكتاب'} cancelHref={letter ? `/letters/${id}` : initialReplyTo ? `/letters/${initialReplyTo}` : '/letters'} framed>
      <FormSection n={1} title="نوع الكتاب">
        {locked ? <input type="hidden" name="kind" value="reply" /> : (
          <div className="seg seg-3" role="radiogroup" aria-label="نوع الكتاب">
            {KINDS.map(k => (
              <label key={k.v} className={`seg-o${kind === k.v ? ' on' : ''}`}>
                <input type="radio" name="kind" value={k.v} checked={kind === k.v} onChange={() => setKind(k.v)} />
                <strong>{k.label}</strong><span className="xs">{k.hint}</span>
              </label>
            ))}
          </div>
        )}
        {locked && <p className="sub">كتاب وارد رداً على كتاب صادر.</p>}
      </FormSection>
      <FormSection n={2} title={kind === 'reply' ? 'الكتاب المردود عليه' : 'المركبة'} hint={kind === 'reply' ? undefined : 'الكتاب يُربط بمركبة واحدة.'}>
        {kind === 'reply' ? (
          <>
            <ReplyTarget outLetters={targets} value={replyTo} onChange={setReplyTo} locked={locked} />
            <input type="hidden" name="vehicle_id" value={parent?.vehicle_id ?? ''} />
          </>
        ) : (
          <VehiclePicker name="vehicle_id" vehicles={vehicles} initial={letter?.vehicle_id ?? initialVehicle} busy={0} />
        )}
      </FormSection>
      <FormSection n={3} title="بيانات الكتاب">
        <div className="grid-2">
          <Field name="number" label="رقم الكتاب" initial={letter?.number} dir="ltr" />
          <Field name="letter_date" label={incoming ? 'تاريخ الكتاب الوارد' : 'تاريخ الكتاب'} type="date" required initial={letter?.letter_date ?? today} />
        </div>
        <Field name="recipient" label={incoming ? 'الجهة المرسِلة' : 'الجهة الموجّه إليها'} initial={letter?.recipient ?? prefill?.recipient} placeholder="مثال: المحافظة / دائرة الآليات" />
        <Field name="subject" label="موضوع الكتاب" required initial={letter?.subject ?? prefill?.subject} placeholder={kind === 'reply' ? 'مثال: الموافقة على إصلاح ناقل الحركة' : 'مثال: طلب إذن إصلاح ناقل الحركة'} />
        <Field name="notes" label={kind === 'reply' ? 'مضمون الرد / ملاحظات' : 'ملاحظات'} rows={3} initial={letter?.notes} />
      </FormSection>
      {!letter && (
        <FormSection n={4} title="صورة الكتاب" hint="اختياري، ويمكن إضافتها لاحقاً من صفحة الكتاب.">
          <FileUploader letterId={id} supabaseUrl={supabaseUrl} supabaseKey={supabaseKey} label="الملفات" />
        </FormSection>
      )}
    </FormShell>
  );
}
