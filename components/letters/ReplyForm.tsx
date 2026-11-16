'use client';

import { useState } from 'react';
import { Field, FormShell } from '@/components/FormShell';
import { FileUploader } from '@/components/FileUploader';
import { addLetterFiles, markReplied } from '@/lib/actions';

/** Records the reply: date (defaults to today), reference number, note and the reply scan. */
export function ReplyForm({ id, today, supabaseUrl, supabaseKey }: { id: string; today: string; supabaseUrl: string; supabaseKey: string }) {
  return (
    <FormShell action={markReplied} id={id} submitLabel="تسجيل الرد" framed>
      <div className="fs-b">
        <div className="grid-2">
          <Field name="reply_date" label="تاريخ الرد" type="date" required initial={today} />
          <Field name="reply_number" label="رقم كتاب الرد" dir="ltr" />
        </div>
        <Field name="reply_note" label="ملاحظات على الرد" rows={3} placeholder="مثال: تمت الموافقة على الإصلاح لدى الورشة المعتمدة." />
        <FileUploader letterId={id} supabaseUrl={supabaseUrl} supabaseKey={supabaseKey} label="صورة كتاب الرد" />
      </div>
    </FormShell>
  );
}

/** Adds more scans to an existing letter; remounts after saving so the list starts empty. */
export function AddFiles({ id, kind, supabaseUrl, supabaseKey }: { id: string; kind: 'letter' | 'reply'; supabaseUrl: string; supabaseKey: string }) {
  const [n, setN] = useState(0);
  return (
    <FormShell key={n} action={addLetterFiles} id={id} submitLabel="حفظ الملفات" onDone={() => setN(x => x + 1)}>
      <input type="hidden" name="kind" value={kind} />
      <FileUploader letterId={id} supabaseUrl={supabaseUrl} supabaseKey={supabaseKey} label="إضافة ملفات" />
    </FormShell>
  );
}
